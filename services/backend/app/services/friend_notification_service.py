import logging
from contextlib import nullcontext

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.websocket_manager import connection_manager
from app.db.database import SessionLocal
from app.models.friend_request import FriendRequest
from app.schemas.friend import FriendRequestStatus
from app.services.presence_service import get_friend_ids

logger = logging.getLogger(__name__)


def _notify_users(user_ids: set[int], message_type: str) -> None:
    for user_id in user_ids:
        connection_manager.notify_safely(
            user_id,
            message_type,
            dict,
        )


def notify_friendship_changed(user_ids: set[int]) -> None:
    _notify_users(user_ids, "friendship_changed")


def notify_friend_requests_changed(user_ids: set[int]) -> None:
    _notify_users(user_ids, "friend_requests_changed")


def get_pending_request_user_ids(user_id: int, *, db: Session | None = None) -> set[int]:
    with (nullcontext(db) if db is not None else SessionLocal()) as session:
        requests = (
            session.query(FriendRequest.requester_id, FriendRequest.recipient_id)
            .filter(
                FriendRequest.status == FriendRequestStatus.pending.value,
                or_(
                    FriendRequest.requester_id == user_id,
                    FriendRequest.recipient_id == user_id,
                ),
            )
            .all()
        )
        return {
            recipient_id if requester_id == user_id else requester_id
            for requester_id, recipient_id in requests
        }


def notify_friend_profile_changed(user_id: int) -> None:
    # Profile updates are committed already. A lookup or delivery failure
    # must not make a successful update appear to have failed.
    try:
        _notify_users(get_friend_ids(user_id), "friend_profile_changed")
    except Exception:
        logger.warning("Failed to notify friends of profile update for user %s", user_id, exc_info=True)

    # A pending request also displays the other player's public profile.
    # Invalidate only the request lists of affected users, not their friends lists.
    try:
        notify_friend_requests_changed(get_pending_request_user_ids(user_id))
    except Exception:
        logger.warning("Failed to notify pending requests of profile update for user %s", user_id, exc_info=True)
