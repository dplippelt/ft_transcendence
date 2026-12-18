import pyotp
import pytest
from sqlalchemy.exc import SQLAlchemyError

from app.api.v1 import auth
from app.core.security import create_two_factor_challenge_token


def test_confirm_two_factor_without_setup(client, auth_headers):
    # Arrange
    # User exists, but two_factor_secret is None

    # Act
    response = client.post(
        "/auth/2fa/confirm",
        headers=auth_headers,
        json={"code": "123456"},
    )

    # Assert
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "TWO_FACTOR_SETUP_REQUIRED"


def test_confirm_two_factor_success(client, auth_headers, two_factor_secret_user):
    # Arrange
    _, secret = two_factor_secret_user
    valid_code = pyotp.TOTP(secret).now()

    # Act
    response = client.post(
        "/auth/2fa/confirm",
        headers=auth_headers,
        json={
            "code": valid_code,
        },
    )

    # Assert
    assert response.status_code == 200
    data = response.json()
    assert data["user"]["two_factor_enabled"] is True
    assert len(data["recovery_codes"]) > 0


def test_confirm_two_factor_with_wrong_code(client, auth_headers, two_factor_secret_user, monkeypatch):
    # Arrange

    monkeypatch.setattr(
        auth,
        "match_unused_encrypted_two_factor_timecode",
        lambda encrypted_secret, code, last_used: None,
    )

    # Act
    response = client.post(
        "/auth/2fa/confirm",
        headers=auth_headers,
        json={"code": "123456"},
    )

    # Assert
    assert response.status_code == 401
    assert (response.json()["detail"]["code"]== "INVALID_TWO_FACTOR_CODE")


def test_disable_two_factor_when_not_enabled(client, auth_headers):
    # Act
    response = client.request(
        "DELETE",
        "/auth/2fa",
        headers=auth_headers,
        json={"code": "123456"},
    )

    # Assert
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "TWO_FACTOR_NOT_ENABLED"


def test_setup_two_factor_success(client, db, user, auth_headers, user_credentials,):
    # Act
    response = client.post(
        "/auth/2fa/setup",
        headers=auth_headers,
        json={"current_password": user_credentials["password"],},
    )

    # Assert
    assert response.status_code == 200
    data = response.json()
    assert "provisioning_uri" in data
    assert data["provisioning_uri"].startswith("otpauth://totp/")
    db.refresh(user)
    assert user.two_factor_secret is not None
    assert user.two_factor_enabled is False


def test_setup_two_factor_when_already_enabled(client, db, user, auth_headers, two_factor_secret_user):
    # Arrange

    user.two_factor_enabled = True
    db.commit()

    # Act
    response = client.post(
        "/auth/2fa/setup",
        headers=auth_headers,
        json={
            "current_password": "TestPassword123!",
        },
    )

    # Assert
    assert response.status_code == 409
    assert (response.json()["detail"]["code"]  == "TWO_FACTOR_ALREADY_ENABLED")


@pytest.mark.parametrize("body", [{}, {"current_password": None}])
def test_setup_two_factor_requires_current_password(client, auth_headers, body):
    response = client.post(
        "/auth/2fa/setup",
        headers=auth_headers,
        json=body,
    )

    assert response.status_code == 422
    assert any(
        error["loc"] == ["body", "current_password"]
        for error in response.json()["detail"]
    )


def test_setup_two_factor_with_wrong_password(client, auth_headers):
    # Act
    response = client.post(
        "/auth/2fa/setup",
        headers=auth_headers,
        json={"current_password": "WrongPassword123!"},
    )

    # Assert
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_CURRENT_PASSWORD"


@pytest.mark.parametrize("body", [
    {"google_credential": "fake-google-credential"},
    {
        "current_password": "TestPassword123!",
        "google_credential": "fake-google-credential",
    },
])
def test_setup_two_factor_rejects_legacy_google_credential(client, auth_headers, user, db, body):
    response = client.post(
        "/auth/2fa/setup",
        headers=auth_headers,
        json=body,
    )

    assert response.status_code == 422
    assert any(
        error["loc"] == ["body", "google_credential"]
        and error["type"] == "extra_forbidden"
        for error in response.json()["detail"]
    )
    db.refresh(user)
    assert user.two_factor_secret is None



def test_two_factor_login_success(client, two_factor_enabled_user,):
    # Arrange
    user, secret = two_factor_enabled_user
    challenge_token = create_two_factor_challenge_token(
        user.id,
    )
    valid_code = pyotp.TOTP(secret).now()

    # Act
    response = client.post(
        "/auth/2fa/login",
        json={
            "challenge_token": challenge_token,
            "code": valid_code,
        },
    )

    # Assert
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


def test_two_factor_login_with_invalid_challenge(client):
    # Act
    response = client.post(
        "/auth/2fa/login",
        json={
            "challenge_token": "not-a-real-token",
            "code": "123456",
        },
    )

    # Assert
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "TWO_FACTOR_CHALLENGE_INVALID"


def test_two_factor_login_when_not_enabled(client, user):
    # Arrange
    challenge_token = create_two_factor_challenge_token(user.id)

    # Act
    response = client.post(
        "/auth/2fa/login",
        json={
            "challenge_token": challenge_token,
            "code": "123456",
        },
    )

    # Assert
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "TWO_FACTOR_NOT_ENABLED"


def test_password_login_with_two_factor_enabled_returns_challenge(client, two_factor_enabled_user, user_credentials,):

    # Act
    response = client.post(
        "/auth/login",
        json={
            "email": user_credentials["email"],
            "password": user_credentials["password"],
        },
    )

    # Assert
    assert response.status_code == 200
    data = response.json()
    assert data["requires_two_factor"] is True
    assert "challenge_token" in data
    assert "access_token" not in data


def test_two_factor_rate_limit(client, auth_headers, two_factor_secret_user, monkeypatch):
    # Arrange

    monkeypatch.setattr(
        auth,
        "match_unused_encrypted_two_factor_timecode",
        lambda encrypted_secret, code, last_used: None,
    )

    # Act
    for _ in range(auth.TWO_FACTOR_RATE_LIMIT_MAX):
        response = client.post(
            "/auth/2fa/confirm",
            headers=auth_headers,
            json={"code": "123456"},
        )

        assert response.status_code == 401

    response = client.post(
        "/auth/2fa/confirm",
        headers=auth_headers,
        json={"code": "123456"},
    )

    # Assert
    assert response.status_code == 429
    assert (response.json()["detail"]["code"] == "TWO_FACTOR_RATE_LIMIT_EXCEEDED")


def test_setup_two_factor_when_database_commit_fails(client, db, auth_headers, user_credentials, monkeypatch,):
    # Arrange
    def fail_commit():
        raise SQLAlchemyError()

    monkeypatch.setattr(db, "commit", fail_commit,)

    # Act
    response = client.post(
        "/auth/2fa/setup",
        headers=auth_headers,
        json={
            "current_password": user_credentials["password"],
        },
    )

    # Assert
    assert response.status_code == 400
    assert (
        response.json()["detail"]["code"]
        == "TWO_FACTOR_FAILED"
    )
