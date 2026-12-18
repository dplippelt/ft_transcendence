from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ErrorCode, bad_request, forbidden, not_found
from app.models.chat_message import ChatMessage
from app.models.user import User
from app.services.friend_service import get_friendship, utc_now


def require_friendship(db: Session, user_a_id: int, user_b_id: int) -> None:
    if get_friendship(db, user_a_id, user_b_id) is None:
        raise forbidden("You can only message your friends.", code=ErrorCode.NOT_FRIENDS)


def send_message(db: Session, current_user: User, receiver: User, content: str) -> ChatMessage:
    if receiver.id == current_user.id:
        raise bad_request("You cannot send a message to yourself.", code=ErrorCode.CANNOT_MESSAGE_SELF)

    require_friendship(db, current_user.id, receiver.id)

    receiver_id = receiver.id
    message = ChatMessage(
        sender_id=current_user.id,
        receiver_id=receiver_id,
        content=content,
    )

    db.add(message)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        # The recipient may have been deleted after the friendship check.
        if db.query(User.id).filter(User.id == receiver_id).first() is None:
            raise not_found("User not found.", code=ErrorCode.USER_NOT_FOUND) from None
        raise
    db.refresh(message)

    return message


def get_conversation(db: Session, current_user: User, other_user_id: int) -> list[ChatMessage]:
    require_friendship(db, current_user.id, other_user_id)

    return (
        db.query(ChatMessage)
        .filter(
            or_(
                and_(
                    ChatMessage.sender_id == current_user.id,
                    ChatMessage.receiver_id == other_user_id,
                ),
                and_(
                    ChatMessage.sender_id == other_user_id,
                    ChatMessage.receiver_id == current_user.id,
                ),
            )
        )
        .order_by(ChatMessage.created_at, ChatMessage.id)
        .all()
    )


def mark_conversation_as_read(db: Session, current_user: User, other_user_id: int) -> int | None:
    require_friendship(db, current_user.id, other_user_id)

    # Capture the boundary before updating so the caller can tell the
    # user's other connections precisely which messages this call covered.
    # Without it, a message that arrives on another tab between this update
    # and that tab processing the resulting event would get swept up as
    # read too, even though this call never actually touched it.
    boundary_id = (
        db.query(func.max(ChatMessage.id))
        .filter(
            ChatMessage.sender_id == other_user_id,
            ChatMessage.receiver_id == current_user.id,
            ChatMessage.read_at.is_(None),
        )
        .scalar()
    )

    if boundary_id is None:
        return None

    (
        db.query(ChatMessage)
        .filter(
            ChatMessage.sender_id == other_user_id,
            ChatMessage.receiver_id == current_user.id,
            ChatMessage.read_at.is_(None),
            ChatMessage.id <= boundary_id,
        )
        .update({"read_at": utc_now()})
    )

    db.commit()

    return boundary_id
