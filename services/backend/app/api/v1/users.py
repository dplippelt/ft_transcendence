from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, File, UploadFile, status
from sqlalchemy.orm import Session

from app.api.dependencies import CompletedUser, CurrentUser, DbSession, SelfUser
from app.core.exceptions import bad_request, not_found
from app.core.websocket_manager import connection_manager
from app.schemas.identifiers import ResourceId
from app.schemas.user import PublicUserResponse, UserResponse, UserUpdate
from app.services.avatar_service import (
    AVATAR_DIR,
    AVATAR_URL_PREFIX,
    delete_local_avatar,
    is_valid_avatar,
)
from app.services.friend_notification_service import notify_friend_profile_changed
from app.services.lobby_notification_service import notify_lobby_member_updated
from app.services.user_service import (
    ErrorCode,
    deactivate_user,
    get_active_user_by_id,
    get_active_user_by_username,
    update_user_avatar,
    update_user_profile,
)

router = APIRouter()


ALLOWED_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

MAX_AVATAR_SIZE = 2 * 1024 * 1024


def notify_profile_changed(db: Session, user_id: int) -> None:
    notify_friend_profile_changed(user_id)
    # Public profiles can also be viewed by non-friends. Only send the
    # changed user's ID; the open profile page fetches the latest data.
    connection_manager.notify_all({"type": "public_profile_changed", "user_id": user_id})
    notify_lobby_member_updated(db, user_id)


@router.get("/me", response_model=UserResponse)
def get_me(current_user: CurrentUser):
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(user_update: UserUpdate, current_user: CurrentUser, db: DbSession,):
    previous_profile = (current_user.username, current_user.display_name)
    user = update_user_profile(db, current_user, user_update)

    if (user.username, user.display_name) != previous_profile:
        notify_profile_changed(db, user.id)

    return user


@router.get("/{user_id}", response_model=PublicUserResponse)
def get_user(user_id: ResourceId, _current_user: CompletedUser, db: DbSession):
    user = get_active_user_by_id(db, user_id)

    if user is None:
        raise not_found("User not found", code=ErrorCode.USER_NOT_FOUND)

    return user


@router.get("/by-username/{username}", response_model=PublicUserResponse)
def get_user_by_username(username: str, _current_user: CompletedUser, db: DbSession):
    user = get_active_user_by_username(db, username)

    if user is None:
        raise not_found("User not found", code=ErrorCode.USER_NOT_FOUND)

    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(self_user: SelfUser, db: DbSession):
    # Keep soft deletion until permanent game-player removal is integrated.
    avatar_url = self_user.avatar_url
    deactivate_user(db, self_user)
    delete_local_avatar(avatar_url)


@router.put("/{user_id}/avatar", response_model=UserResponse)
def update_avatar(self_user: SelfUser, db: DbSession, avatar: Annotated[UploadFile, File()],):
    extension = ALLOWED_AVATAR_TYPES.get(avatar.content_type)

    if extension is None:
        raise bad_request(
            "Avatar must be a JPEG, PNG, or WebP image",
            code=ErrorCode.AVATAR_BAD_FILE_TYPE,
        )

    contents = avatar.file.read(MAX_AVATAR_SIZE + 1)

    if len(contents) > MAX_AVATAR_SIZE:
        raise bad_request(
            "Avatar must be at most 2 MB in size",
            code=ErrorCode.AVATAR_TOO_LARGE
        )

    # This route is synchronous; FastAPI already executes it in a worker thread.
    if not is_valid_avatar(contents, avatar.content_type):
        raise bad_request(
            "Avatar must be a valid JPEG, PNG, or WebP image up to 4096 px per side",
            code=ErrorCode.AVATAR_BAD_FILE_TYPE,
        )

    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid4().hex}{extension}"
    avatar_path = AVATAR_DIR / filename

    avatar_path.write_bytes(contents)
    # Stored as a path, so it keeps working when the public origin changes.
    avatar_url = f"{AVATAR_URL_PREFIX}{filename}"

    user = update_user_avatar(db, self_user, avatar_url,)
    notify_profile_changed(db, user.id)
    return user
