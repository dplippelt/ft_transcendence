import logging

from fastapi import APIRouter, WebSocket, status
from pydantic import ValidationError

from app.api.dependencies import CurrentUserIdWS
from app.game.game_session import JoinStatus
from app.game.game_session_manager import game_session_manager
from app.schemas.game import PlayerAction

# TODO: temp setting for debugging
logging.basicConfig(
    level=logging.DEBUG,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)
logger = logging.getLogger(__name__)

router = APIRouter()

@router.websocket("/ws/join/{game_session_id}")
async def game_websocket(
    websocket: WebSocket,
    game_session_id: str,
    current_user_id: CurrentUserIdWS,
):
    joined, game_session = await game_session_manager.join_session(
        game_session_id, current_user_id, websocket
    )
    if joined is not JoinStatus.GAME_JOINED or game_session is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason=joined.value)
        return

    try:
        await websocket.send_json(game_session.get_snapshot(current_user_id).model_dump())

        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break

            if not game_session.websocket_connected(current_user_id, websocket):
                break

            if message.get("text") is None:
                continue

            try:
                player_action = PlayerAction.model_validate_json(message["text"])
                game_session.enqueue_player_action(current_user_id, player_action)

                # logger.debug(f"player {current_user_id} action: {player_action}")
            except ValidationError:
                logger.warning(f"Invalid player action received! {message}")
    finally:
        logger.debug(f"player {current_user_id} disconnected from the session {game_session.id}")
        await game_session.leave(current_user_id, websocket)
