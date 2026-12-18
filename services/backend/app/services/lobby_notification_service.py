import asyncio
import logging

from sqlalchemy.orm import Session

from app.core.websocket_manager import connection_manager
from app.game.game_session import GameSession
from app.models.lobby import Lobby
from app.models.user import User
from app.schemas.lobby import LobbyGameResponse, LobbyMessageResponse
from app.schemas.user import PublicUserResponse
from app.services.lobby_service import (
    get_lobby_by_id,
    get_other_member_ids,
    get_user_lobby_membership,
    load_lobby,
    to_lobby_response,
)

logger = logging.getLogger(__name__)


def notify_lobby_updated(lobby: Lobby) -> None:
    # Lobby listings are public to authenticated users.
    payload = connection_manager.build_payload_safely(
        "lobby_updated",
        lambda: {
            "lobby": to_lobby_response(lobby).model_dump(mode="json"),
        },
    )

    if payload is not None:
        connection_manager.notify_all(payload)

async def notify_lobby_updated_in_async(lobby: Lobby) -> None:
    payload = connection_manager.build_payload_safely(
        "lobby_updated",
        lambda: {
            "lobby": to_lobby_response(lobby).model_dump(mode="json"),
        },
    )

    if payload is not None:
        await connection_manager.send_to_all(payload)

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


def notify_other_members(db: Session, lobby_id: int, sender_id: int, message: object) -> None:
    # Best-effort: the message is already persisted, so a delivery failure
    # here must not turn a successful send into a 500 -- covers building the
    # payload and looking up recipients too, not just the socket send.
    # Reuses the same per-user connection registry chat.py's websocket
    # populates -- lobby members don't need a second websocket connection.
    # Builds the payload once via the shared helper (same guard notify_safely
    # uses) since this fans out to N recipients -- notify_safely itself is
    # 1:1 and would rebuild/re-log per recipient instead of once.
    payload = connection_manager.build_payload_safely(
        "lobby_message",
        lambda: LobbyMessageResponse.model_validate(message).model_dump(mode="json"),
    )

    if payload is None:
        return

    try:
        member_ids = get_other_member_ids(db, lobby_id, sender_id)
    except Exception:
        logger.warning(
            "Failed to look up lobby members to notify for lobby %s",
            lobby_id,
            exc_info=True,
        )
        return

    for member_id in member_ids:
        connection_manager.notify(member_id, payload)


def notify_invite(friend_id: int, lobby: Lobby, inviter: User, invitation_id: str) -> bool:
    # The invitation ID is an unpredictable, recipient-bound authorization
    # reference. Only send it to the invited user's authenticated socket.
    # Ordinary joins remain public; only the switch endpoint requires it.
    return connection_manager.notify_safely(
        friend_id,
        "lobby_invite",
        lambda: {
            "lobby_id": lobby.id,
            "invitation_id": invitation_id,
            "lobby_name": lobby.name,
            "inviter": PublicUserResponse.model_validate(inviter).model_dump(
                mode="json"
            ),
        },
    )


async def notify_game_start(user_ids: list[int], lobby_id: int, game_session: GameSession) -> None:
    payload = connection_manager.build_payload_safely(
        "lobby_start",
        lambda: {
            "lobby_id": lobby_id,
            "game": LobbyGameResponse(game_session_id=game_session.id).model_dump(
                mode="json"
            ),
        },
    )

    if payload is None:
        return

    for id in user_ids:
        await connection_manager.send_to_user(id, payload)


def notify_lobby_closed(lobby_id: int) -> None:
    # Also reach people browsing the public lobby list and invited friends
    # who are not members yet, so the listing/invitation disappears.
    payload = connection_manager.build_payload_safely(
        "lobby_closed",
        lambda: {"lobby_id": lobby_id},
    )

    if payload is not None:
        connection_manager.notify_all(payload)


def notify_lobby_departure(db: Session, lobby_id: int) -> None:
    # Account deletion is already committed. Reload the lobby so remaining
    # members and the new host are serialized from the surviving records.
    try:
        lobby = get_lobby_by_id(db, lobby_id)
        if lobby is None:
            notify_lobby_closed(lobby_id)
        else:
            notify_lobby_updated(lobby)
    except Exception:
        logger.warning("Failed to notify lobby %s of departure", lobby_id, exc_info=True)


async def notify_lobby_game_state(lobby_id: int) -> None:
    lobby = await asyncio.to_thread(load_lobby, lobby_id)
    if lobby is not None:
        await notify_lobby_updated_in_async(lobby)
