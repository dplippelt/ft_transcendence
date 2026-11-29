from unittest.mock import AsyncMock

from app.api.v1 import friends
from app.core.websocket_manager import connection_manager


def test_friend_actions_notify_both_users_and_all_their_tabs(
    app, client, make_user, make_auth_headers, monkeypatch,
):
    alice = make_user()
    bob = make_user()
    outsider = make_user()

    app.include_router(friends.router, prefix="/friends")

    alice_tab = AsyncMock()
    alice_other_tab = AsyncMock()
    bob_tab = AsyncMock()
    outsider_tab = AsyncMock()

    monkeypatch.setattr(connection_manager, "active_connections", {
        alice.id: [alice_tab, alice_other_tab],
        bob.id: [bob_tab],
        outsider.id: [outsider_tab],
    })

    alice_headers = make_auth_headers(alice)
    bob_headers = make_auth_headers(bob)

    def assert_notification(message_type):
        for socket in [alice_tab, alice_other_tab, bob_tab]:
            socket.send_json.assert_awaited_once_with({"type": message_type})
            socket.send_json.reset_mock()
        outsider_tab.send_json.assert_not_awaited()

    # Send and reject a request.
    response = client.post("/friends/requests", json={"username": bob.username}, headers=alice_headers)
    assert response.status_code == 200
    request_id = response.json()["id"]
    assert_notification("friend_requests_changed")

    response = client.post(f"/friends/requests/{request_id}/reject", headers=bob_headers)
    assert response.status_code == 200
    assert response.json()["status"] == "rejected"
    assert_notification("friend_requests_changed")

    # Reopen and cancel it.
    response = client.post("/friends/requests", json={"username": bob.username}, headers=alice_headers)
    assert response.status_code == 200
    assert_notification("friend_requests_changed")

    response = client.delete(f"/friends/requests/{response.json()['id']}", headers=alice_headers)
    assert response.status_code == 204
    assert_notification("friend_requests_changed")

    # Send and accept a new request, then remove the friendship.
    response = client.post("/friends/requests", json={"username": bob.username}, headers=alice_headers)
    assert response.status_code == 200
    assert_notification("friend_requests_changed")

    response = client.post(f"/friends/requests/{response.json()['id']}/accept", headers=bob_headers)
    assert response.status_code == 200
    assert response.json()["status"] == "accepted"
    assert_notification("friendship_changed")

    response = client.delete(f"/friends/{bob.id}", headers=alice_headers)
    assert response.status_code == 204
    assert_notification("friendship_changed")
