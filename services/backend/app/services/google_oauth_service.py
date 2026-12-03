import base64
import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import requests
from sqlalchemy import delete, or_, update
from sqlalchemy.orm import Session

from app.core.exceptions import ErrorCode, service_unavailable, unauthorized
from app.core.settings import get_settings
from app.models.google_oauth_flow import GoogleOAuthFlow

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
FLOW_COOKIE = "google_oauth_flow"
FLOW_TTL_SECONDS = 600

logger = logging.getLogger(__name__)
# Log only fixed, recognized error codes, never an arbitrary provider response.
_CONFIG_ERRORS = {"invalid_client", "redirect_uri_mismatch", "unauthorized_client", "invalid_request"}
_LOGGABLE_ERRORS = _CONFIG_ERRORS | {"invalid_grant", "temporarily_unavailable", "server_error"}


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def require_google_configuration():
    settings = get_settings()
    if not settings.google_client_id or not settings.google_client_secret:
        raise service_unavailable(
            "Google login is not configured", code=ErrorCode.GOOGLE_NOT_CONFIGURED,
        )
    return settings


# browser: Connects the OAuth transaction to the browser that originally started it
# state: Connects Google's authorization response to the original authorization request and helps prevent login CSRF
# nonce: Connects the returned Google ID token to this specific authentication transaction
# verifier: A secret used by PKCE to protect the authorization code exchange
# https://www.rfc-editor.org/rfc/rfc7636.html
def start_flow(db: Session, purpose: str, user_id: int | None):
    settings = require_google_configuration()
    browser = secrets.token_urlsafe(32)
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode("ascii")).digest()
    ).decode("ascii").rstrip("=")
    now = datetime.now(UTC)
    db.execute(delete(GoogleOAuthFlow).where(GoogleOAuthFlow.expires_at <= now))
    db.add(GoogleOAuthFlow(
        browser_hash=_hash(browser),
        state_hash=_hash(state),
        purpose=purpose,
        user_id=user_id,
        nonce=nonce,
        code_verifier=verifier,
        expires_at=now + timedelta(seconds=FLOW_TTL_SECONDS),
    ))
    db.commit()

    # https://developers.google.com/identity/openid-connect/reference

    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    return browser, f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def receive_callback(db: Session, browser: str | None, state: str | None, code: str | None,) -> bool:
    if not browser or not state or len(browser) > 128 or len(state) > 128:
        return False

    filters = (
        GoogleOAuthFlow.browser_hash == _hash(browser),
        GoogleOAuthFlow.state_hash == _hash(state),
        GoogleOAuthFlow.expires_at > datetime.now(UTC),
        GoogleOAuthFlow.authorization_code.is_(None),
    )
    # A successful callback is accepted only once; cancellation consumes the flow.
    if not code or len(code) > 4096:
        statement = delete(GoogleOAuthFlow).where(*filters)
    else:
        statement = update(GoogleOAuthFlow).where(*filters).values(authorization_code=code)
    accepted = db.execute(
        statement.returning(GoogleOAuthFlow.browser_hash)
        .execution_options(synchronize_session=False)
    ).scalar_one_or_none() is not None
    db.commit()
    return accepted


def consume_flow(db: Session, browser: str | None, user_id: int | None):
    if not browser or len(browser) > 128:
        return None

    # Atomic redemption. Protected operations must still have the original
    # authenticated user when the browser returns from Google.
    statement = (
        delete(GoogleOAuthFlow)
        .where(
            GoogleOAuthFlow.browser_hash == _hash(browser),
            GoogleOAuthFlow.expires_at > datetime.now(UTC),
            GoogleOAuthFlow.authorization_code.is_not(None),
            or_(
                GoogleOAuthFlow.user_id.is_(None),
                GoogleOAuthFlow.user_id == user_id,
            ),
        )
        .returning(
            GoogleOAuthFlow.purpose,
            GoogleOAuthFlow.authorization_code,
            GoogleOAuthFlow.code_verifier,
            GoogleOAuthFlow.nonce,
        )
        .execution_options(synchronize_session=False)
    )
    result = db.execute(statement).one_or_none()
    db.commit()
    return result


def _exchange_unavailable():
    return service_unavailable(
        "Google authentication is temporarily unavailable", code=ErrorCode.GOOGLE_AUTH_UNAVAILABLE,
    )


# After validating and consuming the temporary transaction, FastAPI communicates directly with Google.
# Google then returns a response with access_token, expires_in, token_type and id_token.
def exchange_code(code: str, verifier: str) -> str:
    settings = require_google_configuration()
    try:
        response = requests.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": settings.google_redirect_uri,
                "grant_type": "authorization_code",
                "code_verifier": verifier,
            },
            timeout=10,
            allow_redirects=False,
        )
    except requests.RequestException as exc:
        # Exception messages can contain request data; log only the exception type.
        logger.warning("Google OAuth token exchange connection failed: %s", type(exc).__name__)
        raise _exchange_unavailable() from None

    try:
        payload = response.json()
    except ValueError:
        payload = None

    error = payload.get("error") if isinstance(payload, dict) else None
    safe_error = error if isinstance(error, str) and error in _LOGGABLE_ERRORS else "unknown"

    if response.status_code != 200:
        logger.warning(
            "Google OAuth token exchange failed: status=%s error=%s",
            response.status_code, safe_error,
        )
        if 400 <= response.status_code < 500 and safe_error == "invalid_grant":
            raise unauthorized(
                "Google authentication failed", code=ErrorCode.INVALID_GOOGLE_CREDENTIALS,
            )
        if 400 <= response.status_code < 500 and safe_error in _CONFIG_ERRORS:
            raise service_unavailable(
                "Google login is not configured correctly", code=ErrorCode.GOOGLE_NOT_CONFIGURED,
            )
        raise _exchange_unavailable()

    credential = payload.get("id_token") if isinstance(payload, dict) else None
    if not isinstance(credential, str) or not credential:
        logger.warning("Google OAuth token exchange returned no valid ID token: status=200")
        raise _exchange_unavailable()
    return credential
