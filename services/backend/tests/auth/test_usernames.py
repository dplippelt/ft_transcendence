import pytest
from fastapi.testclient import TestClient

from app.api.v1 import users


@pytest.fixture()
def users_client(app):
    app.include_router(users.router, prefix="/users")

    with TestClient(app) as client:
        yield client


@pytest.mark.parametrize("username", ["testuser", "TESTUSER", "TestUser"])
def test_lookup_by_username_ignores_case(users_client, user, auth_headers, username):
    response = users_client.get(f"/users/by-username/{username}", headers=auth_headers)

    assert response.status_code == 200
    assert response.json()["id"] == user.id
    assert response.json()["username"] == "testuser"


def test_lookup_by_unknown_username_returns_not_found(users_client, auth_headers):
    response = users_client.get("/users/by-username/nobody", headers=auth_headers)

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "USER_NOT_FOUND"


def test_register_rejects_username_differing_only_in_case(client, user):
    response = client.post(
        "/auth/register",
        json={"email": "other@example.com", "password": "password123", "username": "TestUser"},
    )

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "USERNAME_ALREADY_EXISTS"


def test_rename_rejects_username_differing_only_in_case(users_client, make_user, auth_headers):
    make_user(username="Bob")

    response = users_client.patch("/users/me", json={"username": "bob"}, headers=auth_headers)

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "USERNAME_ALREADY_EXISTS"
