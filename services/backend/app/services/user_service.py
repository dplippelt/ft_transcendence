import logging

from sqlalchemy import delete, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ErrorCode, bad_request
from app.core.websocket_manager import connection_manager
from app.db.utils import commit_or_bad_request
from app.models.user import User
from app.schemas.user import UserUpdate
from app.services.avatar_service import delete_local_avatar
from app.services.friend_notification_service import (
    get_pending_request_user_ids,
    notify_friend_requests_changed,
    notify_friendship_changed,
)
from app.services.lobby_notification_service import notify_lobby_departure
from app.services.lobby_service import (
    get_user_lobby_membership,
    leave_lobby,
    leave_lobby_game_session,
)
from app.services.presence_service import get_friend_ids

logger = logging.getLogger(__name__)


def get_active_user_by_id(db: Session, user_id: int) -> User | None:
    return (
        db.query(User)
        .filter(
            User.id == user_id,
            User.is_active.is_(True),
        )
        .first()
    )


def get_active_user_by_username(db: Session, username: str) -> User | None:
    return (
        db.query(User)
        .filter(
            func.lower(User.username) == username.lower(),
            User.is_active.is_(True),
        )
        .first()
    )


def ensure_username_is_available(db: Session, username: str | None, exclude_user_id: int | None = None) -> None:
    if username is None:
        return

    # Keep inactive accounts excluded, including legacy soft-deleted users.
    query = db.query(User).filter(
        func.lower(User.username) == username.lower(),
        User.is_active.is_(True),
    )

    if exclude_user_id is not None:
        query = query.filter(User.id != exclude_user_id)

    if query.first():
        raise bad_request("Username already exists", code=ErrorCode.USERNAME_ALREADY_EXISTS)


def update_user_profile(db: Session, user: User, data: UserUpdate) -> User:
    ensure_username_is_available(db, data.username, exclude_user_id=user.id)

    # exclude_unset (not exclude_none) so a field explicitly sent as null
    # clears it, while an omitted field is left untouched. mode="json" so
    # avatar_url (an HttpUrl object) is serialized to a plain str before
    # being assigned to the ORM's String column.
    for field, value in data.model_dump(exclude_unset=True, mode="json").items():
        setattr(user, field, value)

    commit_or_bad_request(db, "Username already exists", code=ErrorCode.USERNAME_ALREADY_EXISTS)

    return user


# Permanently remove a user and their cascading database records.
def hard_delete_user(db: Session, user_id: int) -> None:
    try:
        db.execute(delete(User).where(User.id == user_id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise bad_request("Account could not be deleted")


# Coordinate account deletion and post-commit runtime cleanup.
def delete_account(db: Session, user: User) -> None:
    avatar_url = user.avatar_url
    user_id = user.id

    try:
        # Serialize deletion with new user-linked database records.
        db.query(User.id).filter(User.id == user_id).with_for_update().one()
        friend_ids = get_friend_ids(user_id, db=db)
        request_user_ids = get_pending_request_user_ids(user_id, db=db)
        membership = get_user_lobby_membership(db, user_id)
        lobby_id = membership.lobby_id if membership is not None else None

        if lobby_id is not None:
            # Another tab may already have left or closed this lobby.
            # Keep its ID for post-commit game cleanup either way.
            leave_lobby(db, user, lobby_id, commit=False, missing_ok=True)

        hard_delete_user(db, user_id)
    except IntegrityError:
        # leave_lobby(commit=False) flushes before hard_delete_user() is
        # called, so constraint failures can also occur here.
        db.rollback()
        raise bad_request("Account could not be deleted")
    except Exception:
        db.rollback()
        raise

    # The database transaction is committed. Revoke active chat sockets
    # before notifying surviving users. Never do this on rollback.
    connection_manager.invalidate_user_connections(user_id)

    # Use the same game departure path as the normal lobby leave route.
    if lobby_id is not None:
        leave_lobby_game_session(lobby_id, user_id)

    # The database transaction is committed. A filesystem failure cannot
    # undo it and must not prevent notifying surviving users.
    try:
        delete_local_avatar(avatar_url)
    except OSError:
        logger.warning("Failed to remove avatar for deleted user %s", user_id, exc_info=True)

    # The account is gone: consumers can discard cached profile and chat
    # data without fetching a user that no longer exists. Like public
    # profile updates, this must also reach viewers who are not friends
    # and clients with cached messages or invitations from past lobbies.
    connection_manager.notify_all({"type": "account_deleted", "user_id": user_id})

    if lobby_id is not None:
        notify_lobby_departure(db, lobby_id)

    notify_friendship_changed(friend_ids)
    notify_friend_requests_changed(request_user_ids - friend_ids)


def update_user_avatar(db: Session, user: User, avatar_url: str) -> User:
    old_avatar_url = user.avatar_url
    user.avatar_url = avatar_url

    commit_or_bad_request(db, "Avatar could not be updated",)

    delete_local_avatar(old_avatar_url)

    return user
