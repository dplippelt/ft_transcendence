import logging

from app.core.websocket_manager import connection_manager
from app.services.presence_service import get_friend_ids

logger = logging.getLogger(__name__)


def notify_friend_change(user_ids: set[int], message_type: str) -> None:
    for user_id in user_ids:
        connection_manager.notify_safely(
            user_id,
            message_type,
            dict,
        )


def notify_friend_profile_changed(user_id: int) -> None:
    # Profile updates are committed already. A lookup or delivery failure
    # must not make a successful update appear to have failed.
    try:
        notify_friend_change(get_friend_ids(user_id), "friend_profile_changed")
    except Exception:
        logger.warning("Failed to notify friends of profile update for user %s", user_id, exc_info=True)
