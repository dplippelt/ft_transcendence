from datetime import UTC, datetime, timedelta

from app.models.auth_account import AuthAccount
from app.models.google_oauth_flow import GoogleOAuthFlow
from app.models.two_factor_recovery_code import TwoFactorRecoveryCode
from app.models.user import User
from app.models.websocket_ticket import WebSocketTicket
from app.services import avatar_service
from app.services.user_service import hard_delete_user
from app.services.websocket_ticket_service import (
    consume_websocket_ticket,
    create_websocket_ticket,
)


def make_google_flow(user_id, browser_hash):
    return GoogleOAuthFlow(
        browser_hash=browser_hash,
        state_hash="s" * 64,
        purpose="link" if user_id is not None else "login",
        user_id= user_id,
        nonce="nonce",
        code_verifier="verifier",
        expires_at=datetime.now(UTC) + timedelta(minutes=5),
    )


def test_hard_delete_removes_profile_and_auth_records(db, two_factor_enabled_user, make_user, monkeypatch, tmp_path,):
    user, _ =two_factor_enabled_user
    user_id = user.id
    other = make_user()
    other_id = other.id
    monkeypatch.setattr(avatar_service, "AVATAR_DIR", tmp_path)
    avatar = tmp_path / "avatar.png"
    avatar.write_bytes(b"avatar")
    other_avatar = tmp_path / "other.png"
    other_avatar.write_bytes(b"other avatar")
    user.avatar_url = "http://localhost/uploads/avatars/avatar.png"
    other.avatar_url = "http://localhost/uploads/avatars/other.png"

    db.add_all([
        AuthAccount(
            user=user, provider="google", provider_account_id="google-sub",
            email="google@example.com", email_verified=True,
        ),
        AuthAccount(
            user=other, provider="google", provider_account_id="other-sub",
            email="other@example.com", email_verified=True,
        ),
        TwoFactorRecoveryCode(user_id=user_id, code_hash="a"*64),
        TwoFactorRecoveryCode(user_id=other_id, code_hash="b"*64),
        make_google_flow(user_id, "a" * 64),
        make_google_flow(other_id, "b" * 64),
        make_google_flow(None, "c" * 64),
    ])
    db.commit()
    ticket = create_websocket_ticket(db, user_id)
    other_ticket = create_websocket_ticket(db, other_id)
    assert user.linked_providers == ["google", "password"]

    hard_delete_user(db, user)

    assert db.get(User, user_id) is None
    assert db.query(AuthAccount).filter_by(user_id=user_id).count() == 0
    assert db.query(TwoFactorRecoveryCode).filter_by(user_id=user_id).count() == 0
    assert db.query(GoogleOAuthFlow).filter_by(user_id=user_id).count() == 0
    assert db.query(WebSocketTicket).filter_by(user_id=user_id).count() == 0
    assert consume_websocket_ticket(db, ticket) is None
    assert not avatar.exists()

    assert db.get(User, other_id) is not None
    assert db.query(AuthAccount).filter_by(user_id=other_id).count() == 1
    assert db.query(TwoFactorRecoveryCode).filter_by(user_id=other_id).count() == 1
    assert db.query(GoogleOAuthFlow).filter_by(user_id=other_id).count() == 1
    assert db.query(GoogleOAuthFlow).filter_by(user_id=None).count() == 1
    assert consume_websocket_ticket(db, other_ticket) == other_id
    assert other_avatar.exists()
