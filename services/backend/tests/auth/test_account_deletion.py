from datetime import UTC, datetime, timedelta
from unittest.mock import Mock

import pyotp
import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.api.v1 import users
from app.core.security import create_two_factor_challenge_token
from app.core.websocket_manager import connection_manager
from app.models.auth_account import AuthAccount
from app.models.google_oauth_flow import GoogleOAuthFlow
from app.models.two_factor_recovery_code import TwoFactorRecoveryCode
from app.models.user import User
from app.models.websocket_ticket import WebSocketTicket
from app.services import avatar_service
from app.services.user_service import delete_account
from app.services.websocket_ticket_service import (
    consume_websocket_ticket,
    create_websocket_ticket,
)


def make_google_flow(user_id, browser_hash):
    return GoogleOAuthFlow(
        browser_hash=browser_hash,
        state_hash="s" * 64,
        purpose="link" if user_id is not None else "login",
        user_id=user_id,
        nonce="nonce",
        code_verifier="verifier",
        expires_at=datetime.now(UTC) + timedelta(minutes=5),
    )


def test_hard_delete_removes_profile_and_auth_records(
    db, two_factor_enabled_user, make_user, monkeypatch, tmp_path,
):
    user, _ = two_factor_enabled_user
    user_id = user.id
    other = make_user()
    other_id = other.id
    monkeypatch.setattr(avatar_service, "AVATAR_DIR", tmp_path)
    avatar = tmp_path / "avatar.png"
    avatar.write_bytes(b"avatar")
    other_avatar = tmp_path / "other.png"
    other_avatar.write_bytes(b"other avatar")
    user.avatar_url = "http://localhost/uploads/avatars/avatar.png"
    other.avatar_url = "http://localhost/uploads/avatars/other.png"

    db.add_all([
        AuthAccount(
            user=user, provider="google", provider_account_id="google-sub",
            email="google@example.com", email_verified=True,
        ),
        AuthAccount(
            user=other, provider="google", provider_account_id="other-sub",
            email="other@example.com", email_verified=True,
        ),
        TwoFactorRecoveryCode(user_id=user_id, code_hash="a" * 64),
        TwoFactorRecoveryCode(user_id=other_id, code_hash="b" * 64),
        make_google_flow(user_id, "a" * 64),
        make_google_flow(other_id, "b" * 64),
        make_google_flow(None, "c" * 64),
    ])
    db.commit()
    ticket = create_websocket_ticket(db, user_id)
    other_ticket = create_websocket_ticket(db, other_id)
    # Exercise the case where authentication collections are already loaded.
    assert user.linked_providers == ["google", "password"]

    delete_account(db, user)

    assert db.get(User, user_id) is None
    assert db.query(AuthAccount).filter_by(user_id=user_id).count() == 0
    assert db.query(TwoFactorRecoveryCode).filter_by(user_id=user_id).count() == 0
    assert db.query(GoogleOAuthFlow).filter_by(user_id=user_id).count() == 0
    assert db.query(WebSocketTicket).filter_by(user_id=user_id).count() == 0
    assert consume_websocket_ticket(db, ticket) is None
    assert not avatar.exists()

    assert db.get(User, other_id) is not None
    assert db.query(AuthAccount).filter_by(user_id=other_id).count() == 1
    assert db.query(TwoFactorRecoveryCode).filter_by(user_id=other_id).count() == 1
    assert db.query(GoogleOAuthFlow).filter_by(user_id=other_id).count() == 1
    assert db.query(GoogleOAuthFlow).filter_by(user_id=None).count() == 1
    assert consume_websocket_ticket(db, other_ticket) == other_id
    assert other_avatar.exists()


def test_delete_endpoint_keeps_soft_deletion_until_game_cleanup(
    app, client, db, user, auth_headers, monkeypatch, tmp_path,
):
    app.include_router(users.router, prefix="/users")
    user_id = user.id
    monkeypatch.setattr(avatar_service, "AVATAR_DIR", tmp_path)
    avatar = tmp_path / "avatar.png"
    avatar.write_bytes(b"avatar")
    user.avatar_url = "/uploads/avatars/avatar.png"
    db.commit()

    response = client.delete(f"/users/{user_id}", headers=auth_headers)

    assert response.status_code == 204
    db.expire_all()
    deactivated = db.get(User, user_id)
    assert deactivated is not None
    assert not deactivated.is_active
    assert deactivated.avatar_url is None
    assert db.query(AuthAccount).filter_by(user_id=user_id).count() == 1
    assert not avatar.exists()
    assert client.get("/users/me", headers=auth_headers).status_code == 403


def test_deleted_account_cannot_authenticate_and_can_register_again(
    app, client, db, user, auth_headers, user_credentials,
):
    app.include_router(users.router, prefix="/users")
    user_id = user.id
    username = user.username
    assert client.get("/users/me", headers=auth_headers).status_code == 200
    assert client.post("/auth/login", json=user_credentials).status_code == 200

    delete_account(db, user)

    response = client.get("/users/me", headers=auth_headers)
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_TOKEN"
    assert client.post("/auth/ws-ticket", headers=auth_headers).status_code == 401
    response = client.post("/auth/login", json=user_credentials)
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_CREDENTIALS"

    response = client.post("/auth/register", json={**user_credentials, "username": username})
    assert response.status_code == 200, response.text
    assert response.json()["id"] != user_id
    assert client.get("/users/me", headers=auth_headers).status_code == 401
    assert client.post("/auth/login", json=user_credentials).status_code == 200


def test_deleted_account_rejects_existing_two_factor_challenge(
    client, db, two_factor_enabled_user,
):
    user, secret = two_factor_enabled_user
    challenge = create_two_factor_challenge_token(user.id)
    delete_account(db, user)

    response = client.post("/auth/2fa/login", json={
        "challenge_token": challenge, "code": pyotp.TOTP(secret).now(),
    })
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "TWO_FACTOR_CHALLENGE_INVALID"

    response = client.post("/auth/2fa/recovery", json={
        "challenge_token": challenge, "recovery_code": "unused-code",
    })
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "TWO_FACTOR_CHALLENGE_INVALID"


def test_hard_delete_rolls_back_before_removing_avatar(db, user, monkeypatch, tmp_path):
    user_id = user.id
    monkeypatch.setattr(avatar_service, "AVATAR_DIR", tmp_path)
    avatar = tmp_path / "avatar.png"
    avatar.write_bytes(b"avatar")
    user.avatar_url = "http://localhost/uploads/avatars/avatar.png"
    db.commit()

    def fail_commit():
        raise IntegrityError("DELETE FROM users", {}, Exception("constraint failure"))

    invalidate = Mock()
    broadcast = Mock()
    monkeypatch.setattr(connection_manager, "invalidate_user_connections", invalidate)
    monkeypatch.setattr(connection_manager, "notify_all", broadcast)
    monkeypatch.setattr(db, "commit", fail_commit)
    with pytest.raises(HTTPException) as exc:
        delete_account(db, user)

    assert exc.value.status_code == 400
    assert db.get(User, user_id) is not None
    assert db.query(AuthAccount).filter_by(user_id=user_id).count() == 1
    assert avatar.exists()
    invalidate.assert_not_called()
    broadcast.assert_not_called()


def test_account_deleted_notification_after_commit(db, user, monkeypatch):
    user_id = user.id

    def check_committed_deletion(_payload):
        assert db.get(User, user_id) is None

    broadcast = Mock(side_effect=check_committed_deletion)
    monkeypatch.setattr(connection_manager, "notify_all", broadcast)

    delete_account(db, user)

    broadcast.assert_called_once_with({"type": "account_deleted", "user_id": user_id})


def test_avatar_cleanup_failure_does_not_undo_account_deletion(db, user, monkeypatch, caplog):
    from app.services import user_service

    user_id = user.id

    def fail_avatar_cleanup(_avatar_url):
        raise OSError("file cleanup failed")

    monkeypatch.setattr(user_service, "delete_local_avatar", fail_avatar_cleanup)
    delete_account(db, user)

    assert db.get(User, user_id) is None
    assert "Failed to remove avatar for deleted user" in caplog.text
