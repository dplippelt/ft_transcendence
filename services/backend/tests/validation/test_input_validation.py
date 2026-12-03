from io import BytesIO

import pytest
from PIL import Image
from pydantic import ValidationError

from app.schemas.chat import ChatMessageCreate
from app.schemas.friend import FriendRequestCreate
from app.schemas.lobby import LobbyInviteCreate, LobbyMessageCreate, LobbySwitchRequest
from app.schemas.user import (
    PasswordUpdate,
    TwoFactorCode,
    TwoFactorLogin,
    UserLogin,
    UserRegister,
    UserUpdate,
)
from app.services.avatar_service import is_valid_avatar


@pytest.mark.parametrize("value", ["", "   ", "\n\t", "a" * 2001, "hello\x00"])
@pytest.mark.parametrize("schema", [ChatMessageCreate, LobbyMessageCreate])
def test_reject_invalid_message(schema, value):
    with pytest.raises(ValidationError):
        schema(content=value)


def test_message_boundaries_and_existing_normalization():
    assert ChatMessageCreate(content=" hello ").content == " hello "
    assert LobbyMessageCreate(content=" hello ").content == "hello"
    assert len(ChatMessageCreate(content="a" * 2000).content) == 2000
    assert len(LobbyMessageCreate(content=" " + "a" * 2000 + " ").content) == 2000


@pytest.mark.parametrize("username", ["ab", "not valid", "a/b", "a" * 51])
def test_reject_invalid_friend_username(username):
    with pytest.raises(ValidationError):
        FriendRequestCreate(username=username)


def test_valid_friend_username():
    assert FriendRequestCreate(username="user-name.42").username == "user-name.42"


@pytest.mark.parametrize("password", ["", "short"])
def test_existing_new_password_minimum(password):
    with pytest.raises(ValidationError):
        UserRegister(email="test@example.com", username="tester", password=password)
    with pytest.raises(ValidationError):
        PasswordUpdate(new_password=password)


def test_password_policy_remains_compatible():
    long_password = " pass " * 60
    assert UserLogin(email="test@example.com", password="a").password == "a"
    assert UserLogin(email="test@example.com", password=long_password).password == long_password
    assert UserRegister(email="test@example.com", username="tester", password=long_password).password == long_password
    assert PasswordUpdate(new_password=long_password).new_password == long_password


@pytest.mark.parametrize("schema,kwargs", [(TwoFactorCode, {}), (TwoFactorLogin, {"challenge_token": "token"})])
@pytest.mark.parametrize("code", ["123", "abcdef", "１２３４５６", "1234567"])
def test_invalid_totp_code(schema, kwargs, code):
    with pytest.raises(ValidationError):
        schema(code=code, **kwargs)


def test_totp_accepts_leading_zero():
    assert TwoFactorCode(code="012345").code == "012345"


@pytest.mark.parametrize("name", ["   ", "a" * 51, "Bell\x00"])
def test_invalid_display_name(name):
    with pytest.raises(ValidationError):
        UserUpdate(display_name=name)


def test_display_name_preserves_optional_update_semantics():
    assert UserUpdate(display_name="  Bell  ").display_name == "Bell"
    assert UserUpdate(display_name=None).display_name is None


def test_valid_avatar_requires_actual_matching_image_bytes():
    buffer = BytesIO()
    Image.new("RGB", (2, 2)).save(buffer, "PNG")
    content = buffer.getvalue()
    assert is_valid_avatar(content, "image/png")
    assert not is_valid_avatar(content, "image/jpeg")
    assert not is_valid_avatar(b"not an image", "image/png")
    assert not is_valid_avatar(content[:20], "image/png")


def test_avatar_rejects_excessive_dimensions():
    buffer = BytesIO()
    Image.new("RGB", (4097, 1)).save(buffer, "PNG")
    assert not is_valid_avatar(buffer.getvalue(), "image/png")


@pytest.mark.parametrize("friend_id", [0, -1, True, "1", 1.5])
def test_invite_rejects_invalid_ids(friend_id):
    with pytest.raises(ValidationError):
        LobbyInviteCreate(friend_id=friend_id)


@pytest.mark.parametrize("value", ["a" * 65, "short", "a" * 16 + "\x00"])
def test_switch_rejects_invalid_invitation_id(value):
    with pytest.raises(ValidationError):
        LobbySwitchRequest(invitation_id=value)


@pytest.mark.parametrize("confirmed", [1, "true", "false"])
def test_switch_requires_json_boolean(confirmed):
    with pytest.raises(ValidationError):
        LobbySwitchRequest(invitation_id="a" * 32, confirmed=confirmed)


def test_switch_accepts_explicit_confirmation_and_defaults_to_false():
    assert not LobbySwitchRequest(invitation_id="a" * 32).confirmed
    assert LobbySwitchRequest(invitation_id="a" * 32, confirmed=True).confirmed
