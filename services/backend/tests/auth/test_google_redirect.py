from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
import requests
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.v1 import auth
from app.core.security import decode_token
from app.models.auth_account import AuthAccount
from app.models.google_oauth_flow import GoogleOAuthFlow
from app.models.user import User
from app.services.user_service import delete_account

PREFIX = "/auth/google/redirect"
ORIGIN = "https://localhost:8443"


@pytest.fixture
def client(app):
    # Match the public HTTPS origin and /api prefix used by the reverse proxy.
    # TestClient dispatches in-process; no running proxy or certificate needed.
    with TestClient(app, base_url=f"{ORIGIN}/api", root_path="/api") as test_client:
        yield test_client


@pytest.fixture
def google(monkeypatch):
    monkeypatch.setattr(auth.settings, "frontend_origin", ORIGIN)
    monkeypatch.setattr(auth.settings, "google_client_id", "test-client")
    monkeypatch.setattr(auth.settings, "google_client_secret", "test-secret")
    monkeypatch.setattr(
        auth.settings, "google_redirect_uri",
        f"{ORIGIN}/api/auth/google/redirect/callback",
    )
    credentials = {
        "sub": "google-user-123",
        "email": "google@example.com",
        "email_verified": True,
        "name": "Google Test",
        "nonce": None,
    }
    exchanges = []

    def exchange(code, verifier):
        exchanges.append((code, verifier))
        return "mock-google-id-token"

    monkeypatch.setattr(auth.google_oauth, "exchange_code", exchange)
    monkeypatch.setattr(auth.id_token, "verify_oauth2_token", lambda *a, **kw: credentials)
    return credentials, exchanges


def start(client, purpose="login", headers=None):
    response = client.post(
        PREFIX + "/start",
        json={"purpose": purpose},
        headers={"Origin": ORIGIN, **(headers or {})},
    )
    assert response.status_code == 200, response.text
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=lax" in response.headers["set-cookie"]
    assert "Secure" in response.headers["set-cookie"]
    assert "Path=/api/auth/google/redirect" in response.headers["set-cookie"]
    url = urlsplit(response.json()["authorization_url"])
    assert url.netloc == "accounts.google.com"
    params = {key: values[0] for key, values in parse_qs(url.query).items()}
    assert params["scope"] == "openid email profile"
    assert params["response_type"] == "code"
    assert params["code_challenge_method"] == "S256"
    assert "client_secret" not in params
    return params


def callback(client, state, code="server-code", **params):
    return client.get(
        PREFIX + "/callback",
        params={"state": state, "code": code, **params},
        follow_redirects=False,
    )


def finish(client, headers=None):
    return client.post(PREFIX + "/finish", headers={"Origin": ORIGIN, **(headers or {})})


def test_new_google_login_and_one_time_redeem(client, google, db):
    credentials, exchanges = google
    params = start(client)
    credentials["nonce"] = params["nonce"]
    assert finish(client).status_code == 401  # No authorization yet.
    response = callback(client, params["state"])
    assert response.status_code == 303
    assert response.headers["location"] == ORIGIN + "/auth/google/callback"
    assert "server-code" not in response.headers["location"]
    assert callback(client, params["state"]).headers["location"].endswith("?error=1")

    response = finish(client)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["purpose"] == "login"
    account = db.query(AuthAccount).filter_by(provider="google").one()
    assert account.provider_account_id == credentials["sub"]
    assert decode_token(result["login"]["access_token"])["sub"] == str(account.user_id)
    assert len(exchanges) == 1
    assert finish(client).status_code == 401
    assert len(exchanges) == 1


def test_bad_state_and_missing_cookie_are_rejected(client, google):
    params = start(client)
    assert callback(client, "wrong-state").headers["location"].endswith("?error=1")
    assert finish(client).status_code == 401
    client.cookies.clear()
    assert callback(client, params["state"]).headers["location"].endswith("?error=1")
    assert not google[1]


def test_expired_flow(client, google, db):
    params = start(client)
    db.query(GoogleOAuthFlow).update({"expires_at": datetime.now(UTC) - timedelta(seconds=1)})
    db.commit()
    assert callback(client, params["state"]).headers["location"].endswith("?error=1")
    assert finish(client).status_code == 401


def test_cancellation_consumes_flow(client, google):
    params = start(client)
    response = callback(client, params["state"], error="access_denied")
    assert response.headers["location"].endswith("?cancelled=1")
    assert finish(client).status_code == 401
    assert not google[1]


@pytest.mark.parametrize("nonce", ["wrong-nonce", None])
def test_bad_or_missing_nonce_rejected(client, google, db, nonce):
    params = start(client)
    if nonce is None:
        google[0].pop("nonce", None)
    else:
        google[0]["nonce"] = nonce
    callback(client, params["state"])
    assert finish(client).status_code == 401
    assert db.query(AuthAccount).filter_by(provider="google").count() == 0


def test_link_requires_same_authenticated_user(client, google, user, make_user, auth_headers, make_auth_headers, db):
    other = make_user()
    params = start(client, "link", auth_headers)
    google[0]["nonce"] = params["nonce"]
    callback(client, params["state"])
    assert finish(client).status_code == 401
    assert finish(client, make_auth_headers(other)).status_code == 401
    assert not google[1]
    result = finish(client, auth_headers)
    assert result.status_code == 200, result.text
    assert result.json()["purpose"] == "link"
    assert db.query(AuthAccount).filter_by(provider="google").one().user_id == user.id


def link_test_account(db, user, credentials):
    db.add(AuthAccount(
        user=user, provider="google", provider_account_id=credentials["sub"],
        email=credentials["email"], email_verified=True, password_hash=None,
    ))
    db.commit()


def test_legacy_google_credential_endpoints_removed(client, auth_headers):
    body = {"credential": "legacy-google-id-token"}

    assert client.post("/auth/google", json=body).status_code == 404
    assert client.post(
        "/auth/google/link", json=body, headers=auth_headers,
    ).status_code == 405


def test_google_unlink_still_supported(client, google, db, user, auth_headers):
    link_test_account(db, user, google[0])

    response = client.delete("/auth/google/link", headers=auth_headers)

    assert response.status_code == 200
    assert response.json()["linked_providers"] == ["password"]
    assert db.query(AuthAccount).filter_by(provider="google").count() == 0


def test_google_login_keeps_two_factor_challenge(client, google, db, two_factor_enabled_user):
    user, _ = two_factor_enabled_user
    link_test_account(db, user, google[0])
    params = start(client)
    google[0]["nonce"] = params["nonce"]
    callback(client, params["state"])
    result = finish(client).json()["login"]
    assert result["requires_two_factor"] is True
    assert "access_token" not in result
    assert decode_token(result["challenge_token"])["purpose"] == "two_factor"


def test_google_reauthentication_requires_linked_identity(client, google, db, user, auth_headers):
    link_test_account(db, user, google[0])
    params = start(client, "setup", auth_headers)
    google[0]["nonce"] = params["nonce"]
    google[0]["sub"] = "different-google-account"
    callback(client, params["state"])
    assert finish(client, auth_headers).status_code == 401
    assert user.two_factor_secret is None

    google[0]["sub"] = "google-user-123"
    params = start(client, "setup", auth_headers)
    google[0]["nonce"] = params["nonce"]
    callback(client, params["state"])
    result = finish(client, auth_headers)
    assert result.status_code == 200, result.text
    assert result.json()["setup"]["provisioning_uri"].startswith("otpauth://")
    db.refresh(user)
    assert not user.two_factor_enabled  # TOTP confirmation is still required.


def test_cross_origin_and_unauthenticated_link_are_rejected(client, google):
    assert client.post(PREFIX + "/start", json={"purpose": "login"}).status_code == 403
    assert client.post(PREFIX + "/finish", headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.post(PREFIX + "/start", json={"purpose": "link"}, headers={"Origin": ORIGIN}).status_code == 401


def test_pkce_challenge_matches_server_verifier(client, google, db):
    import base64
    import hashlib

    params = start(client)
    flow = db.query(GoogleOAuthFlow).one()
    expected = base64.urlsafe_b64encode(
        hashlib.sha256(flow.code_verifier.encode("ascii")).digest()
    ).decode("ascii").rstrip("=")
    assert params["code_challenge"] == expected
    assert flow.state_hash != params["state"]
    assert flow.browser_hash != client.cookies.get(auth.google_oauth.FLOW_COOKIE)


def test_token_exchange_keeps_secret_and_verifier_server_side(monkeypatch):
    from app.services import google_oauth_service

    monkeypatch.setattr(auth.settings, "google_client_id", "client-id")
    monkeypatch.setattr(auth.settings, "google_client_secret", "client-secret")
    monkeypatch.setattr(auth.settings, "google_redirect_uri", "http://localhost:8000/auth/google/redirect/callback")
    captured = {}

    class Response:
        status_code = 200

        def json(self):
            return {"id_token": "id-token", "access_token": "not-used"}

    def post(url, **kwargs):
        captured.update(url=url, **kwargs)
        return Response()

    monkeypatch.setattr(google_oauth_service.requests, "post", post)
    assert google_oauth_service.exchange_code("code", "verifier") == "id-token"
    assert captured["url"] == "https://oauth2.googleapis.com/token"
    assert captured["data"]["client_secret"] == "client-secret"
    assert captured["data"]["code_verifier"] == "verifier"
    assert captured["data"]["grant_type"] == "authorization_code"
    assert captured["allow_redirects"] is False
    assert captured["timeout"] == 10


@pytest.mark.parametrize("google_first", [False, True])
def test_google_and_password_rate_limits_are_independent(client, google, monkeypatch, google_first):
    monkeypatch.setattr(
        auth, "_login_rate_limiter", auth.FixedWindowLimiter(auth.LOGIN_RATE_LIMIT_WINDOW, 1),
    )
    monkeypatch.setattr(
        auth, "_google_auth_rate_limiter", auth.FixedWindowLimiter(auth.GOOGLE_AUTH_RATE_LIMIT_WINDOW, 1),
    )

    def password_login():
        return client.post("/auth/login", json={"email": "wrong@example.com", "password": "invalid"})

    def google_start():
        return client.post(PREFIX + "/start", headers={"Origin": ORIGIN}, json={"purpose": "login"})

    if google_first:
        assert google_start().status_code == 200
        limited = google_start()
        assert limited.status_code == 429
        assert limited.json()["detail"]["code"] == "GOOGLE_AUTH_RATE_LIMIT_EXCEEDED"
        assert password_login().status_code == 401
    else:
        assert password_login().status_code == 401
        assert password_login().status_code == 429
        assert google_start().status_code == 200


@pytest.mark.parametrize(("status_code", "provider_error", "expected_status", "expected_code"), [
    (400, "invalid_grant", 401, "INVALID_GOOGLE_CREDENTIALS"),
    (401, "invalid_client", 503, "GOOGLE_NOT_CONFIGURED"),
    (400, "redirect_uri_mismatch", 503, "GOOGLE_NOT_CONFIGURED"),
    (429, "temporarily_unavailable", 503, "GOOGLE_AUTH_UNAVAILABLE"),
    (500, "server_error", 503, "GOOGLE_AUTH_UNAVAILABLE"),
    (400, "secret-that-must-not-be-logged", 503, "GOOGLE_AUTH_UNAVAILABLE"),
])
def test_token_exchange_classifies_and_sanitizes_errors(
    monkeypatch, caplog, status_code, provider_error, expected_status, expected_code,
):
    from app.services import google_oauth_service

    monkeypatch.setattr(auth.settings, "google_client_id", "client-id")
    monkeypatch.setattr(auth.settings, "google_client_secret", "sensitive-client-secret")

    class Response:
        def __init__(self):
            self.status_code = status_code

        def json(self):
            return {"error": provider_error, "error_description": "sensitive-description"}

    monkeypatch.setattr(google_oauth_service.requests, "post", lambda *a, **kw: Response())
    with pytest.raises(HTTPException) as exc:
        google_oauth_service.exchange_code("sensitive-code", "sensitive-verifier")
    assert exc.value.status_code == expected_status
    assert exc.value.detail["code"] == expected_code
    assert f"status={status_code}" in caplog.text
    for secret in ("sensitive-client-secret", "sensitive-code", "sensitive-verifier",
                   "sensitive-description", "secret-that-must-not-be-logged"):
        assert secret not in caplog.text


def test_token_exchange_timeout_is_service_unavailable(monkeypatch, caplog):
    from app.services import google_oauth_service

    monkeypatch.setattr(auth.settings, "google_client_id", "client-id")
    monkeypatch.setattr(auth.settings, "google_client_secret", "sensitive-client-secret")

    def post(*args, **kwargs):
        raise requests.Timeout("sensitive-exception-detail")

    monkeypatch.setattr(google_oauth_service.requests, "post", post)
    with pytest.raises(HTTPException) as exc:
        google_oauth_service.exchange_code("code", "verifier")
    assert exc.value.status_code == 503
    assert exc.value.detail["code"] == "GOOGLE_AUTH_UNAVAILABLE"
    assert "Timeout" in caplog.text
    assert "sensitive-exception-detail" not in caplog.text


def test_https_cookie_path(client, google):
    params = start(client)
    google[0]["nonce"] = params["nonce"]

    # The Secure cookie must not be sent over HTTP. The HTTPS flow should
    # still work afterwards, with the cookie scoped to the public /api path.
    insecure = client.get(
        f"http://localhost:8443/api{PREFIX}/callback",
        params={"state": params["state"], "code": "server-code"},
        follow_redirects=False,
    )
    assert insecure.headers["location"].endswith("?error=1")
    assert not google[1]
    assert callback(client, params["state"]).headers["location"] == ORIGIN + "/auth/google/callback"
    assert finish(client).status_code == 200


def test_deleted_google_account_can_register_again(client, google, db):
    credentials, _ = google
    params = start(client)
    credentials["nonce"] = params["nonce"]
    assert callback(client, params["state"]).status_code == 303
    assert finish(client).status_code == 200
    old_user_id = db.query(AuthAccount).filter_by(provider="google").one().user_id

    delete_account(db, db.get(User, old_user_id))

    params = start(client)
    credentials["nonce"] = params["nonce"]
    assert callback(client, params["state"]).status_code == 303
    response = finish(client)
    assert response.status_code == 200, response.text
    account = db.query(AuthAccount).filter_by(provider="google").one()
    assert account.provider_account_id == credentials["sub"]
    assert account.user_id != old_user_id
    assert decode_token(response.json()["login"]["access_token"])["sub"] == str(account.user_id)


def test_deleted_account_cannot_finish_pending_google_link(client, google, db, user, auth_headers):
    params = start(client, "link", auth_headers)
    google[0]["nonce"] = params["nonce"]
    assert callback(client, params["state"]).status_code == 303

    delete_account(db, user)

    response = finish(client, auth_headers)
    assert response.status_code == 401
    assert not google[1]
