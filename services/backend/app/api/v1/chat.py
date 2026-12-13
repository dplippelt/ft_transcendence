import anyio
from fastapi import APIRouter, WebSocket, status

from app.api.dependencies import CompletedUser, CurrentUserIdWS, DbSession
from app.core.exceptions import ErrorCode, not_found
from app.core.websocket_manager import connection_manager
from app.db.database import SessionLocal
from app.schemas.chat import ChatMessageCreate, ChatMessageResponse
from app.schemas.identifiers import ResourceId
from app.services.chat_service import (
    get_conversation,
    mark_conversation_as_read,
    send_message,
)
from app.services.user_service import get_active_user_by_id

router = APIRouter()


def notify_conversation(sender_id: int, receiver_id: int, message: object) -> None:
    # Best-effort: the message is already persisted, so a delivery failure
    # here (e.g. a dead connection anyio couldn't clean up in time) must not
    # turn a successful send into a 500 -- covers payload construction too,
    # not just the socket send.
    # Notifies the sender too, not just the receiver: send_to_user pushes to
    # every connection registered for that user id, so if the sender has the
    # same conversation open in another tab/device, that connection would
    # otherwise never see this message until a reload. The tab that made the
    # POST already has it from the response, but merging in a duplicate over
    # the socket is a no-op (ChatHistoryContext.mergeMessages dedupes by id).
    # Builds the payload once via the shared helper (same guard notify_safely
    # uses) since this fans out to 2 recipients -- notify_safely itself is
    # 1:1 and would rebuild/re-log per recipient instead of once.
    payload = connection_manager.build_payload_safely(
        "chat_message",
        lambda: ChatMessageResponse.model_validate(message).model_dump(mode="json"),
    )

    if payload is None:
        return

    connection_manager.notify(sender_id, payload)
    connection_manager.notify(receiver_id, payload)


@router.get("/{friend_id}/messages", response_model=list[ChatMessageResponse])
def get_messages(friend_id: ResourceId, current_user: CompletedUser, db: DbSession):
    return get_conversation(
        db=db,
        current_user=current_user,
        other_user_id=friend_id,
    )


@router.post("/{friend_id}/messages", response_model=ChatMessageResponse)
def create_message(friend_id: ResourceId, message_data: ChatMessageCreate, current_user: CompletedUser, db: DbSession):
    receiver = get_active_user_by_id(db, friend_id)

    if receiver is None:
        raise not_found("User not found.", code=ErrorCode.USER_NOT_FOUND)

    message = send_message(
        db=db,
        current_user=current_user,
        receiver=receiver,
        content=message_data.content,
    )

    notify_conversation(current_user.id, receiver.id, message)

    return message


@router.post("/{friend_id}/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_as_read(friend_id: ResourceId, current_user: CompletedUser, db: DbSession):
    boundary_id = mark_conversation_as_read(
        db=db,
        current_user=current_user,
        other_user_id=friend_id,
    )

    # Tell the user's other tabs/devices this conversation is now read so
    # they can clear their unread badge too -- best-effort, same reasoning
    # as notify_conversation: the state is already persisted. Includes the
    # highest message id this call actually marked, so a receiving tab only
    # clears unread state up to that point instead of everything currently
    # unread locally -- a message that arrives on that tab after this call
    # started but before it processes the event was never touched here.
    if boundary_id is not None:
        connection_manager.notify_safely(
            current_user.id,
            "conversation_read",
            lambda: {"friend_id": friend_id, "up_to_message_id": boundary_id},
        )


def _can_keep_chat_connection(user_id: int) -> bool:
    # The ticket may have been redeemed just before account deletion. Check
    # again after registration, in a fresh session, so deletion either sees
    # the registered socket or this check observes the committed deletion.
    with SessionLocal() as db:
        user = get_active_user_by_id(db, user_id)
        return user is not None and user.username is not None


@router.websocket("/ws")
async def chat_websocket(websocket: WebSocket, current_user_id: CurrentUserIdWS):
    await connection_manager.connect(current_user_id, websocket)

    # receive() (not receive_text()) accepts any frame type without raising,
    # and cleanup runs in `finally` so it happens regardless of *how* the
    # loop exits (clean disconnect, unexpected frame, cancellation, etc.) --
    # not just on WebSocketDisconnect.
    try:
        # Run synchronous code from async code
        if not await anyio.to_thread.run_sync(_can_keep_chat_connection, current_user_id):
            await connection_manager.close_user_connections(current_user_id)
            return

        while True:
            message = await websocket.receive()

            if message["type"] == "websocket.disconnect":
                break
    finally:
        connection_manager.disconnect(current_user_id, websocket)
