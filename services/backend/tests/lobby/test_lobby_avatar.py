from base64 import b64decode
from unittest.mock import AsyncMock, call

import pytest
from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient

from app.api.v1 import friends, users
from app.core.websocket_manager import connection_manager
from app.models.friend_request import FriendRequest
from app.models.friendship import Friendship
from app.services import (
    avatar_service,
    friend_notification_service,
    lobby_notification_service,
    lobby_service,
)

PNG = b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC"
)


@pytest.fixture()
def avatar_client(app, monkeypatch, tmp_path):
    monkeypatch.setattr(users, "AVATAR_DIR", tmp_path)
    monkeypatch.setattr(avatar_service, "AVATAR_DIR", tmp_path)
    app.include_router(users.router, prefix="/users")
    app.include_router(friends.router, prefix="/friends")
    app.mount("/uploads/avatars", StaticFiles(directory=tmp_path), name="avatars")

    with TestClient(app) as client:
        yield client


def upload_avatar(client, user_id, headers):
    return client.put(
        f"/users/{user_id}/avatar",
        files={"avatar": ("avatar.png", PNG, "image/png")},
        headers=headers,
    )


def test_lobby_broadcasts_updated_member_avatar(
    avatar_client, db, auth_headers, user, make_user, make_auth_headers, monkeypatch,
):
    messages = []
    monkeypatch.setattr(connection_manager, "notify_all", messages.append)

    guest = make_user()
    guest_headers = make_auth_headers(guest)
    old_avatar = upload_avatar(avatar_client, guest.id, guest_headers)
    assert old_avatar.status_code == 200
    old_url = old_avatar.json()["avatar_url"]
    # The guest isn't a lobby member yet.
    assert messages == [{"type": "public_profile_changed", "user_id": guest.id}]

    create = avatar_client.post("/lobbies", json={"name": "Avatar lobby"}, headers=auth_headers)
    assert create.status_code == 201
    lobby_id = create.json()["id"]
    db.add(Friendship(user_a_id=min(user.id, guest.id), user_b_id=max(user.id, guest.id)))
    db.commit()
    monkeypatch.setattr(lobby_service, "_recent_invites", {})
    monkeypatch.setattr(lobby_service, "_invite_send_times", {})
    invites = []

    def capture_invite(user_id, message_type, build_fields):
        invites.append(build_fields())
        return True

    monkeypatch.setattr(connection_manager, "notify_safely", capture_invite)
    invite = avatar_client.post(
        f"/lobbies/{lobby_id}/invite", json={"friend_id": guest.id}, headers=auth_headers,
    )
    assert invite.status_code == 200
    assert invite.json()["delivered"] is True

    join = avatar_client.post(
        f"/lobbies/{lobby_id}/switch",
        json={"invitation_id": invites[0]["invitation_id"], "confirmed": True},
        headers=guest_headers,
    )
    assert join.status_code == 200
    old_member = next(member for member in messages[-1]["lobby"]["members"] if member["user"]["id"] == guest.id)
    assert old_member["user"]["avatar_url"] == old_url
    messages.clear()

    upload = upload_avatar(avatar_client, guest.id, guest_headers)
    assert upload.status_code == 200
    new_url = upload.json()["avatar_url"]
    assert new_url != old_url

    assert len(messages) == 2
    assert messages[0] == {"type": "public_profile_changed", "user_id": guest.id}
    assert messages[1]["type"] == "lobby_updated"
    assert messages[1]["lobby"]["id"] == lobby_id
    member = next(member for member in messages[1]["lobby"]["members"] if member["user"]["id"] == guest.id)
    assert member["user"]["avatar_url"] == new_url

    refreshed = avatar_client.get(f"/lobbies/{lobby_id}", headers=auth_headers)
    assert refreshed.status_code == 200
    refreshed_member = next(
        member for member in refreshed.json()["members"] if member["user"]["id"] == guest.id
    )
    assert refreshed_member["user"]["avatar_url"] == new_url


@pytest.mark.parametrize("filename, contents, content_type", [
    ("avatar.txt", b"not an image", "text/plain"),
    ("avatar.png", b"not an image", "image/png"),
])
def test_rejected_avatar_upload_does_not_notify_lobby(
    avatar_client, user, auth_headers, monkeypatch, filename, contents, content_type,
):
    create = avatar_client.post("/lobbies", json={"name": "Avatar lobby"}, headers=auth_headers)
    assert create.status_code == 201
    messages = []
    monkeypatch.setattr(connection_manager, "notify_all", messages.append)

    upload = avatar_client.put(
        f"/users/{user.id}/avatar",
        files={"avatar": (filename, contents, content_type)},
        headers=auth_headers,
    )

    assert upload.status_code == 400
    assert messages == []


def test_avatar_upload_succeeds_if_lobby_notification_lookup_fails(
    avatar_client, user, auth_headers, monkeypatch,
):
    create = avatar_client.post("/lobbies", json={"name": "Avatar lobby"}, headers=auth_headers)
    assert create.status_code == 201
    lobby_id = create.json()["id"]

    def fail_lookup(*args):
        raise RuntimeError("Test notification failure")

    monkeypatch.setattr(lobby_notification_service, "get_user_lobby_membership", fail_lookup)

    upload = upload_avatar(avatar_client, user.id, auth_headers)

    assert upload.status_code == 200
    refreshed = avatar_client.get(f"/lobbies/{lobby_id}", headers=auth_headers)
    assert refreshed.status_code == 200
    assert refreshed.json()["members"][0]["user"]["avatar_url"] == upload.json()["avatar_url"]


def test_avatar_update_notifies_public_viewers_and_confirmed_friends(
    avatar_client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch,
):
    first_friend = make_user()
    second_friend = make_user()
    unrelated_user = make_user()
    db.add_all([
        Friendship(user_a_id=min(user.id, friend.id), user_b_id=max(user.id, friend.id))
        for friend in (first_friend, second_friend)
    ])
    db.commit()

    first_tab = AsyncMock()
    second_tab = AsyncMock()
    other_friend_tab = AsyncMock()
    unrelated_tab = AsyncMock()

    monkeypatch.setattr(connection_manager, "active_connections", {
        first_friend.id: [first_tab, second_tab],
        second_friend.id: [other_friend_tab],
        unrelated_user.id: [unrelated_tab],
    })

    upload = upload_avatar(avatar_client, user.id, auth_headers)

    assert upload.status_code == 200
    public_event = {"type": "public_profile_changed", "user_id": user.id}
    for socket in (first_tab, second_tab, other_friend_tab):
        assert socket.send_json.await_args_list == [
            call({"type": "friend_profile_changed"}),
            call(public_event),
        ]
    unrelated_tab.send_json.assert_awaited_once_with(public_event)

    friend_list = avatar_client.get("/friends", headers=make_auth_headers(first_friend))
    assert friend_list.status_code == 200
    assert friend_list.json()["friends"][0]["friend"]["avatar_url"] == upload.json()["avatar_url"]
    public_profile = avatar_client.get(f"/users/{user.id}", headers=make_auth_headers(unrelated_user))
    assert public_profile.status_code == 200
    assert public_profile.json()["avatar_url"] == upload.json()["avatar_url"]


@pytest.mark.parametrize(("field", "value"), [
    ("username", "updated_username"),
    ("display_name", "Updated Name"),
])
def test_profile_update_notifies_friends_lobby_and_public_viewers(
    avatar_client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch, field, value,
):
    friend = make_user()
    db.add(Friendship(user_a_id=min(user.id, friend.id), user_b_id=max(user.id, friend.id)))
    db.commit()
    create = avatar_client.post("/lobbies", json={"name": "Profile lobby"}, headers=auth_headers)
    assert create.status_code == 201
    lobby_id = create.json()["id"]

    notifications = []
    broadcasts = []

    def capture_notification(user_id, message_type, build_fields):
        notifications.append((user_id, message_type, build_fields()))
        return True

    monkeypatch.setattr(connection_manager, "notify_safely", capture_notification)
    monkeypatch.setattr(connection_manager, "notify_all", broadcasts.append)

    response = avatar_client.patch("/users/me", json={field: value}, headers=auth_headers)

    assert response.status_code == 200
    assert response.json()[field] == value
    assert notifications == [(friend.id, "friend_profile_changed", {})]
    assert len(broadcasts) == 2
    assert broadcasts[0] == {"type": "public_profile_changed", "user_id": user.id}
    assert broadcasts[1]["type"] == "lobby_updated"
    assert broadcasts[1]["lobby"]["id"] == lobby_id
    assert broadcasts[1]["lobby"]["members"][0]["user"][field] == value

    friend_list = avatar_client.get("/friends", headers=make_auth_headers(friend))
    assert friend_list.status_code == 200
    assert friend_list.json()["friends"][0]["friend"][field] == value

    # Sending the same profile values again does not invalidate caches.
    unchanged = avatar_client.patch("/users/me", json={field: value}, headers=auth_headers)
    assert unchanged.status_code == 200
    assert len(notifications) == 1
    assert len(broadcasts) == 2


@pytest.mark.parametrize(("field", "value"), [
    ("username", "updated_username"),
    ("display_name", "Updated Name"),
    ("avatar_url", None),
])
def test_profile_change_refreshes_pending_friend_requests(
    avatar_client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch, field, value,
):
    recipient = make_user()
    requester = make_user()
    rejected_user = make_user()
    confirmed_friend = make_user()
    unrelated_user = make_user()

    def make_request(sender, receiver, status):
        return FriendRequest(
            requester_id=sender.id,
            recipient_id=receiver.id,
            pair_user_a_id=min(sender.id, receiver.id),
            pair_user_b_id=max(sender.id, receiver.id),
            status=status,
        )

    outgoing = make_request(user, recipient, "pending")
    incoming = make_request(requester, user, "pending")
    db.add_all([
        outgoing,
        incoming,
        make_request(user, rejected_user, "rejected"),
        make_request(user, confirmed_friend, "accepted"),
        Friendship(user_a_id=min(user.id, confirmed_friend.id), user_b_id=max(user.id, confirmed_friend.id)),
    ])
    db.commit()
    outgoing_id, incoming_id = outgoing.id, incoming.id

    recipient_tab = AsyncMock()
    other_recipient_tab = AsyncMock()
    requester_tab = AsyncMock()
    rejected_tab = AsyncMock()
    friend_tab = AsyncMock()
    unrelated_tab = AsyncMock()
    monkeypatch.setattr(connection_manager, "active_connections", {
        recipient.id: [recipient_tab, other_recipient_tab],
        requester.id: [requester_tab],
        rejected_user.id: [rejected_tab],
        confirmed_friend.id: [friend_tab],
        unrelated_user.id: [unrelated_tab],
    })

    if field == "avatar_url":
        response = upload_avatar(avatar_client, user.id, auth_headers)
    else:
        response = avatar_client.patch("/users/me", json={field: value}, headers=auth_headers)

    assert response.status_code == 200
    public_event = {"type": "public_profile_changed", "user_id": user.id}
    for socket in (recipient_tab, other_recipient_tab, requester_tab):
        assert socket.send_json.await_args_list == [
            call({"type": "friend_requests_changed"}),
            call(public_event),
        ]
    for socket in (rejected_tab, unrelated_tab):
        socket.send_json.assert_awaited_once_with(public_event)
    assert friend_tab.send_json.await_args_list == [
        call({"type": "friend_profile_changed"}),
        call(public_event),
    ]

    # Both request lists return the current profile, without changing request state.
    incoming_list = avatar_client.get("/friends/requests/incoming", headers=make_auth_headers(recipient))
    outgoing_list = avatar_client.get("/friends/requests/outgoing", headers=make_auth_headers(requester))
    for result, request_id, profile_key in (
        (incoming_list, outgoing_id, "requester"),
        (outgoing_list, incoming_id, "recipient"),
    ):
        assert result.status_code == 200
        requests = result.json()
        assert len(requests) == 1
        assert requests[0]["id"] == request_id
        assert requests[0]["status"] == "pending"
        assert requests[0][profile_key][field] == response.json()[field]


def test_rejected_username_update_does_not_send_notifications(
    avatar_client, db, user, auth_headers, make_user, monkeypatch,
):
    friend = make_user()
    db.add(Friendship(user_a_id=min(user.id, friend.id), user_b_id=max(user.id, friend.id)))
    db.commit()
    create = avatar_client.post("/lobbies", json={"name": "Profile lobby"}, headers=auth_headers)
    assert create.status_code == 201

    notifications = []
    broadcasts = []
    monkeypatch.setattr(connection_manager, "notify_safely", lambda *args: notifications.append(args))
    monkeypatch.setattr(connection_manager, "notify_all", broadcasts.append)

    response = avatar_client.patch("/users/me", json={"username": friend.username}, headers=auth_headers)

    assert response.status_code == 400
    assert notifications == []
    assert broadcasts == []


@pytest.mark.parametrize("lookup", ["get_friend_ids", "get_pending_request_user_ids"])
def test_failed_profile_notification_lookup_does_not_prevent_lobby_update(
    avatar_client, user, auth_headers, monkeypatch, lookup,
):
    create = avatar_client.post("/lobbies", json={"name": "Profile lobby"}, headers=auth_headers)
    assert create.status_code == 201
    broadcasts = []
    monkeypatch.setattr(connection_manager, "notify_all", broadcasts.append)

    def fail_lookup(*args):
        raise RuntimeError("Test notification failure")

    monkeypatch.setattr(friend_notification_service, lookup, fail_lookup)

    response = avatar_client.patch("/users/me", json={"username": "updated_username"}, headers=auth_headers)

    assert response.status_code == 200
    assert broadcasts[0] == {"type": "public_profile_changed", "user_id": user.id}
    assert broadcasts[1]["lobby"]["members"][0]["user"]["username"] == "updated_username"
