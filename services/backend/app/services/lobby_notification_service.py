import logging

from sqlalchemy.orm import Session

from app.core.websocket_manager import connection_manager
from app.models.lobby import Lobby
from app.schemas.lobby import LobbyResponse
from app.services.lobby_service import get_lobby_by_id, get_user_lobby_membership

logger = logging.getLogger(__name__)


def notify_lobby_updated(lobby: Lobby) -> None:
    # Lobby listings are public to authenticated users.
    payload = connection_manager.build_payload_safely(
        "lobby_updated",
        lambda: {
            "lobby": LobbyResponse.model_validate(lobby).model_dump(mode="json"),
        },
    )

    if payload is not None:
        connection_manager.notify_all(payload)


def notify_lobby_member_updated(db: Session, user_id: int) -> None:
    # Profile changes are already committed. Notification failures must not
    # turn a successful update into an HTTP error.
    try:
        membership = get_user_lobby_membership(db, user_id)
        if membership is None:
            return

        lobby = get_lobby_by_id(db, membership.lobby_id)
        if lobby is not None:
            notify_lobby_updated(lobby)
    except Exception:
        logger.warning("Failed to notify lobby of member update for user %s", user_id, exc_info=True)
