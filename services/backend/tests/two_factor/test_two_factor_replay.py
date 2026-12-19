from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from types import SimpleNamespace

import pyotp
import pytest
from sqlalchemy.exc import SQLAlchemyError

from app.core.security import create_two_factor_challenge_token
from app.db.database import SessionLocal, get_db
from app.services import two_factor_service

TEST_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"


@pytest.fixture
def totp_clock(monkeypatch):
    # Freeze only the TOTP clock, not the clock that validates JWT expiry.
    clock = SimpleNamespace(timecode=60_000_000)
    monkeypatch.setattr(
        two_factor_service, "time",
        SimpleNamespace(time=lambda: clock.timecode * 30),
    )
    return clock


@pytest.fixture
def totp_account(db, two_factor_enabled_user):
    user, _ = two_factor_enabled_user
    user.two_factor_secret = two_factor_service.encrypt_two_factor_secret(TEST_TOTP_SECRET)
    db.commit()
    db.refresh(user)
    return user, pyotp.TOTP(TEST_TOTP_SECRET)


def login_payload(user, totp, timecode):
    return {
        "challenge_token": create_two_factor_challenge_token(user.id),
        "code": totp.generate_otp(timecode),
    }


def test_totp_login_rejects_replay_and_accepts_new_time_step(
    client, db, totp_account, totp_clock,
):
    user, totp = totp_account
    initial_timecode = totp_clock.timecode
    payload = login_payload(user, totp, initial_timecode)

    response = client.post("/auth/2fa/login", json=payload)
    assert response.status_code == 200
    assert "access_token" in response.json()
    db.refresh(user)
    assert user.two_factor_last_used_timecode == initial_timecode

    replay = client.post("/auth/2fa/login", json=payload)
    assert replay.status_code == 401
    assert replay.json()["detail"]["code"] == "INVALID_TWO_FACTOR_CODE"

    totp_clock.timecode += 1
    # The old time step is still inside the allowed clock-skew window.
    assert client.post("/auth/2fa/login", json=payload).status_code == 401

    fresh = client.post(
        "/auth/2fa/login",
        json=login_payload(user, totp, totp_clock.timecode),
    )
    assert fresh.status_code == 200
    db.refresh(user)
    assert user.two_factor_last_used_timecode == totp_clock.timecode


@pytest.mark.parametrize("method, path", [
    ("POST", "/auth/2fa/recovery-codes"),
    ("DELETE", "/auth/2fa"),
])
def test_management_rejects_time_step_used_for_login(
    client, auth_headers, totp_account, totp_clock, method, path,
):
    user, totp = totp_account
    payload = login_payload(user, totp, totp_clock.timecode)

    assert client.post("/auth/2fa/login", json=payload).status_code == 200
    replay = client.request(
        method, path, headers=auth_headers, json={"code": payload["code"]},
    )
    assert replay.status_code == 401
    assert replay.json()["detail"]["code"] == "INVALID_TWO_FACTOR_CODE"


def test_login_rejects_time_step_used_to_regenerate_recovery_codes(
    client, auth_headers, totp_account, totp_clock,
):
    user, totp = totp_account
    payload = login_payload(user, totp, totp_clock.timecode)

    response = client.post(
        "/auth/2fa/recovery-codes",
        headers=auth_headers, json={"code": payload["code"]},
    )
    assert response.status_code == 200
    replay = client.post("/auth/2fa/login", json=payload)
    assert replay.status_code == 401
    assert replay.json()["detail"]["code"] == "INVALID_TWO_FACTOR_CODE"


def test_login_rejects_time_step_used_to_confirm_setup(
    client, auth_headers, two_factor_secret_user, totp_clock,
):
    user, secret = two_factor_secret_user
    payload = login_payload(user, pyotp.TOTP(secret), totp_clock.timecode)

    response = client.post(
        "/auth/2fa/confirm",
        headers=auth_headers, json={"code": payload["code"]},
    )
    assert response.status_code == 200
    replay = client.post("/auth/2fa/login", json=payload)
    assert replay.status_code == 401
    assert replay.json()["detail"]["code"] == "INVALID_TWO_FACTOR_CODE"


def test_failed_commit_does_not_issue_token_or_consume_time_step(
    client, db, totp_account, totp_clock, monkeypatch,
):
    user, totp = totp_account
    payload = login_payload(user, totp, totp_clock.timecode)

    def fail_commit():
        raise SQLAlchemyError("simulated commit failure")

    with monkeypatch.context() as patch:
        patch.setattr(db, "commit", fail_commit)
        response = client.post("/auth/2fa/login", json=payload)

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "TWO_FACTOR_FAILED"
    assert "access_token" not in response.json()
    db.refresh(user)
    assert user.two_factor_last_used_timecode is None
    assert client.post("/auth/2fa/login", json=payload).status_code == 200


def test_concurrent_totp_logins_consume_time_step_only_once(
    app, client, db, totp_account, totp_clock,
):
    user, totp = totp_account
    payload = login_payload(user, totp, totp_clock.timecode)
    barrier = Barrier(2)

    # The normal TestClient fixture shares a database session. Concurrent
    # requests must instead use independent transactions, like production.
    def independent_db():
        with SessionLocal() as session:
            yield session

    app.dependency_overrides[get_db] = independent_db

    def attempt_login():
        barrier.wait(timeout=5)
        return client.post("/auth/2fa/login", json=payload)

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [executor.submit(attempt_login) for _ in range(2)]
        responses = [future.result(timeout=10) for future in futures]

    assert sorted(response.status_code for response in responses) == [200, 401]
    rejected = next(response for response in responses if response.status_code == 401)
    assert rejected.json()["detail"]["code"] == "INVALID_TWO_FACTOR_CODE"
    db.refresh(user)
    assert user.two_factor_last_used_timecode == totp_clock.timecode


def test_identical_codes_in_adjacent_time_steps_consume_newest_match(
    totp_clock, monkeypatch,
):
    monkeypatch.setattr(pyotp.TOTP, "generate_otp", lambda self, timecode: "123456")
    encrypted = two_factor_service.encrypt_two_factor_secret(TEST_TOTP_SECRET)
    matched = two_factor_service.match_unused_encrypted_two_factor_timecode(
        encrypted, "123456", None,
    )
    assert matched == totp_clock.timecode + 1
    assert two_factor_service.match_unused_encrypted_two_factor_timecode(
        encrypted, "123456", matched,
    ) is None
