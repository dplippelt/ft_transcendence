import secrets
from datetime import timedelta
from types import SimpleNamespace

import pytest

import app.api.v1.lobbies as lobbies_module
from app.core.exceptions import ErrorCode
from app.core.websocket_manager import connection_manager
from app.models.lobby_invitation import LobbyInvitation
from app.services.friend_service import utc_now


# AUTH
def test_lobbies_requires_authentication(client):
    # Act
    response = client.get("/lobbies")

    # Assert
    assert response.status_code == 401


# CREATE
def test_create_lobby(client, auth_headers, user):
    # Act
    response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 201

    data = response.json()

    assert data["id"] is not None
    assert data["name"] == "Test Lobby"
    assert len(data["members"]) == 1

    member = data["members"][0]

    assert member["role"] == "host"
    assert member["user"]["id"] == user.id


# LIST
def test_get_lobbies(client, auth_headers, make_user, make_auth_headers,):
    # Arrange
    response1 = client.post(
        "/lobbies",
        json={"name": "Lobby One"},
        headers=auth_headers,
    )

    another_user = make_user()
    another_headers = make_auth_headers(another_user)

    response2 = client.post(
        "/lobbies",
        json={"name": "Lobby Two"},
        headers=another_headers,
    )

    assert response1.status_code == 201
    assert response2.status_code == 201

    # Act
    response = client.get(
        "/lobbies",
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 200

    data = response.json()

    assert len(data) == 2
    assert {lobby["name"] for lobby in data} == {
        "Lobby One",
        "Lobby Two",
    }


# GET
def test_get_lobby(client, auth_headers):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )

    lobby_id = create_response.json()["id"]

    # Act
    response = client.get(
        f"/lobbies/{lobby_id}",
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 200

    data = response.json()

    assert data["id"] == lobby_id
    assert data["name"] == "Test Lobby"


def test_get_lobby_rejects_missing_lobby(client, auth_headers):
    # Act
    response = client.get(
        "/lobbies/999",
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == ErrorCode.LOBBY_NOT_FOUND


# JOIN
def test_join_lobby(
    client,
    auth_headers,
    make_user,
    make_auth_headers,
):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )

    lobby_id = create_response.json()["id"]

    guest = make_user()
    guest_headers = make_auth_headers(guest)

    # Act
    response = client.post(
        f"/lobbies/{lobby_id}/join",
        headers=guest_headers,
    )

    # Assert
    assert response.status_code == 200

    data = response.json()

    assert len(data["members"]) == 2

    guest_member = next(
        member
        for member in data["members"]
        if member["user"]["id"] == guest.id
    )

    assert guest_member["role"] == "guest"


# LEAVE
def test_leave_lobby(
    client,
    auth_headers,
    make_user,
    make_auth_headers,
):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )

    lobby_id = create_response.json()["id"]

    guest = make_user()
    guest_headers = make_auth_headers(guest)

    client.post(
        f"/lobbies/{lobby_id}/join",
        headers=guest_headers,
    )

    # Act
    response = client.post(
        f"/lobbies/{lobby_id}/leave",
        headers=guest_headers,
    )

    # Assert
    assert response.status_code == 204

    lobby_response = client.get(
        f"/lobbies/{lobby_id}",
        headers=auth_headers,
    )

    members = lobby_response.json()["members"]

    assert len(members) == 1
    assert members[0]["user"]["id"] != guest.id


# CLOSE
def test_close_lobby(client, auth_headers):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )

    lobby_id = create_response.json()["id"]

    # Act
    response = client.delete(
        f"/lobbies/{lobby_id}",
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 204

    get_response = client.get(
        f"/lobbies/{lobby_id}",
        headers=auth_headers,
    )

    assert get_response.status_code == 404
    assert (
        get_response.json()["detail"]["code"]
        == ErrorCode.LOBBY_NOT_FOUND
    )


def test_join_full_lobby_returns_conflict(client, auth_headers, make_user, make_auth_headers,):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )

    lobby_id = create_response.json()["id"]

    guest = make_user()
    guest_headers = make_auth_headers(guest)

    client.post(
        f"/lobbies/{lobby_id}/join",
        headers=guest_headers,
    )

    new_guest = make_user()
    new_guest_headers = make_auth_headers(new_guest)

    # Act
    response = client.post(
        f"/lobbies/{lobby_id}/join",
        headers=new_guest_headers,
    )

    # Assert
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == ErrorCode.LOBBY_FULL


def test_join_lobby_notifies_members(client, auth_headers, make_user, make_auth_headers, monkeypatch,):
    # Arrange
    response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )
    lobby_id = response.json()["id"]

    guest = make_user()

    notified_lobbies = []

    def fake_notify_lobby_updated(lobby):
        notified_lobbies.append(lobby.id)

    monkeypatch.setattr(
        "app.api.v1.lobbies.notify_lobby_updated",
        fake_notify_lobby_updated,
    )

    # Act
    response = client.post(
        f"/lobbies/{lobby_id}/join",
        headers=make_auth_headers(guest),
    )

    # Assert
    assert response.status_code == 200
    assert notified_lobbies == [lobby_id]


def test_leave_lobby_notifies_members(client, auth_headers, make_user, make_auth_headers, monkeypatch,):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )
    lobby_id = create_response.json()["id"]

    guest = make_user()
    guest_headers = make_auth_headers(guest)

    client.post(
        f"/lobbies/{lobby_id}/join",
        headers=guest_headers,
    )

    notified = []

    def fake_notify_lobby_updated(lobby):
        notified.append(lobby.id)

    monkeypatch.setattr(
        "app.api.v1.lobbies.notify_lobby_updated",
        fake_notify_lobby_updated,
    )

    # Act
    response = client.post(
        f"/lobbies/{lobby_id}/leave",
        headers=guest_headers,
    )

    # Assert
    assert response.status_code == 204
    assert notified == [lobby_id]


def test_close_lobby_notifies_closed(client, auth_headers, monkeypatch):
    # Arrange
    create_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )
    lobby_id = create_response.json()["id"]

    notified = []

    def fake_notify_lobby_closed(closed_lobby_id):
        notified.append(closed_lobby_id)

    monkeypatch.setattr(
        lobbies_module,
        "notify_lobby_closed",
        fake_notify_lobby_closed,
    )

    # Act
    response = client.delete(
        f"/lobbies/{lobby_id}",
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 204
    assert notified == [lobby_id]


def test_failed_join_does_not_notify_members(client, auth_headers, make_user, make_auth_headers, monkeypatch,):
    # Arrange
    lobby_response = client.post(
        "/lobbies",
        json={"name": "Test Lobby"},
        headers=auth_headers,
    )
    lobby_id = lobby_response.json()["id"]

    guest = make_user()
    client.post(
        f"/lobbies/{lobby_id}/join",
        headers=make_auth_headers(guest),
    )

    third_user = make_user()

    notification_count = 0

    def fake_notify_lobby_updated(lobby):
        nonlocal notification_count
        notification_count += 1

    monkeypatch.setattr(
        "app.api.v1.lobbies.notify_lobby_updated",
        fake_notify_lobby_updated,
    )

    # Act
    response = client.post(
        f"/lobbies/{lobby_id}/join",
        headers=make_auth_headers(third_user),
    )

    # Assert
    assert response.status_code == 409
    assert notification_count == 0


def test_public_lobby_updates_are_broadcast(client, auth_headers, make_user, make_auth_headers, monkeypatch):
    # A non-member browsing public lobbies must see changes too.
    messages = []
    monkeypatch.setattr(connection_manager, "notify_all", messages.append)

    create = client.post("/lobbies", json={"name": "Public lobby"}, headers=auth_headers)
    assert create.status_code == 201
    lobby_id = create.json()["id"]

    guest = make_user()
    guest_headers = make_auth_headers(guest)
    join = client.post(f"/lobbies/{lobby_id}/join", headers=guest_headers)
    assert join.status_code == 200
    leave = client.post(f"/lobbies/{lobby_id}/leave", headers=guest_headers)
    assert leave.status_code == 204
    close = client.delete(f"/lobbies/{lobby_id}", headers=auth_headers)
    assert close.status_code == 204

    assert [message["type"] for message in messages] == [
        "lobby_updated", "lobby_updated", "lobby_updated", "lobby_closed"
    ]
    assert [len(message["lobby"]["members"]) for message in messages[:3]] == [1, 2, 1]
    assert messages[3]["lobby_id"] == lobby_id


def test_invite_online_friend_delivers_payload_and_rejects_repeat(
    client, db, auth_headers, user, make_user, monkeypatch,
):
    from app.models.friendship import Friendship
    from app.services import lobby_service

    # The cooldown dictionaries are shared by the process, so isolate this test.
    monkeypatch.setattr(lobby_service, "_recent_invites", {})
    monkeypatch.setattr(lobby_service, "_invite_send_times", {})
    friend = make_user()
    db.add(Friendship(user_a_id=min(user.id, friend.id), user_b_id=max(user.id, friend.id)))
    db.commit()

    create = client.post("/lobbies", json={"name": "Invite test"}, headers=auth_headers)
    lobby_id = create.json()["id"]
    payloads = []

    def fake_notify(user_id, message_type, build_fields):
        payloads.append((user_id, message_type, build_fields()))
        return True

    monkeypatch.setattr(connection_manager, "notify_safely", fake_notify)

    response = client.post(f"/lobbies/{lobby_id}/invite", json={"friend_id": friend.id}, headers=auth_headers)
    assert response.status_code == 200
    assert response.json() == {"delivered": True}
    assert len(payloads) == 1
    assert payloads[0][0] == friend.id
    assert payloads[0][1] == "lobby_invite"
    assert payloads[0][2]["lobby_id"] == lobby_id
    assert payloads[0][2]["inviter"]["id"] == user.id
    assert db.get(LobbyInvitation, payloads[0][2]["invitation_id"]).recipient_id == friend.id

    repeat = client.post(f"/lobbies/{lobby_id}/invite", json={"friend_id": friend.id}, headers=auth_headers)
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == ErrorCode.INVITE_ALREADY_SENT
    assert len(payloads) == 1


def test_invite_offline_friend_returns_not_delivered(
    client, db, auth_headers, user, make_user, monkeypatch,
):
    from app.models.friendship import Friendship
    from app.services import lobby_service

    monkeypatch.setattr(lobby_service, "_recent_invites", {})
    monkeypatch.setattr(lobby_service, "_invite_send_times", {})
    friend = make_user()
    db.add(Friendship(user_a_id=min(user.id, friend.id), user_b_id=max(user.id, friend.id)))
    db.commit()

    create = client.post("/lobbies", json={"name": "Offline invite"}, headers=auth_headers)
    lobby_id = create.json()["id"]
    monkeypatch.setattr(connection_manager, "notify_safely", lambda *_args: False)

    response = client.post(f"/lobbies/{lobby_id}/invite", json={"friend_id": friend.id}, headers=auth_headers)
    assert response.status_code == 200
    assert response.json() == {"delivered": False}


def test_invite_rejects_non_friend_and_self_without_notification(
    client, auth_headers, user, make_user, monkeypatch,
):
    from app.services import lobby_service

    monkeypatch.setattr(lobby_service, "_recent_invites", {})
    monkeypatch.setattr(lobby_service, "_invite_send_times", {})
    create = client.post("/lobbies", json={"name": "Private invite"}, headers=auth_headers)
    lobby_id = create.json()["id"]

    sent = []
    monkeypatch.setattr(connection_manager, "notify_safely", lambda *args: sent.append(args))

    stranger = make_user()
    no_friendship = client.post(
        f"/lobbies/{lobby_id}/invite", json={"friend_id": stranger.id}, headers=auth_headers
    )
    assert no_friendship.status_code == 404
    assert no_friendship.json()["detail"]["code"] == ErrorCode.FRIENDSHIP_NOT_FOUND

    self_invite = client.post(
        f"/lobbies/{lobby_id}/invite", json={"friend_id": user.id}, headers=auth_headers
    )
    assert self_invite.status_code == 400
    assert self_invite.json()["detail"]["code"] == ErrorCode.CANNOT_INVITE_SELF
    assert sent == []


def test_create_lobby_rejects_user_already_in_lobby(client, auth_headers):
    # Arrange
    response = client.post(
        "/lobbies",
        json={"name": "Lobby A"},
        headers=auth_headers,
    )
    assert response.status_code == 201

    # Act
    response = client.post(
        "/lobbies",
        json={"name": "Lobby B"},
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 409
    assert (
        response.json()["detail"]["code"]
        == ErrorCode.ALREADY_IN_ANOTHER_LOBBY
    )


def test_join_lobby_rejects_user_already_in_another_lobby(client, auth_headers, make_user, make_auth_headers):
    # Arrange
    response = client.post(
        "/lobbies",
        json={"name": "Lobby A"},
        headers=auth_headers,
    )
    assert response.status_code == 201

    another_user = make_user()
    another_headers = make_auth_headers(another_user)

    response = client.post(
        "/lobbies",
        json={"name": "Lobby B"},
        headers=another_headers,
    )
    assert response.status_code == 201

    lobby_b_id = response.json()["id"]

    # Act
    response = client.post(
        f"/lobbies/{lobby_b_id}/join",
        headers=auth_headers,
    )

    # Assert
    assert response.status_code == 409
    assert (
        response.json()["detail"]["code"]
        == ErrorCode.ALREADY_IN_ANOTHER_LOBBY
    )


# SWITCH

def _invitation_for(db, target_lobby_id: int, inviter_id: int, recipient_id: int) -> str:
    invitation_id = secrets.token_urlsafe(32)
    db.add(LobbyInvitation(
        id=invitation_id,
        lobby_id=target_lobby_id,
        inviter_id=inviter_id,
        recipient_id=recipient_id,
        expires_at=utc_now() + timedelta(minutes=10),
    ))
    db.commit()
    return invitation_id



def test_switch_route_guest_notifies_old_and_new_lobbies(client, db, auth_headers, make_user, make_auth_headers, monkeypatch,):
    source = client.post("/lobbies", json={"name": "Old lobby"}, headers=auth_headers).json()
    guest = make_user()
    guest_headers = make_auth_headers(guest)
    client.post(f"/lobbies/{source['id']}/join", headers=guest_headers)
    target_host = make_user()
    target = client.post(
        "/lobbies", json={"name": "New lobby"},
        headers=make_auth_headers(target_host),
    ).json()
    token = _invitation_for(db, target["id"], target_host.id, guest.id)
    updates = []
    monkeypatch.setattr(connection_manager, "notify_all", updates.append)

    response = client.post(f"/lobbies/{target['id']}/switch", json={"confirmed": True, "invitation_id": token}, headers=guest_headers)

    assert response.status_code == 200
    assert any(member["user"]["id"] == guest.id for member in response.json()["members"])
    assert [update["type"] for update in updates] == ["lobby_updated", "lobby_updated"]
    assert [update["lobby"]["id"] for update in updates] == [source["id"], target["id"]]


def test_switch_route_host_notifies_closed_and_target(
    client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch,
):
    source = client.post("/lobbies", json={"name": "Old lobby"}, headers=auth_headers).json()
    target_host = make_user()
    target = client.post(
        "/lobbies", json={"name": "New lobby"},
        headers=make_auth_headers(target_host),
    ).json()
    token = _invitation_for(db, target["id"], target_host.id, user.id)
    updates = []
    monkeypatch.setattr(connection_manager, "notify_all", updates.append)

    response = client.post(f"/lobbies/{target['id']}/switch", json={"confirmed": True, "invitation_id": token}, headers=auth_headers)

    assert response.status_code == 200
    assert [update["type"] for update in updates] == ["lobby_closed", "lobby_updated"]
    assert updates[0]["lobby_id"] == source["id"]
    assert updates[1]["lobby"]["id"] == target["id"]


def test_switch_route_failed_switch_does_not_broadcast(
    client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch,
):
    source = client.post("/lobbies", json={"name": "Old lobby"}, headers=auth_headers).json()
    host = make_user()
    target = client.post(
        "/lobbies", json={"name": "Full lobby"},
        headers=make_auth_headers(host),
    ).json()
    token = _invitation_for(db, target["id"], host.id, user.id)
    client.post(f"/lobbies/{target['id']}/join", headers=make_auth_headers(make_user()))
    updates = []
    monkeypatch.setattr(connection_manager, "notify_all", updates.append)

    response = client.post(f"/lobbies/{target['id']}/switch", json={"confirmed": True, "invitation_id": token}, headers=auth_headers)

    assert response.status_code == 409
    assert updates == []
    assert client.get(f"/lobbies/{source['id']}", headers=auth_headers).status_code == 200


def test_switch_route_idempotent_does_not_broadcast(client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch):
    inviter = make_user()
    lobby = client.post("/lobbies", json={"name": "My lobby"}, headers=make_auth_headers(inviter)).json()
    token = _invitation_for(db, lobby["id"], inviter.id, user.id)
    client.post(f"/lobbies/{lobby['id']}/join", headers=auth_headers)
    updates = []
    monkeypatch.setattr(connection_manager, "notify_all", updates.append)

    response = client.post(f"/lobbies/{lobby['id']}/switch", json={"invitation_id": token}, headers=auth_headers)

    assert response.status_code == 200
    assert updates == []


def test_switch_route_requires_authentication(client):
    response = client.post("/lobbies/1/switch", json={"invitation_id": "some-unpredictable-invite-id"})
    assert response.status_code == 401


def test_switch_route_asks_for_confirmation_when_membership_is_not_known_to_client(
    client, db, user, auth_headers, make_user, make_auth_headers, monkeypatch,
):
    source = client.post("/lobbies", json={"name": "Old lobby"}, headers=auth_headers).json()
    target_host = make_user()
    target = client.post(
        "/lobbies", json={"name": "New lobby"},
        headers=make_auth_headers(target_host),
    ).json()
    token = _invitation_for(db, target["id"], target_host.id, user.id)
    updates = []
    monkeypatch.setattr(connection_manager, "notify_all", updates.append)

    response = client.post(f"/lobbies/{target['id']}/switch", json={"invitation_id": token}, headers=auth_headers)

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == ErrorCode.LOBBY_SWITCH_CONFIRMATION_REQUIRED
    assert updates == []
    assert client.get(f"/lobbies/{source['id']}", headers=auth_headers).status_code == 200


def test_switch_route_requires_invitation_even_for_public_lobby(
    client, db, user, auth_headers, make_user, make_auth_headers,
):
    source = client.post("/lobbies", json={"name": "Source"}, headers=auth_headers).json()
    host = make_user()
    target = client.post("/lobbies", json={"name": "Target"}, headers=make_auth_headers(host)).json()
    response = client.post(
        f"/lobbies/{target['id']}/switch",
        json={"invitation_id": "not-a-real-invitation-id", "confirmed": True},
        headers=auth_headers,
    )
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == ErrorCode.LOBBY_INVITATION_INVALID
    assert any(m["user"]["id"] == user.id for m in client.get(f"/lobbies/{source['id']}", headers=auth_headers).json()["members"])


@pytest.fixture()
def invite_flow(client, db, auth_headers, user, make_user, make_auth_headers, monkeypatch):
    from app.models.friendship import Friendship
    from app.services import lobby_service

    monkeypatch.setattr(lobby_service, "_recent_invites", {})
    monkeypatch.setattr(lobby_service, "_invite_send_times", {})
    now = utc_now()
    monkeypatch.setattr(lobby_service, "utc_now", lambda: now)

    guest = make_user()
    db.add(Friendship(user_a_id=min(user.id, guest.id), user_b_id=max(user.id, guest.id)))
    db.commit()
    lobby = client.post("/lobbies", json={"name": "Invite target"}, headers=auth_headers).json()
    lobby_id = lobby["id"]
    guest_headers = make_auth_headers(guest)
    payloads = []

    def capture(user_id, event, fields):
        payloads.append(fields())
        return True

    monkeypatch.setattr(connection_manager, "notify_safely", capture)

    def send():
        return client.post(f"/lobbies/{lobby_id}/invite", json={"friend_id": guest.id}, headers=auth_headers)

    def accept(token, *, confirmed=False):
        return client.post(
            f"/lobbies/{lobby_id}/switch",
            json={"invitation_id": token, "confirmed": confirmed},
            headers=guest_headers,
        )

    def leave():
        return client.post(f"/lobbies/{lobby_id}/leave", headers=guest_headers)

    def advance(seconds):
        nonlocal now
        now += timedelta(seconds=seconds)

    return SimpleNamespace(
        send=send, accept=accept, leave=leave, advance=advance,
        payloads=payloads, guest=guest, guest_headers=guest_headers, lobby_id=lobby_id,
    )


def test_actual_sent_invitation_allows_switch(db, invite_flow):
    assert invite_flow.send().status_code == 200
    invite_token = invite_flow.payloads[0]["invitation_id"]
    response = invite_flow.accept(invite_token)
    assert response.status_code == 200
    assert any(m["user"]["id"] == invite_flow.guest.id for m in response.json()["members"])
    assert db.get(LobbyInvitation, invite_token).used_at is not None

    assert invite_flow.leave().status_code == 204
    assert invite_flow.send().status_code == 200
    assert invite_flow.payloads[1]["invitation_id"] != invite_token

    # The new invitation is unanswered, so it has its own cooldown.
    repeat = invite_flow.send()
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == ErrorCode.INVITE_ALREADY_SENT


def test_accepting_older_invitation_keeps_newer_cooldown(invite_flow):
    assert invite_flow.send().status_code == 200
    old_token = invite_flow.payloads[0]["invitation_id"]
    invite_flow.advance(30)
    assert invite_flow.send().status_code == 200
    new_token = invite_flow.payloads[1]["invitation_id"]

    assert invite_flow.accept(old_token).status_code == 200
    assert invite_flow.accept(old_token).status_code == 200  # Idempotent retry.
    assert invite_flow.leave().status_code == 204
    repeat = invite_flow.send()
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == ErrorCode.INVITE_ALREADY_SENT

    assert invite_flow.accept(new_token).status_code == 200
    assert invite_flow.leave().status_code == 204
    assert invite_flow.send().status_code == 200


def test_failed_acceptance_keeps_cooldown(client, db, invite_flow):
    assert invite_flow.send().status_code == 200
    token = invite_flow.payloads[0]["invitation_id"]
    assert client.post("/lobbies", json={"name": "Other lobby"}, headers=invite_flow.guest_headers).status_code == 201

    response = invite_flow.accept(token)
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == ErrorCode.LOBBY_SWITCH_CONFIRMATION_REQUIRED
    assert db.get(LobbyInvitation, token).used_at is None
    repeat = invite_flow.send()
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == ErrorCode.INVITE_ALREADY_SENT

    assert invite_flow.accept(token, confirmed=True).status_code == 200
    assert invite_flow.leave().status_code == 204
    assert invite_flow.send().status_code == 200


def test_acceptance_preserves_sender_rate_limit(invite_flow):
    from app.services.lobby_service import INVITE_RATE_LIMIT_MAX

    for _ in range(INVITE_RATE_LIMIT_MAX):
        assert invite_flow.send().status_code == 200
        assert invite_flow.accept(invite_flow.payloads[-1]["invitation_id"]).status_code == 200
        assert invite_flow.leave().status_code == 204

    repeat = invite_flow.send()
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == ErrorCode.INVITE_RATE_LIMIT_EXCEEDED


def test_accepting_invitation_while_already_in_lobby_clears_cooldown(client, invite_flow):
    assert invite_flow.send().status_code == 200
    token = invite_flow.payloads[0]["invitation_id"]
    join = client.post(f"/lobbies/{invite_flow.lobby_id}/join", headers=invite_flow.guest_headers)
    assert join.status_code == 200
    # An ordinary join does not consume the invitation or reset its cooldown.
    assert invite_flow.leave().status_code == 204
    repeat = invite_flow.send()
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == ErrorCode.INVITE_ALREADY_SENT

    assert client.post(f"/lobbies/{invite_flow.lobby_id}/join", headers=invite_flow.guest_headers).status_code == 200
    assert invite_flow.accept(token).status_code == 200
    assert invite_flow.leave().status_code == 204
    assert invite_flow.send().status_code == 200
