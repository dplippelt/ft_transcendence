from unittest.mock import Mock, call

import pytest
from fastapi import HTTPException
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError

from app.api.v1 import chat, friends
from app.core.websocket_manager import connection_manager
from app.db.database import SessionLocal
from app.models.chat_message import ChatMessage
from app.models.friend_request import FriendRequest
from app.models.friendship import Friendship
from app.models.lobby import Lobby
from app.models.lobby_invitation import LobbyInvitation
from app.models.lobby_member import LobbyMember
from app.models.lobby_message import LobbyMessage
from app.models.user import User
from app.services import chat_service, friend_service, lobby_service
from app.services.user_service import delete_account


def befriend(db, requester, recipient):
    request = friend_service.send_friend_request(db, requester, recipient)
    friend_service.accept_friend_request(db, request.id, recipient)


def test_hard_delete_removes_social_data_and_notifies_surviving_users(
    app, client, db, make_user, make_auth_headers, monkeypatch,
):
    app.include_router(friends.router, prefix="/friends")
    app.include_router(chat.router, prefix="/chat")
    friend_a = make_user()
    deleted = make_user()
    friend_b = make_user()
    incoming = make_user()
    outgoing = make_user()
    unrelated = make_user()
    former_friend = make_user()
    deleted_id = deleted.id
    friend_a_id, friend_b_id = friend_a.id, friend_b.id
    incoming_id, outgoing_id = incoming.id, outgoing.id
    headers = make_auth_headers(friend_a)

    notification = Mock(return_value=True)
    monkeypatch.setattr(connection_manager, "notify_safely", notification)
    befriend(db, friend_a, deleted)
    befriend(db, deleted, friend_b)
    befriend(db, friend_a, unrelated)
    befriend(db, deleted, former_friend)
    friend_service.remove_friend(db, deleted, former_friend.id)
    friend_service.send_friend_request(db, incoming, deleted)
    friend_service.send_friend_request(db, deleted, outgoing)
    friend_service.send_friend_request(db, unrelated, incoming)

    db.add_all([
        ChatMessage(sender_id=deleted_id, receiver_id=friend_a_id, content="sent"),
        ChatMessage(sender_id=friend_a_id, receiver_id=deleted_id, content="received"),
        ChatMessage(sender_id=deleted_id, receiver_id=former_friend.id, content="old chat"),
        ChatMessage(sender_id=friend_a_id, receiver_id=unrelated.id, content="keep"),
    ])
    db.commit()
    assert client.get(f"/chat/{deleted_id}/messages", headers=headers).status_code == 200
    notification.reset_mock()

    def assert_committed(*args):
        # A separate session must see the deletion before any event is sent.
        with SessionLocal() as observer:
            assert observer.get(User, deleted_id) is None
        return True

    notification.side_effect = assert_committed
    delete_account(db, deleted)

    assert db.get(User, deleted_id) is None
    assert db.query(Friendship).count() == 1
    assert friend_service.get_friendship(db, friend_a_id, unrelated.id) is not None
    assert db.query(FriendRequest).count() == 2  # unrelated accepted + pending
    assert [message.content for message in db.query(ChatMessage).all()] == ["keep"]
    assert notification.call_count == 4
    notification.assert_has_calls([
        call(friend_a_id, "friendship_changed", dict),
        call(friend_b_id, "friendship_changed", dict),
        call(incoming_id, "friend_requests_changed", dict),
        call(outgoing_id, "friend_requests_changed", dict),
    ], any_order=True)

    response = client.get("/friends", headers=headers)
    assert response.status_code == 200
    assert [entry["friend"]["id"] for entry in response.json()["friends"]] == [unrelated.id]
    response = client.get(f"/chat/{deleted_id}/messages", headers=headers)
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "NOT_FRIENDS"
    response = client.post(f"/chat/{deleted_id}/messages", headers=headers, json={"content": "hello"})
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "USER_NOT_FOUND"
    assert client.get("/friends/requests/outgoing", headers=make_auth_headers(incoming)).json() == []
    assert client.get("/friends/requests/incoming", headers=make_auth_headers(outgoing)).json() == []


def test_hard_delete_removes_messages_from_a_previously_left_lobby(db, make_user):
    deleted = make_user()
    host = make_user()
    lobby = Lobby(name="Remaining lobby")
    db.add(lobby)
    db.flush()
    lobby_id = lobby.id
    db.add_all([
        LobbyMember(lobby_id=lobby_id, user_id=host.id, role="host"),
        LobbyMessage(lobby_id=lobby_id, sender_id=deleted.id, content="delete"),
        LobbyMessage(lobby_id=lobby_id, sender_id=host.id, content="keep"),
    ])
    db.commit()

    delete_account(db, deleted)

    assert db.get(Lobby, lobby_id) is not None
    assert [message.content for message in db.query(LobbyMessage).all()] == ["keep"]
    assert db.query(LobbyMember).one().user_id == host.id


def test_failed_hard_delete_does_not_notify_friends_or_requests(db, make_user, monkeypatch):
    deleted = make_user()
    friend = make_user()
    requester = make_user()
    deleted_id = deleted.id
    notification = Mock(return_value=True)
    monkeypatch.setattr(connection_manager, "notify_safely", notification)
    befriend(db, deleted, friend)
    friend_service.send_friend_request(db, requester, deleted)
    notification.reset_mock()

    def fail_commit():
        raise IntegrityError("DELETE FROM users", {}, Exception("constraint failure"))

    monkeypatch.setattr(db, "commit", fail_commit)
    with pytest.raises(HTTPException) as exc:
        delete_account(db, deleted)

    assert exc.value.status_code == 400
    assert db.get(User, deleted_id) is not None
    assert db.query(Friendship).count() == 1
    assert db.query(FriendRequest).count() == 2
    notification.assert_not_called()


@pytest.mark.parametrize("operation", ["message", "invite"])
@pytest.mark.parametrize("delete_recipient", [True, False], ids=["deleted-recipient", "other-integrity-error"])
def test_recipient_integrity_failure(db, make_user, monkeypatch, operation, delete_recipient):
    sender, recipient = make_user(), make_user()
    sender_id, recipient_id = sender.id, recipient.id
    befriend(db, sender, recipient)
    lobby_id = lobby_service.create_lobby(db, sender, "Invite lobby").id
    monkeypatch.setattr(lobby_service, "_recent_invites", {})
    monkeypatch.setattr(lobby_service, "_invite_send_times", {})
    commit = db.commit
    unrelated_error = IntegrityError("INSERT", {}, Exception("unrelated constraint"))

    def concurrent_commit():
        if not delete_recipient:
            raise unrelated_error
        # All service checks have passed; remove the recipient in a separate
        # transaction before the pending INSERT reaches its FK check.
        with SessionLocal() as other:
            other.execute(delete(User).where(User.id == recipient_id))
            other.commit()
        commit()

    monkeypatch.setattr(db, "commit", concurrent_commit)

    def send():
        if operation == "message":
            chat_service.send_message(db, sender, recipient, "hello")
        else:
            lobby_service.invite_friend_to_lobby(db, sender, lobby_id, recipient_id)

    if delete_recipient:
        with pytest.raises(HTTPException) as exc:
            send()
        assert exc.value.status_code == 404
        assert exc.value.detail["code"] == "USER_NOT_FOUND"
    else:
        with pytest.raises(IntegrityError) as exc:
            send()
        assert exc.value is unrelated_error

    # The session is usable after rollback, with no failed write persisted.
    assert db.query(ChatMessage).count() == 0
    assert db.query(LobbyInvitation).count() == 0
    assert db.get(User, sender_id) is not None
    assert not lobby_service._recent_invites
    assert not lobby_service._invite_send_times.get(sender_id)
