from datetime import timedelta
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.db.database import SessionLocal
from app.models.lobby import Lobby
from app.models.lobby_invitation import LobbyInvitation
from app.models.lobby_message import LobbyMessage
from app.models.user import User
from app.services import lobby_notification_service, user_service
from app.services.friend_service import utc_now
from app.services.lobby_service import (
    GUEST,
    HOST,
    create_lobby,
    get_member,
    join_lobby,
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
    departure = Mock()
    monkeypatch.setattr(user_service, "notify_lobby_departure", departure)

    user_service.delete_account(db, deleted)

    assert db.get(User, deleted_id) is None
    assert get_member(db, lobby_id, host_id).role == HOST
    assert db.query(LobbyInvitation).count() == 0
    departure.assert_not_called()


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



def test_lobby_flush_failure_rolls_back_before_hard_delete(db, make_user, monkeypatch):
    host, guest = make_user(), make_user()
    host_id, guest_id = host.id, guest.id
    lobby_id = create_lobby(db, host, "Flush failure").id
    join_lobby(db, guest, lobby_id)
    hard_delete = Mock()
    invalidate = Mock()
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
