from datetime import UTC, datetime, timedelta

import anyio
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import sessionmaker
from starlette.websockets import WebSocketDisconnect

from app.api import dependencies
from app.api.v1 import chat
from app.core.security import decode_token
from app.core.settings import get_settings
from app.core.websocket_manager import (
    SESSION_INVALIDATED_CLOSE_CODE,
    connection_manager,
)
from app.models.user import User
from app.models.websocket_ticket import WebSocketTicket
from app.services.user_service import delete_account


@pytest.fixture()
def ws_client(app, db, monkeypatch):
    # The shared test app includes auth routes but not chat routes.
    app.include_router(chat.router, prefix="/chat")

    # WS authentication deliberately opens its own short-lived session,
    # rather than using get_db. Give it the test database, not the real DB.
    session_factory = sessionmaker(bind=db.get_bind())
    monkeypatch.setattr(dependencies, "SessionLocal", session_factory)
    monkeypatch.setattr(chat, "SessionLocal", session_factory)
    connection_manager.active_connections.clear()

    with TestClient(app) as client:
        yield client

    connection_manager.active_connections.clear()


def _get_ticket(client: TestClient, auth_headers: dict) -> str:
    response = client.post("/auth/ws-ticket", headers=auth_headers)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["expires_in"] == 30
    return response.json()["ticket"]


def _connect(client: TestClient, ticket: str, *, origin: str | None = None):
    if origin is None:
        origin = get_settings().frontend_origin
    return client.websocket_connect(
        f"/chat/ws?ticket={ticket}",
        headers={"Origin": origin},
    )


def test_requires_access_token_to_issue_ticket(ws_client):
    response = ws_client.post("/auth/ws-ticket")
    assert response.status_code == 401


def test_issues_short_lived_ticket_without_storing_plaintext(ws_client, user, auth_headers, db):
    ticket = _get_ticket(ws_client, auth_headers)
    record = db.query(WebSocketTicket).one()

    assert len(ticket) >= 40
    assert ticket != record.ticket_hash
    assert ticket not in str(record.__dict__)
    assert record.user_id == user.id
    assert decode_token(ticket) is None


def test_ticket_connects_then_cannot_be_replayed(ws_client, user, auth_headers):
    ticket = _get_ticket(ws_client, auth_headers)

    with _connect(ws_client, ticket):
        assert len(connection_manager.active_connections[user.id]) == 1
        with pytest.raises(WebSocketDisconnect), _connect(ws_client, ticket):
            pass

    assert user.id not in connection_manager.active_connections
    with pytest.raises(WebSocketDisconnect), _connect(ws_client, ticket):
        pass


def test_two_independently_issued_tickets_work_for_two_tabs(ws_client, user, auth_headers):
    ticket_a = _get_ticket(ws_client, auth_headers)
    ticket_b = _get_ticket(ws_client, auth_headers)

    assert ticket_a != ticket_b
    with _connect(ws_client, ticket_a), _connect(ws_client, ticket_b):
        assert len(connection_manager.active_connections[user.id]) == 2

    assert user.id not in connection_manager.active_connections


def test_expired_ticket_is_rejected(ws_client, db, auth_headers):
    ticket = _get_ticket(ws_client, auth_headers)
    db.execute(
        update(WebSocketTicket).values(
            expires_at=datetime.now(UTC) - timedelta(seconds=1)
        )
    )
    db.commit()

    with pytest.raises(WebSocketDisconnect), _connect(ws_client, ticket):
        pass


def test_unknown_ticket_is_rejected(ws_client):
    with pytest.raises(WebSocketDisconnect), _connect(ws_client, "invalid-ticket"):
        pass


def test_rejected_origin_does_not_consume_ticket(ws_client, auth_headers, user):
    ticket = _get_ticket(ws_client, auth_headers)

    with (
        pytest.raises(WebSocketDisconnect),
        _connect(ws_client, ticket, origin="https://untrusted.example"),
    ):
        pass

    with _connect(ws_client, ticket):
        assert user.id in connection_manager.active_connections


def test_inactive_user_cannot_redeem_existing_ticket(ws_client, user, db, auth_headers):
    ticket = _get_ticket(ws_client, auth_headers)
    user.is_active = False
    db.commit()

    with pytest.raises(WebSocketDisconnect), _connect(ws_client, ticket):
        pass


def test_username_is_required_to_issue_ticket(ws_client, user, db, auth_headers):
    user.username = None
    db.commit()

    response = ws_client.post("/auth/ws-ticket", headers=auth_headers)
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "USERNAME_REQUIRED"


def test_invalid_ticket_never_falls_back_to_valid_access_token(ws_client, auth_headers):
    token = auth_headers["Authorization"].split(" ", 1)[1]

    with pytest.raises(WebSocketDisconnect), ws_client.websocket_connect(
        f"/chat/ws?ticket=bad-ticket&token={token}",
        headers={"Origin": get_settings().frontend_origin},
    ):
        pass


def test_legacy_jwt_url_is_rejected(ws_client, user, auth_headers):
    token = auth_headers["Authorization"].split(" ", 1)[1]

    with pytest.raises(WebSocketDisconnect) as exc, ws_client.websocket_connect(
        f"/chat/ws?token={token}",
        headers={"Origin": get_settings().frontend_origin},
    ):
        pass

    assert exc.value.code == 1008
    assert user.id not in connection_manager.active_connections


def test_missing_ticket_is_rejected(ws_client):
    with pytest.raises(WebSocketDisconnect) as exc, ws_client.websocket_connect(
        "/chat/ws",
        headers={"Origin": get_settings().frontend_origin},
    ):
        pass

    assert exc.value.code == 1008


def test_missing_origin_does_not_consume_ticket(ws_client, user, auth_headers):
    ticket = _get_ticket(ws_client, auth_headers)

    with pytest.raises(WebSocketDisconnect) as exc, ws_client.websocket_connect(
        f"/chat/ws?ticket={ticket}",
    ):
        pass

    assert exc.value.code == 1008
    with _connect(ws_client, ticket):
        assert user.id in connection_manager.active_connections


def test_hard_deletion_closes_all_chat_tabs(ws_client, app, db, user, auth_headers, make_user, make_auth_headers):
    user_id = user.id
    other = make_user()
    other_id = other.id
    first_ticket = _get_ticket(ws_client, auth_headers)
    second_ticket = _get_ticket(ws_client, auth_headers)
    unused_ticket = _get_ticket(ws_client, auth_headers)
    other_ticket = _get_ticket(ws_client, make_auth_headers(other))

    # Exercise the new service from a synchronous request worker, without
    # enabling hard deletion at the production endpoint ahead of game cleanup.
    @app.delete("/test-delete-account", status_code=204)
    def delete_test_account():
        delete_account(db, user)
        # Deliver an unrelated notification via the normal worker-thread bridge.
        assert connection_manager.notify(other_id, {"type": "test"})

    with (
        _connect(ws_client, first_ticket) as first,
        _connect(ws_client, second_ticket) as second,
        _connect(ws_client, other_ticket) as surviving,
    ):
        assert ws_client.delete("/test-delete-account").status_code == 204
        for socket in (first, second):
            with pytest.raises(WebSocketDisconnect) as exc:
                socket.receive_json()
            assert exc.value.code == SESSION_INVALIDATED_CLOSE_CODE

        assert user_id not in connection_manager.active_connections
        assert connection_manager.is_online(other_id)
        # The surviving connection receives the account deletion notification.
        assert surviving.receive_json() == {"type": "account_deleted", "user_id": user_id,}

        # Prove the surviving connection is still able to receive messages.
        assert surviving.receive_json() == {"type": "test"}

    assert db.get(User, user_id) is None
    assert ws_client.post("/auth/ws-ticket", headers=auth_headers).status_code == 401
    with pytest.raises(WebSocketDisconnect), _connect(ws_client, unused_ticket):
        pass


def test_chat_connection_rechecks_account_after_ticket_redemption(ws_client, db, user, auth_headers, monkeypatch):
    user_id = user.id
    ticket = _get_ticket(ws_client, auth_headers)
    original_connect = connection_manager.connect

    async def connect_after_deletion(connecting_user_id, websocket):
        # The dependency has already redeemed the ticket, but the socket
        # has not yet been registered. Simulate deletion in that gap.
        await anyio.to_thread.run_sync(delete_account, db, user)
        await original_connect(connecting_user_id, websocket)

    monkeypatch.setattr(connection_manager, "connect", connect_after_deletion)

    with _connect(ws_client, ticket) as socket:
        with pytest.raises(WebSocketDisconnect) as exc:
            socket.receive_json()
        assert exc.value.code == SESSION_INVALIDATED_CLOSE_CODE

    assert user_id not in connection_manager.active_connections
    assert db.get(User, user_id) is None
