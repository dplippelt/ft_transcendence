from base64 import b64decode

import pytest
from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient

from app.api.v1 import users
from app.core.websocket_manager import connection_manager
from app.models.friendship import Friendship
from app.services import avatar_service, lobby_notification_service, lobby_service

PNG = b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XG0sAAAAASUVORK5CYII="
)


@pytest.fixture()
def avatar_client(app, monkeypatch, tmp_path):
    monkeypatch.setattr(users, "AVATAR_DIR", tmp_path)
    monkeypatch.setattr(avatar_service, "AVATAR_DIR", tmp_path)
    app.include_router(users.router, prefix="/users")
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
    assert messages == []  # The guest isn't a lobby member yet.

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

    assert len(messages) == 1
    assert messages[0]["type"] == "lobby_updated"
    assert messages[0]["lobby"]["id"] == lobby_id
    member = next(member for member in messages[0]["lobby"]["members"] if member["user"]["id"] == guest.id)
    assert member["user"]["avatar_url"] == new_url

    refreshed = avatar_client.get(f"/lobbies/{lobby_id}", headers=auth_headers)
    assert refreshed.status_code == 200
    refreshed_member = next(
        member for member in refreshed.json()["members"] if member["user"]["id"] == guest.id
    )
    assert refreshed_member["user"]["avatar_url"] == new_url


def test_rejected_avatar_upload_does_not_notify_lobby(
    avatar_client, user, auth_headers, monkeypatch,
):
    create = avatar_client.post("/lobbies", json={"name": "Avatar lobby"}, headers=auth_headers)
    assert create.status_code == 201
    messages = []
    monkeypatch.setattr(connection_manager, "notify_all", messages.append)

    upload = avatar_client.put(
        f"/users/{user.id}/avatar",
        files={"avatar": ("avatar.txt", b"not an image", "text/plain")},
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
