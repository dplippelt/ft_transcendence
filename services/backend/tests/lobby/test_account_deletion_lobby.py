from datetime import timedelta
from unittest.mock import AsyncMock, Mock

import anyio
import pytest
from fastapi import HTTPException, WebSocket
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.db.database import SessionLocal
from app.game.game_session import GameSession, JoinStatus, SessionState
from app.models.lobby import Lobby
from app.models.lobby_invitation import LobbyInvitation
from app.models.lobby_message import LobbyMessage
from app.models.user import User
from app.services import lobby_notification_service, lobby_service, user_service
from app.services.friend_service import utc_now
from app.services.lobby_service import (
    GUEST,
    HOST,
    close_lobby,
    create_lobby,
    get_member,
    join_lobby,
    leave_lobby,
    send_lobby_message,
)


@pytest.mark.parametrize("delete_host", [True, False], ids=["host", "guest"])
def test_delete_account_preserves_remaining_lobby_member(db, make_user, monkeypatch, delete_host):
    host, guest = make_user(), make_user()
    lobby_id = create_lobby(db, host, "Test Lobby").id
    join_lobby(db, guest, lobby_id)
    deleted, survivor = (host, guest) if delete_host else (guest, host)
    deleted_id, survivor_id = deleted.id, survivor.id
    send_lobby_message(db, deleted, lobby_id, "remove")
    send_lobby_message(db, survivor, lobby_id, "keep")
    invitee = make_user()
    db.add(LobbyInvitation(
        id="outgoing-invite",
        lobby_id=lobby_id,
        inviter_id=deleted_id,
        recipient_id=invitee.id,
        expires_at=utc_now() + timedelta(minutes=5),
    ))
    db.commit()
    closed = Mock()
    monkeypatch.setattr(lobby_notification_service, "notify_lobby_closed", closed)

    observed = []

    def record_updated(lobby):
        # A separate session checks whether both changes were committed.
        with SessionLocal() as observer:
            observed.append((
                lobby.id,
                [(member.user_id, member.role) for member in lobby.members],
                observer.get(User, deleted_id) is None,
                get_member(observer, lobby_id, survivor_id).role,
                get_member(observer, lobby_id, deleted_id) is None,
            ))

    updated = Mock(side_effect=record_updated)
    monkeypatch.setattr(lobby_notification_service, "notify_lobby_updated", updated)

    user_service.delete_account(db, deleted)

    assert db.get(User, deleted_id) is None
    assert get_member(db, lobby_id, deleted_id) is None
    assert get_member(db, lobby_id, survivor_id).role == HOST
    assert [message.content for message in db.query(LobbyMessage).all()] == ["keep"]
    assert db.query(LobbyInvitation).count() == 0
    updated.assert_called_once()
    closed.assert_not_called()
    assert observed == [(lobby_id, [(survivor_id, HOST)], True, HOST, True)]


def test_delete_last_member_closes_lobby(db, make_user, monkeypatch):
    deleted, invitee = make_user(), make_user()
    deleted_id = deleted.id
    lobby_id = create_lobby(db, deleted, "Empty Lobby").id
    send_lobby_message(db, deleted, lobby_id, "remove")
    db.add(LobbyInvitation(
        id="pending-invite",
        lobby_id=lobby_id,
        inviter_id=deleted_id,
        recipient_id=invitee.id,
        expires_at=utc_now() + timedelta(minutes=5),
    ))
    db.commit()
    updated = Mock()
    closed = Mock()
    monkeypatch.setattr(lobby_notification_service, "notify_lobby_updated", updated)
    monkeypatch.setattr(lobby_notification_service, "notify_lobby_closed", closed)

    user_service.delete_account(db, deleted)

    assert db.get(User, deleted_id) is None
    assert db.get(Lobby, lobby_id) is None
    assert db.query(LobbyMessage).count() == 0
    assert db.query(LobbyInvitation).count() == 0
    closed.assert_called_once_with(lobby_id)
    updated.assert_not_called()


def test_delete_account_without_membership_preserves_unrelated_lobby(db, make_user, monkeypatch):
    deleted, host = make_user(), make_user()
    deleted_id, host_id = deleted.id, host.id
    lobby_id = create_lobby(db, host, "Other Lobby").id
    db.add(LobbyInvitation(
        id="incoming-invite",
        lobby_id=lobby_id,
        inviter_id=host_id,
        recipient_id=deleted_id,
        expires_at=utc_now() + timedelta(minutes=5),
    ))
    db.commit()
    game_departure = Mock()
    monkeypatch.setattr(user_service, "leave_lobby_game_session", game_departure)
    departure = Mock()
    monkeypatch.setattr(user_service, "notify_lobby_departure", departure)

    user_service.delete_account(db, deleted)

    assert db.get(User, deleted_id) is None
    assert get_member(db, lobby_id, host_id).role == HOST
    assert db.query(LobbyInvitation).count() == 0
    departure.assert_not_called()
    game_departure.assert_not_called()


@pytest.mark.parametrize("with_guest", [True, False], ids=["transfer", "close"])
def test_failed_account_deletion_rolls_back_lobby_departure(db, make_user, monkeypatch, with_guest):
    host = make_user()
    host_id = host.id
    lobby_id = create_lobby(db, host, "Rollback Lobby").id
    guest_id = None
    if with_guest:
        guest = make_user()
        guest_id = guest.id
        join_lobby(db, guest, lobby_id)
    send_lobby_message(db, host, lobby_id, "keep")
    game_departure = Mock()
    monkeypatch.setattr(user_service, "leave_lobby_game_session", game_departure)
    departure = Mock()
    monkeypatch.setattr(user_service, "notify_lobby_departure", departure)
    monkeypatch.setattr(db, "commit", Mock(side_effect=IntegrityError("DELETE", {}, Exception("failure"))))

    with pytest.raises(HTTPException) as exc_info:
        user_service.delete_account(db, host)

    assert exc_info.value.status_code == 400
    # Inspect committed state through an independent session.
    with SessionLocal() as observer:
        assert observer.get(User, host_id) is not None
        assert observer.get(Lobby, lobby_id) is not None
        assert get_member(observer, lobby_id, host_id).role == HOST
        if guest_id is not None:
            assert get_member(observer, lobby_id, guest_id).role == GUEST
        assert [message.content for message in observer.query(LobbyMessage).all()] == ["keep"]
    departure.assert_not_called()
    game_departure.assert_not_called()



def test_lobby_flush_failure_rolls_back_before_hard_delete(db, make_user, monkeypatch):
    host, guest = make_user(), make_user()
    host_id, guest_id = host.id, guest.id
    lobby_id = create_lobby(db, host, "Flush failure").id
    join_lobby(db, guest, lobby_id)
    hard_delete = Mock()
    invalidate = Mock()
    game_departure = Mock()
    monkeypatch.setattr(user_service, "leave_lobby_game_session", game_departure)
    departure = Mock()
    monkeypatch.setattr(user_service, "hard_delete_user", hard_delete)
    monkeypatch.setattr(user_service.connection_manager, "invalidate_user_connections", invalidate)
    monkeypatch.setattr(user_service, "notify_lobby_departure", departure)
    monkeypatch.setattr(db, "flush", Mock(side_effect=IntegrityError("UPDATE", {}, Exception("failure"))))

    with pytest.raises(HTTPException) as exc_info:
        user_service.delete_account(db, host)

    assert exc_info.value.status_code == 400
    with SessionLocal() as observer:
        assert observer.get(User, host_id) is not None
        assert get_member(observer, lobby_id, host_id).role == HOST
        assert get_member(observer, lobby_id, guest_id).role == GUEST
    hard_delete.assert_not_called()
    invalidate.assert_not_called()
    departure.assert_not_called()
    game_departure.assert_not_called()


@pytest.mark.parametrize("close", [True, False], ids=["lobby-closed", "already-left"])
def test_account_deletion_tolerates_concurrent_lobby_departure(db, make_user, monkeypatch, close):
    host, guest = make_user(), make_user()
    host_id, guest_id = host.id, guest.id
    lobby_id = create_lobby(db, host, "Concurrent departure").id
    join_lobby(db, guest, lobby_id)
    deleted_id = guest_id
    original_lookup = user_service.get_user_lobby_membership

    def lookup_then_depart(session, user_id):
        membership = original_lookup(session, user_id)
        assert membership is not None
        assert membership.lobby_id == lobby_id
        # Interleave a real, committed departure between the lookup and lock.
        # Bound lock waits so an unexpected lock dependency fails the test.
        with SessionLocal() as concurrent:
            concurrent.execute(text("SET LOCAL lock_timeout = '2s'"))
            if close:
                close_lobby(concurrent, concurrent.get(User, host_id), lobby_id)
            else:
                leave_lobby(concurrent, concurrent.get(User, deleted_id), lobby_id)
        return membership

    monkeypatch.setattr(user_service, "get_user_lobby_membership", lookup_then_depart)
    game_departure = Mock()
    monkeypatch.setattr(user_service, "leave_lobby_game_session", game_departure)

    user_service.delete_account(db, guest)

    assert db.get(User, deleted_id) is None
    assert db.get(User, host_id) is not None
    assert get_member(db, lobby_id, deleted_id) is None
    if close:
        assert db.get(Lobby, lobby_id) is None
    else:
        assert get_member(db, lobby_id, host_id).role == HOST
    # The captured lobby ID is still needed if the concurrent leave's game
    # cleanup has not happened yet. Removal is safe to repeat.
    game_departure.assert_called_once_with(lobby_id, deleted_id)


@pytest.mark.parametrize("disconnected", [False, True], ids=["connected", "resumable"])
def test_account_deletion_removes_game_player(db, make_user, monkeypatch, disconnected):
    host, guest = make_user(), make_user()
    host_id, guest_id = host.id, guest.id
    lobby_id = create_lobby(db, host, "Running game").id
    join_lobby(db, guest, lobby_id)

    async def scenario():
        session = GameSession("account-deletion-test", {host_id, guest_id})
        session.state = SessionState.WAITING_FOR_PLAYERS
        monkeypatch.setitem(lobby_service._active_lobbies, lobby_id, session)
        host_socket = AsyncMock(spec=WebSocket)
        guest_socket = AsyncMock(spec=WebSocket)
        assert await session.join(host_id, host_socket) is JoinStatus.GAME_JOINED
        assert await session.join(guest_id, guest_socket) is JoinStatus.GAME_JOINED
        if disconnected:
            await session.leave(host_id, host_socket)
        assert host_id in session.game.players

        def check_departure(deletion_db, published_lobby_id):
            assert published_lobby_id == lobby_id
            assert deletion_db.get(User, host_id) is None
            assert host_id not in session.allowed_user_list
            assert host_id not in session.game.players
            assert not session.websocket_connected(host_id, host_socket)

        departure = Mock(side_effect=check_departure)
        monkeypatch.setattr(user_service, "notify_lobby_departure", departure)
        # Exercise the actual sync-to-async bridge from a worker, as in FastAPI.
        await anyio.to_thread.run_sync(user_service.delete_account, db, host)

        departure.assert_called_once_with(db, lobby_id)
        assert session.allowed_user_list == {guest_id}
        assert set(session.game.players) == {guest_id}
        assert session.websocket_connected(guest_id, guest_socket)
        guest_socket.close.assert_not_awaited()
        if disconnected:
            host_socket.close.assert_not_awaited()
        else:
            host_socket.close.assert_awaited_once_with(code=1000, reason="Left the game")
        assert await session.join(host_id, AsyncMock(spec=WebSocket)) is JoinStatus.GAME_NOT_JOINED

    anyio.run(scenario)
