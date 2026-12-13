import pytest
from fastapi.testclient import TestClient

from app.api.v1 import friends


@pytest.fixture()
def friends_client(app):
    app.include_router(friends.router, prefix="/friends")

    with TestClient(app) as client:
        yield client


def test_send_request_by_user_id(friends_client, make_user, make_auth_headers):
    alice = make_user()
    bob = make_user()

    response = friends_client.post("/friends/requests", json={"user_id": bob.id}, headers=make_auth_headers(alice))

    assert response.status_code == 200
    assert response.json()["recipient"]["id"] == bob.id
    assert response.json()["status"] == "pending"


def test_send_request_by_username(friends_client, make_user, make_auth_headers):
    alice = make_user()
    bob = make_user()

    response = friends_client.post("/friends/requests", json={"username": bob.username}, headers=make_auth_headers(alice))

    assert response.status_code == 200
    assert response.json()["recipient"]["id"] == bob.id


@pytest.mark.parametrize("make_body", [
    lambda bob: {},
    lambda bob: {"username": bob.username, "user_id": bob.id},
])
def test_send_request_requires_exactly_one_identifier(friends_client, make_user, make_auth_headers, make_body):
    alice = make_user()
    bob = make_user()

    response = friends_client.post("/friends/requests", json=make_body(bob), headers=make_auth_headers(alice))

    assert response.status_code == 422


def test_send_request_to_unknown_user_id_returns_not_found(friends_client, make_user, make_auth_headers):
    alice = make_user()

    response = friends_client.post("/friends/requests", json={"user_id": 999999}, headers=make_auth_headers(alice))

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "USER_NOT_FOUND"


def test_send_request_to_inactive_user_id_returns_not_found(friends_client, make_user, make_auth_headers):
    alice = make_user()
    inactive = make_user(is_active=False)

    response = friends_client.post("/friends/requests", json={"user_id": inactive.id}, headers=make_auth_headers(alice))

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "USER_NOT_FOUND"
