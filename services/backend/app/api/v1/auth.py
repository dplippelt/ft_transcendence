import secrets
from dataclasses import dataclass
from datetime import timedelta
from typing import Annotated, Literal
from urllib.parse import urlsplit

import cachecontrol
import requests
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from google.auth import exceptions as google_auth_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import (
    CompletedUser,
    CurrentUser,
    DbSession,
    get_user_from_token,
)
from app.core.exceptions import (
    ErrorCode,
    bad_request,
    conflict,
    forbidden,
    service_unavailable,
    too_many_requests,
    unauthorized,
)
from app.core.rate_limit import FixedWindowLimiter
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    create_two_factor_challenge_token,
    decode_two_factor_challenge,
    get_password_hash,
    verify_password,
)
from app.core.settings import get_settings
from app.models.auth_account import AuthAccount
from app.models.two_factor_recovery_code import (
    TwoFactorRecoveryCode,
)
from app.models.user import User
from app.schemas.user import (
    PasswordUpdate,
    Token,
    TwoFactorChallenge,
    TwoFactorCode,
    TwoFactorConfirmResponse,
    TwoFactorLogin,
    TwoFactorRecoveryCodesResponse,
    TwoFactorRecoveryLogin,
    TwoFactorSetup,
    TwoFactorSetupResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.schemas.websocket import WebSocketTicketResponse
from app.services import google_oauth_service as google_oauth
from app.services.two_factor_service import (
    decrypt_two_factor_secret,
    encrypt_two_factor_secret,
    generate_provisioning_uri,
    generate_recovery_codes,
    generate_two_factor_secret,
    hash_recovery_code,
    match_unused_encrypted_two_factor_timecode,
)
from app.services.user_service import ensure_username_is_available
from app.services.websocket_ticket_service import (
    WS_TICKET_TTL_SECONDS,
    create_websocket_ticket,
)

router = APIRouter()
settings = get_settings()
OAuth2Form = Annotated[OAuth2PasswordRequestForm, Depends()]

GOOGLE_PROVIDER = "google"
PASSWORD_PROVIDER = "password"

google_session = cachecontrol.CacheControl(requests.Session())
google_request = google_requests.Request(session=google_session)

# Keyed by client IP rather than the attempted email/username, so a single
# source can't just cycle through target accounts to dodge the limit --
# /login and /token share one limiter since they're both just different
# entry points to the same password check. This is a first layer against
# casual brute-forcing, not full account-level protection: a distributed
# attempt against one account from many IPs isn't caught here and would
# need a per-account (email/username) limiter as well.
LOGIN_RATE_LIMIT_WINDOW = timedelta(minutes=1)
LOGIN_RATE_LIMIT_MAX = 10
_login_rate_limiter = FixedWindowLimiter(LOGIN_RATE_LIMIT_WINDOW, LOGIN_RATE_LIMIT_MAX)

# Google redirects have their own budget so they do not consume password attempts.
GOOGLE_AUTH_RATE_LIMIT_WINDOW = timedelta(minutes=1)
GOOGLE_AUTH_RATE_LIMIT_MAX = 10
_google_auth_rate_limiter = FixedWindowLimiter(GOOGLE_AUTH_RATE_LIMIT_WINDOW, GOOGLE_AUTH_RATE_LIMIT_MAX)

REGISTER_RATE_LIMIT_WINDOW = timedelta(minutes=1)
REGISTER_RATE_LIMIT_MAX = 5
_register_rate_limiter = FixedWindowLimiter(REGISTER_RATE_LIMIT_WINDOW, REGISTER_RATE_LIMIT_MAX)

TWO_FACTOR_RATE_LIMIT_WINDOW = timedelta(minutes=1)
TWO_FACTOR_RATE_LIMIT_MAX = 5
_two_factor_rate_limiter = FixedWindowLimiter(TWO_FACTOR_RATE_LIMIT_WINDOW, TWO_FACTOR_RATE_LIMIT_MAX)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _check_login_rate_limit(request: Request) -> None:
    if not _login_rate_limiter.allow(_client_ip(request)):
        raise too_many_requests(
            "Too many login attempts. Try again shortly.",
            code=ErrorCode.LOGIN_RATE_LIMIT_EXCEEDED,
        )


def _check_google_auth_rate_limit(request: Request) -> None:
    if not _google_auth_rate_limiter.allow(_client_ip(request)):
        raise too_many_requests(
            "Too many Google authentication attempts. Try again shortly.",
            code=ErrorCode.GOOGLE_AUTH_RATE_LIMIT_EXCEEDED,
        )


def _check_register_rate_limit(request: Request) -> None:
    if not _register_rate_limiter.allow(_client_ip(request)):
        raise too_many_requests(
            "Too many registration attempts. Try again shortly.",
            code=ErrorCode.REGISTRATION_RATE_LIMIT_EXCEEDED,
        )


def _check_two_factor_rate_limit(user_id: int) -> None:
    if not _two_factor_rate_limiter.allow(user_id):
        raise too_many_requests(
            "Too many two-factor authentication attempts. Try again shortly.",
            code=ErrorCode.TWO_FACTOR_RATE_LIMIT_EXCEEDED,
        )


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    display_name: str | None
    avatar_url: str | None


def normalize_email(email: str) -> str:
    return email.strip().lower()


def create_token_for_user(user_id: int) -> Token:
    access_token = create_access_token(data={"sub": str(user_id)})

    return Token(
        access_token=access_token,
        token_type="bearer",
    )


def complete_login_for_user(user: User,) -> Token | TwoFactorChallenge:
    if not user.two_factor_enabled:
        return create_token_for_user(user.id)

    challenge_token  = create_two_factor_challenge_token(user.id)

    return TwoFactorChallenge(challenge_token=challenge_token,)


def get_auth_account_by_email(db: Session, email: str) -> AuthAccount | None:
    return (
        db.query(AuthAccount)
        .filter(AuthAccount.email == email)
        .first()
    )


def get_password_account_by_email(db: Session, email: str) -> AuthAccount | None:
    return (
        db.query(AuthAccount)
        .filter(
            AuthAccount.provider == PASSWORD_PROVIDER,
            AuthAccount.provider_account_id == email,
        )
        .first()
    )


def get_google_account_by_sub(db: Session, google_sub: str) -> AuthAccount | None:
    return (
        db.query(AuthAccount)
        .filter(
            AuthAccount.provider == GOOGLE_PROVIDER,
            AuthAccount.provider_account_id == google_sub,
        )
        .first()
    )


def get_google_account_for_user(db: Session, user_id: int) -> AuthAccount | None:
    return (
        db.query(AuthAccount)
        .filter(
            AuthAccount.provider == GOOGLE_PROVIDER,
            AuthAccount.user_id == user_id,
        )
        .first()
    )


def find_existing_google_link(db: Session, google_sub: str, current_user: User,) -> AuthAccount | None:
    existing_google_account = get_google_account_by_sub(db, google_sub,)

    if existing_google_account:
        if existing_google_account.user_id == current_user.id:
            return existing_google_account

        raise conflict(
            "This Google account is already linked to another user",
            code=ErrorCode.GOOGLE_ACCOUNT_ALREADY_LINKED,
        )

    current_google_account = get_google_account_for_user(db, current_user.id,)

    if current_google_account:
        raise conflict(
            "A Google account is already linked to this user",
            code=ErrorCode.GOOGLE_PROVIDER_ALREADY_LINKED,
        )

    return None


def verify_google_credential(credential: str, expected_nonce: str) -> GoogleIdentity:
    if not settings.google_client_id:
        raise service_unavailable(
            "Google login is not configured",
            code=ErrorCode.GOOGLE_NOT_CONFIGURED,
        )

    try:
        google_user = id_token.verify_oauth2_token(
            credential,
            google_request,
            settings.google_client_id,
            clock_skew_in_seconds=5,
        )
    except (ValueError, google_auth_exceptions.GoogleAuthError):
        raise unauthorized(
            "Invalid Google credentials",
            code=ErrorCode.INVALID_GOOGLE_CREDENTIALS,
        )

    nonce = google_user.get("nonce")
    if (
        not isinstance(nonce, str)
        or not secrets.compare_digest(nonce.encode(), expected_nonce.encode())
    ):
        raise unauthorized("Invalid Google nonce", code=ErrorCode.INVALID_GOOGLE_CREDENTIALS)

    google_sub = google_user.get("sub")
    email = google_user.get("email")
    email_verified = google_user.get("email_verified", False)
    display_name = google_user.get("name")
    avatar_url = google_user.get("picture")

    if not isinstance(google_sub, str) or not google_sub:
        raise unauthorized(
            "Google account has no subject identifier",
            code=ErrorCode.GOOGLE_SUBJECT_MISSING,
        )

    if not isinstance(email, str) or not email:
        raise unauthorized(
            "Google account has no email",
            code=ErrorCode.GOOGLE_EMAIL_MISSING,
        )

    if email_verified is not True:
        raise unauthorized(
            "Google email is not verified",
            code=ErrorCode.GOOGLE_EMAIL_NOT_VERIFIED,
        )

    return GoogleIdentity(
        sub = google_sub,
        email = normalize_email(email),
        display_name = (
            display_name
            if isinstance(display_name, str)
            else None
        ),
        avatar_url = (
            avatar_url
            if isinstance(avatar_url, str)
            else None
        ),
    )


def get_active_user_from_auth_account(auth_account: AuthAccount) -> User:
    user = auth_account.user

    if not user or not user.is_active:
        raise forbidden(
            "User account is inactive",
            code=ErrorCode.ACCOUNT_INACTIVE,
        )
    return user


def get_user_for_two_factor_update(db: Session, user_id: int,) -> User:
    return (
        db.query(User)
        .filter(User.id == user_id)
        .populate_existing()
        .with_for_update()  # Serialize 2FA state changes with TOTP login.
        .one()
    )


def reauthenticate_user_with_password(db: Session, user: User, current_password: str) -> None:
    password_account = get_password_account_for_user(db, user.id,)

    if (
        password_account is None
        or password_account.password_hash is None
        or not verify_password(
            current_password,
            password_account.password_hash,
        )
    ):
        raise unauthorized(
            "Current password is incorrect",
            code=ErrorCode.INVALID_CURRENT_PASSWORD,
        )


def require_matching_google_account(db: Session, user: User, identity: GoogleIdentity) -> None:
    google_account = get_google_account_for_user(db, user.id,)

    if (
        google_account is None
        or google_account.provider_account_id != identity.sub
    ):
        raise unauthorized(
            "Google reauthentication failed",
            code=ErrorCode.INVALID_GOOGLE_CREDENTIALS,
        )


def apply_google_profile_defaults(user: User, identity: GoogleIdentity) -> None:

    if user.display_name is None and identity.display_name is not None :
        user.display_name = identity.display_name

    if user.avatar_url is None and identity.avatar_url is not None:
        user.avatar_url = identity.avatar_url


def create_google_auth_account(user: User, identity: GoogleIdentity,) -> AuthAccount:
    return AuthAccount(
        user=user,
        provider=GOOGLE_PROVIDER,
        provider_account_id=identity.sub,
        email=identity.email,
        email_verified=True,
        password_hash=None,
    )


def authenticate_password_user(db: Session, email: str, password: str) -> User:
    email = normalize_email(email)
    # The OAuth2 form endpoint does not validate its username as EmailStr.
    # PostgreSQL text values cannot contain NUL characters.
    if "\x00" in email:
        raise unauthorized("Invalid email or password", code=ErrorCode.INVALID_CREDENTIALS)
    auth_account = get_password_account_by_email(db, email,)
    password_hash = (
        auth_account.password_hash
        if auth_account and auth_account.password_hash
        else DUMMY_PASSWORD_HASH
    )
    is_valid_password = verify_password(password, password_hash)

    if not auth_account or not is_valid_password:
        raise unauthorized(
            "Invalid email or password",
            code=ErrorCode.INVALID_CREDENTIALS,
        )

    return get_active_user_from_auth_account(auth_account)


def get_password_account_for_user(db: Session, user_id: int) -> AuthAccount | None:
    return (
        db.query(AuthAccount)
        .filter(
            AuthAccount.user_id == user_id,
            AuthAccount.provider == PASSWORD_PROVIDER,
        )
        .first()
    )


def get_google_account_by_email(db: Session, email: str,) -> AuthAccount | None:
    return (
        db.query(AuthAccount)
        .filter(
            AuthAccount.provider == GOOGLE_PROVIDER,
            AuthAccount.email == email,
        )
        .first()
    )

def raise_google_email_conflict_if_present(db: Session, email: str,) -> None:
    google_account = get_google_account_by_email(db, email,)

    if google_account:
        raise conflict(
            (
                "A Google account with this email is already "
                "registered under a different Google identity."
            ),
            code=ErrorCode.GOOGLE_EMAIL_CONFLICT,
        )

    password_account = get_password_account_by_email(db, email,)

    if password_account:
        raise conflict(
            (
                "An account with this email already exists. "
                "Sign in with email and password, then link "
                "Google from your account settings."
            ),
            code=ErrorCode.GOOGLE_ACCOUNT_NOT_LINKED,
        )

def get_verified_email_for_user(db: Session, user_id: int) -> str | None:
    auth_account = (
        db.query(AuthAccount)
        .filter(
            AuthAccount.user_id == user_id,
            AuthAccount.email.is_not(None),
            AuthAccount.email_verified.is_(True),
        )
        .first()
    )
    return auth_account.email if auth_account else None


def set_or_change_password(db: Session, user: User, password_data: PasswordUpdate) -> None:
    password_account = get_password_account_for_user(db, user.id,)

    if password_account:
        if not password_data.current_password:
            raise bad_request(
                "Current password is required",
                code=ErrorCode.PASSWORD_REQUIRED,
            )

        if (not password_account.password_hash
            or not verify_password(
                password_data.current_password,
                password_account.password_hash,
            )
        ):
            raise unauthorized(
                "Current password is incorrect",
                code=ErrorCode.INVALID_CURRENT_PASSWORD,
            )

        if verify_password(
            password_data.new_password,
            password_account.password_hash,
        ):
            raise bad_request(
                "New password must be different from current password",
                code=ErrorCode.PASSWORD_SAME_AS_CURRENT,
            )

        password_account.password_hash = get_password_hash(
            password_data.new_password
        )

        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            raise bad_request(
                "Password could not be updated",
                code=ErrorCode.PASSWORD_UPDATE_FAILED,
            )
        return
    email = get_verified_email_for_user(db, user.id,)

    if not email:
        raise bad_request(
            "No verified email is available for this user",
            code=ErrorCode.PASSWORD_EMAIL_UNAVAILABLE,
        )

    existing_password_account = get_password_account_by_email(db, email,)

    if existing_password_account:
        raise conflict(
            "This email is already used by another password account",
            code=ErrorCode.PASSWORD_EMAIL_CONFLICT,
        )

    password_account = AuthAccount(
        user=user,
        provider=PASSWORD_PROVIDER,
        provider_account_id=email,
        email=email,
        email_verified=True,
        password_hash=get_password_hash(
            password_data.new_password,
        ),
    )

    db.add(password_account)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        password_account = get_password_account_for_user(db, user.id,)

        if password_account:
            if (
                password_account.password_hash
                and verify_password(
                    password_data.new_password,
                    password_account.password_hash,
                )
            ):
                return
            raise conflict(
                "A password was set by another request",
                code=ErrorCode.PASSWORD_ALREADY_SET,
            )

        raise conflict(
            "A password account could not be created",
            code=ErrorCode.PASSWORD_UPDATE_FAILED,
        )


def unlink_google_from_user(db: Session, user: User) -> None:
    google_account = get_google_account_for_user(db, user.id,)

    if not google_account:
        raise bad_request(
            "No Google account is linked to this user",
            code=ErrorCode.GOOGLE_NOT_LINKED_TO_UNLINK,
        )

    password_account = get_password_account_for_user(db, user.id,)

    if not password_account or not password_account.password_hash:
        raise conflict(
            "Set a password before unlinking your Google",
            code=ErrorCode.PASSWORD_REQUIRED_TO_UNLINK_GOOGLE,
        )

    db.delete(google_account)

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise bad_request(
            "Google account could not be unlinked",
            code=ErrorCode.GOOGLE_UNLINK_FAILED,
        )

@router.post("/ws-ticket", response_model=WebSocketTicketResponse)
def issue_websocket_ticket(current_user: CompletedUser, db: DbSession, response: Response):
    # Authenticated HTTP request: the reusable JWT is sent in the Bearer header, never in the WebSocket URL.
    ticket = create_websocket_ticket(db, current_user.id)
    response.headers["Cache-Control"] = "no-store"
    return WebSocketTicketResponse(ticket=ticket, expires_in=WS_TICKET_TTL_SECONDS)


@router.post("/register", response_model=UserResponse)
def register_user(user_data: UserRegister, db: DbSession, request: Request):
    _check_register_rate_limit(request)

    email = normalize_email(user_data.email)

    existing_auth_account = get_auth_account_by_email(db, email)

    if existing_auth_account:
        raise bad_request(
            "Email already exists",
            code=ErrorCode.EMAIL_ALREADY_EXISTS,
        )

    ensure_username_is_available(db, user_data.username)

    user = User(
        username=user_data.username,
        display_name=user_data.username,
        is_guest=False,
    )

    auth_account = AuthAccount(
        user=user,
        provider=PASSWORD_PROVIDER,
        provider_account_id=email,
        email=email,
        email_verified=False,
        password_hash=get_password_hash(user_data.password),
    )

    db.add(user)
    db.add(auth_account)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise bad_request("User could not be registered", code=ErrorCode.REGISTRATION_FAILED)

    db.refresh(user)

    return user


@router.post("/login", response_model=Token | TwoFactorChallenge,)
def login_user(user_data: UserLogin, db: DbSession, request: Request):
    _check_login_rate_limit(request)

    user = authenticate_password_user(
        db,
        user_data.email,
        user_data.password,
    )

    return complete_login_for_user(user)


@router.post("/token", response_model=Token | TwoFactorChallenge,)
def login_for_access_token(form_data: OAuth2Form, db: DbSession, request: Request):
    _check_login_rate_limit(request)

    user = authenticate_password_user(
        db,
        form_data.username,
        form_data.password,
    )

    return complete_login_for_user(user)


def login_google_identity(db: Session, identity: GoogleIdentity) -> Token | TwoFactorChallenge:
    google_auth_account = get_google_account_by_sub(db, identity.sub)

    if google_auth_account:
        user = get_active_user_from_auth_account(google_auth_account,)

        return complete_login_for_user(user)

    raise_google_email_conflict_if_present(
        db,
        identity.email,
    )

    user = User(
        username=None,
        display_name=identity.display_name,
        avatar_url=identity.avatar_url,
        is_guest=False,
    )

    google_auth_account = create_google_auth_account(user, identity,)

    db.add(user)
    db.add(google_auth_account)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()

        existing_google_account = get_google_account_by_sub(db, identity.sub,)

        if existing_google_account:
            user = get_active_user_from_auth_account(existing_google_account,)

            return complete_login_for_user(user)

        raise_google_email_conflict_if_present(db, identity.email,)

        raise bad_request(
            "Google account could not be registered",
            code=ErrorCode.GOOGLE_REGISTRATION_FAILED,
        )

    db.refresh(user)

    return complete_login_for_user(user)


def link_google_identity(db: Session, current_user: User, identity: GoogleIdentity) -> User:
    existing_link = find_existing_google_link(db, identity.sub, current_user)

    if existing_link:
        return current_user

    google_auth_account = create_google_auth_account(current_user, identity,)
    db.add(google_auth_account)
    apply_google_profile_defaults(current_user, identity,)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()

        existing_link = find_existing_google_link(db, identity.sub, current_user,)

        if existing_link:
            return current_user

        raise bad_request(
            "Google account could not be linked",
            code=ErrorCode.GOOGLE_LINK_FAILED,
        )

    return current_user


@router.delete("/google/link", response_model=UserResponse,)
def unlink_google_account(db: DbSession, current_user: CurrentUser,):
    unlink_google_from_user(db, current_user,)

    db.refresh(current_user)
    return current_user

@router.put("/password", response_model=UserResponse,)
def update_password(password_data: PasswordUpdate, db: DbSession, current_user: CurrentUser, ):
    set_or_change_password(db, current_user, password_data,)
    db.refresh(current_user)
    return current_user


# 2FA off  + password → access token
# 2FA off  + Google   → access token

# 2FA on   + password → challenge token
# 2FA on   + Google   → challenge token

# challenge + wrong code   → 401
# challenge + correct code → access token
# expired challenge        → 401
# normal access JWT sent as challenge → 401
# 6th 2FA attempt within 1 min → 429

@router.post("/2fa/setup", response_model=TwoFactorSetupResponse)
def setup_two_factor(data: TwoFactorSetup, db: DbSession, current_user: CurrentUser, request: Request,):
    _check_login_rate_limit(request)

    reauthenticate_user_with_password(
        db,
        current_user,
        data.current_password,
    )

    return begin_two_factor_setup(db, current_user)


def begin_two_factor_setup(db: Session, current_user: User) -> TwoFactorSetupResponse:
    user = get_user_for_two_factor_update(db, current_user.id,)

    if user.two_factor_enabled:
        raise conflict(
            "Two-factor authentication is already enabled",
            code=ErrorCode.TWO_FACTOR_ALREADY_ENABLED,
        )

    if user.two_factor_secret is None:
        secret = generate_two_factor_secret()
        user.two_factor_secret = encrypt_two_factor_secret(secret,)
        user.two_factor_last_used_timecode = None

        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            raise bad_request(
                "Two-factor authentication setup failed",
                code=ErrorCode.TWO_FACTOR_FAILED,
        )

    secret = decrypt_two_factor_secret(user.two_factor_secret,)
    email = get_verified_email_for_user(db, user.id,)
    account_name = email or current_user.username or f"user-{user.id}"

    return TwoFactorSetupResponse(
        provisioning_uri=generate_provisioning_uri(secret, account_name,)
    )


@router.post("/2fa/confirm", response_model=TwoFactorConfirmResponse)
def confirm_two_factor(data: TwoFactorCode, db: DbSession, current_user: CurrentUser, request: Request,):
    _check_two_factor_rate_limit(current_user.id)
    user = get_user_for_two_factor_update(db, current_user.id,)
    encrypted_secret = user.two_factor_secret

    if encrypted_secret is None:
        raise bad_request(
            "Two-factor authentication is not set up for this user",
            code=ErrorCode.TWO_FACTOR_SETUP_REQUIRED,
        )

    if user.two_factor_enabled:
        raise conflict(
            "Two-factor authentication is already enabled",
            code=ErrorCode.TWO_FACTOR_ALREADY_ENABLED,
        )

    matched_timecode = match_unused_encrypted_two_factor_timecode(
        encrypted_secret,
        data.code,
        user.two_factor_last_used_timecode,
    )

    if matched_timecode is None:
        raise unauthorized(
            "Invalid or already used two-factor authentication code",
            code=ErrorCode.INVALID_TWO_FACTOR_CODE,
        )

    user.two_factor_last_used_timecode = matched_timecode
    user.two_factor_enabled = True

    recovery_codes = generate_recovery_codes()

    for recovery_code in recovery_codes:
        db.add(
            TwoFactorRecoveryCode(
                user_id=user.id,
                code_hash=hash_recovery_code(
                    recovery_code,
                ),
            )
        )

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise bad_request(
            "Two-factor authentication confirmation failed",
            code=ErrorCode.TWO_FACTOR_FAILED,
        )

    db.refresh(user)

    return TwoFactorConfirmResponse(
        user=user,
        recovery_codes=recovery_codes,
    )


@router.post("/2fa/login", response_model=Token)
def two_factor_login(data: TwoFactorLogin, db: DbSession, request: Request,):
    user_id = decode_two_factor_challenge(data.challenge_token,)

    if user_id is None:
        raise unauthorized(
            "Invalid or expired two-factor authentication challenge",
            code=ErrorCode.TWO_FACTOR_CHALLENGE_INVALID,
        )

    _check_two_factor_rate_limit(user_id)
    # Serialize TOTP consumption with login and all 2FA management operations.
    # A challenge may refer to a user that has since been deleted.
    user = (
        db.query(User)
        .filter(User.id == user_id)
        .populate_existing()
        .with_for_update()
        .one_or_none()
    )

    if user is None or not user.is_active:
        raise unauthorized(
            "Invalid or expired two-factor authentication challenge",
            code=ErrorCode.TWO_FACTOR_CHALLENGE_INVALID,
        )

    if not user.two_factor_enabled:
        raise unauthorized(
            "Two-factor authentication is not enabled",
            code=ErrorCode.TWO_FACTOR_NOT_ENABLED,
        )

    encrypted_secret  = user.two_factor_secret

    if encrypted_secret  is None:
        raise unauthorized(
            "Two-factor authentication setup is invalid",
            code=ErrorCode.TWO_FACTOR_CHALLENGE_INVALID,
        )

    matched_timecode = match_unused_encrypted_two_factor_timecode(
        encrypted_secret,
        data.code,
        user.two_factor_last_used_timecode,
    )
    if matched_timecode is None:
        raise unauthorized(
            "Invalid or already used two-factor authentication code",
            code=ErrorCode.INVALID_TWO_FACTOR_CODE,
        )

    user.two_factor_last_used_timecode = matched_timecode
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise bad_request(
            "Two-factor authentication failed",
            code=ErrorCode.TWO_FACTOR_FAILED,
        )

    # Issue the token only after the time step has been durably consumed.
    return create_token_for_user(user_id)

@router.delete("/2fa", response_model=UserResponse)
def disable_two_factor(data: TwoFactorCode, db: DbSession, current_user: CurrentUser,):
    _check_two_factor_rate_limit(current_user.id)

    user = get_user_for_two_factor_update(
        db,
        current_user.id,
    )

    if not user.two_factor_enabled:
        raise bad_request(
            "Two-factor authentication is not enabled",
            code=ErrorCode.TWO_FACTOR_NOT_ENABLED,
        )

    encrypted_secret = user.two_factor_secret

    if encrypted_secret is None:
        raise bad_request(
            "Two-factor authentication setup is invalid",
            code=ErrorCode.TWO_FACTOR_SETUP_REQUIRED,
        )

    matched_timecode = match_unused_encrypted_two_factor_timecode(
        encrypted_secret,
        data.code,
        user.two_factor_last_used_timecode,
    )

    if matched_timecode is None:
        raise unauthorized(
            "Invalid or already used two-factor authentication code",
            code=ErrorCode.INVALID_TWO_FACTOR_CODE,
        )

    user.two_factor_enabled = False
    user.two_factor_secret = None
    user.two_factor_last_used_timecode = None

    db.query(TwoFactorRecoveryCode).filter(
        TwoFactorRecoveryCode.user_id == user.id,
    ).delete(
        synchronize_session=False,
    )

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()

        raise bad_request(
            "Two-factor authentication could not be disabled",
            code=ErrorCode.TWO_FACTOR_FAILED,
        )

    db.refresh(user)

    return user


@router.post("/2fa/recovery", response_model=Token)
def two_factor_recovery(data: TwoFactorRecoveryLogin, db: DbSession, request: Request,):
    user_id = decode_two_factor_challenge(data.challenge_token,)

    if user_id is None:
        raise unauthorized(
            "Invalid or expired two-factor authentication challenge",
            code=ErrorCode.TWO_FACTOR_CHALLENGE_INVALID,
        )

    _check_two_factor_rate_limit(user_id)
    user = db.query(User).filter(User.id == user_id).first()

    if (
        user is None
        or not user.is_active
        or not user.two_factor_enabled
    ):
        raise unauthorized(
            "Invalid or expired two-factor authentication challenge",
            code=ErrorCode.TWO_FACTOR_CHALLENGE_INVALID,
        )

    code_hash = hash_recovery_code(data.recovery_code,)

    deleted = (
        db.query(TwoFactorRecoveryCode)
        .filter(
            TwoFactorRecoveryCode.user_id == user.id,
            TwoFactorRecoveryCode.code_hash == code_hash,
        )
        .delete(
            synchronize_session=False,
        )
    )

    if deleted != 1:
        db.rollback()

        raise unauthorized(
            "Invalid two-factor recovery code",
            code=ErrorCode.INVALID_TWO_FACTOR_RECOVERY_CODE,
        )

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()

        raise bad_request(
            "Recovery code could not be consumed",
            code=ErrorCode.TWO_FACTOR_FAILED,
        )

    return create_token_for_user(user_id)


@router.post("/2fa/recovery-codes", response_model=TwoFactorRecoveryCodesResponse,)
def regenerate_two_factor_recovery_codes(data: TwoFactorCode, db: DbSession, current_user: CurrentUser,):
    _check_two_factor_rate_limit(current_user.id)
    user = get_user_for_two_factor_update(db, current_user.id,)

    if not user.two_factor_enabled:
        raise bad_request(
            "Two-factor authentication is not enabled",
            code=ErrorCode.TWO_FACTOR_NOT_ENABLED,
        )

    encrypted_secret = user.two_factor_secret

    if encrypted_secret is None:
        raise bad_request(
            "Two-factor authentication setup is invalid",
            code=ErrorCode.TWO_FACTOR_SETUP_REQUIRED,
        )

    matched_timecode = match_unused_encrypted_two_factor_timecode(
        encrypted_secret,
        data.code,
        user.two_factor_last_used_timecode,
    )

    if matched_timecode is None:
        raise unauthorized(
            "Invalid or already used two-factor authentication code",
            code=ErrorCode.INVALID_TWO_FACTOR_CODE,
        )

    user.two_factor_last_used_timecode = matched_timecode
    recovery_codes = generate_recovery_codes()

    db.query(TwoFactorRecoveryCode).filter(
        TwoFactorRecoveryCode.user_id == user.id,
    ).delete(
        synchronize_session=False,
    )

    for recovery_code in recovery_codes:
        db.add(
            TwoFactorRecoveryCode(
                user_id=user.id,
                code_hash=hash_recovery_code(
                    recovery_code,
                ),
            )
        )

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()

        raise bad_request(
            "Recovery codes could not be regenerated",
            code=ErrorCode.TWO_FACTOR_FAILED,
        )

    return TwoFactorRecoveryCodesResponse(recovery_codes=recovery_codes,)


# Google authentication uses the redirect OAuth flow.
# Only these JSON POST endpoints accept the browser's OAuth flow cookie.
OptionalBearer = Annotated[str | None, Depends(OAuth2PasswordBearer(
    tokenUrl="auth/token", auto_error=False,
))]


# login: Sign in or register using Google
# link: Connect Google to an existing local account
# setup: Reauthenticate with Google before setting up 2FA
class GoogleRedirectStart(BaseModel):
    purpose: Literal["login", "link", "setup"]


def _check_google_origin(request: Request) -> None:
    if request.headers.get("origin") != settings.frontend_origin:
        raise forbidden("Invalid Google authentication origin")


def _google_cookie_path() -> str:
    # Works both directly on port 8000 and behind a /api reverse proxy.
    return urlsplit(settings.google_redirect_uri).path.rsplit("/", 1)[0]


def _google_redirect_response(query: str = "") -> RedirectResponse:
    return RedirectResponse(
        f"{settings.frontend_origin}/auth/google/callback{query}",
        status_code=303,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )


# httponly: Prevent JS from directly reading the cookie
# secure: Restricts cookie transmission to HTTPS when enable
# samesite=lax: allows the top-level GET redirect back from google while restricting many cross-site requests
# max-age=600: expires after 10 mins
# path:restricts the cookie to OAuth-related endpoints
# Create the transaction and remember the intended purpose and authenticated user
@router.post("/google/redirect/start")
def start_google_redirect(data: GoogleRedirectStart, db: DbSession, request: Request,response: Response, token: OptionalBearer,):
    _check_google_origin(request)
    _check_google_auth_rate_limit(request)
    user = None
    if data.purpose != "login":
        user = get_user_from_token(token, db)
        if user is None or not user.is_active:
            raise unauthorized("Invalid authentication credentials", code=ErrorCode.INVALID_TOKEN)
    browser, authorization_url = google_oauth.start_flow(
        db, data.purpose, user.id if user else None,
    )
    # only a temporary identifier for the authentication transaction
    response.set_cookie(
        key=google_oauth.FLOW_COOKIE,
        value=browser,
        max_age=google_oauth.FLOW_TTL_SECONDS,
        path=_google_cookie_path(),
        httponly=True,
        secure=settings.google_redirect_uri.startswith("https://"),
        samesite="lax",
    )
    response.headers["Cache-Control"] = "no-store"
    return {"authorization_url": authorization_url}


# Receive and validate Google's authorization response.
@router.get("/google/redirect/callback")
def google_redirect_callback(request: Request, db: DbSession,state: str | None = None, code: str | None = None, error: str | None = None,):
    accepted = google_oauth.receive_callback(
        db, request.cookies.get(google_oauth.FLOW_COOKIE), state,
        code if not error else None,
    )
    if not accepted:
        return _google_redirect_response("?error=1")

    if error or not code or len(code) > 4096:
        response = _google_redirect_response("?cancelled=1" if error == "access_denied" else "?error=1")
        response.delete_cookie(google_oauth.FLOW_COOKIE, path=_google_cookie_path())
        return response

    return _google_redirect_response()


# Restore the frontend authentication context and complete the appropriate application operation.
# Particularly important for account linking and 2FAsetup, where the system must establish which
# authenticated local user is performing the operation.
@router.post("/google/redirect/finish")
def finish_google_redirect(request: Request, db: DbSession, response: Response, token: OptionalBearer,):
    _check_google_origin(request)
    user = get_user_from_token(token, db)
    if user is not None and not user.is_active:
        user = None
    flow = google_oauth.consume_flow(
        db, request.cookies.get(google_oauth.FLOW_COOKIE), user.id if user else None,
    )
    if flow is None:
        raise unauthorized("Google authentication expired or invalid", code=ErrorCode.INVALID_GOOGLE_CREDENTIALS)

    response.delete_cookie(google_oauth.FLOW_COOKIE, path=_google_cookie_path())
    response.headers["Cache-Control"] = "no-store"
    credential = google_oauth.exchange_code(flow.authorization_code, flow.code_verifier)
    identity = verify_google_credential(credential, expected_nonce=flow.nonce)

    if flow.purpose == "login":
        return {"purpose": "login", "login": login_google_identity(db, identity)}
    # consume_flow bound protected transactions to this authenticated user.
    if user is None:
        raise unauthorized("Invalid authentication credentials", code=ErrorCode.INVALID_TOKEN)
    if flow.purpose == "link":
        updated = link_google_identity(db, user, identity)
        return {"purpose": "link", "user": UserResponse.model_validate(updated)}
    if flow.purpose == "setup":
        require_matching_google_account(db, user, identity)
        return {"purpose": "setup", "setup": begin_two_factor_setup(db, user)}
    raise unauthorized("Invalid Google authentication purpose", code=ErrorCode.INVALID_GOOGLE_CREDENTIALS)
