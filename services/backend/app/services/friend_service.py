from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ErrorCode, bad_request, forbidden, not_found
from app.models.friend_request import FriendRequest
from app.models.friendship import Friendship
from app.models.user import User
from app.schemas.friend import FriendRequestResponse
from app.services.friend_notification_service import (
    notify_friend_requests_changed,
    notify_friendship_changed,
)

PENDING = "pending"
ACCEPTED = "accepted"
REJECTED = "rejected"


def utc_now() -> datetime:
    return datetime.now(UTC)


def normalize_friend_pair(user_a_id: int, user_b_id: int,) -> tuple[int, int]:
    return (min(user_a_id, user_b_id), max(user_a_id, user_b_id),)


def get_existing_friend_request(db: Session, user_a_id: int, user_b_id: int,) -> FriendRequest | None:
    pair_user_a_id, pair_user_b_id = normalize_friend_pair(
        user_a_id,
        user_b_id,
    )

    return (
        db.query(FriendRequest)
        .filter(
            FriendRequest.pair_user_a_id == pair_user_a_id,
            FriendRequest.pair_user_b_id == pair_user_b_id,
        )
        .with_for_update()
        .first()
    )


def snapshot_friend_request(db: Session, friend_request: FriendRequest) -> FriendRequestResponse:
    # A concurrent cancellation/removal can delete the row as soon as
    # commit releases its lock. Build the response before that happens.
    db.flush()
    db.refresh(friend_request)
    return FriendRequestResponse.model_validate(friend_request)


def commit_friend_request(db: Session, friend_request: FriendRequest, detail: str) -> FriendRequestResponse:
    try:
        response = snapshot_friend_request(db, friend_request)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise bad_request(detail)

    return response


def handle_existing_friend_request(db: Session, existing_request: FriendRequest, current_user: User, recipient: User,) -> FriendRequestResponse:
    if existing_request.status == ACCEPTED:
        raise bad_request("Users are already friends.", code=ErrorCode.ALREADY_FRIENDS)

    if existing_request.status == PENDING:
        if existing_request.recipient_id == current_user.id:
            return accept_pending_friend_request(db, existing_request)

        raise bad_request("Friend request already sent.", code=ErrorCode.FRIEND_REQUEST_ALREADY_SENT)

    if existing_request.status == REJECTED:
        pair_user_a_id, pair_user_b_id = normalize_friend_pair(
            current_user.id,
            recipient.id,
        )

        existing_request.requester_id = current_user.id
        existing_request.recipient_id = recipient.id
        existing_request.pair_user_a_id = pair_user_a_id
        existing_request.pair_user_b_id = pair_user_b_id
        existing_request.status = PENDING
        existing_request.responded_at = None

        affected_user_ids = {
                current_user.id,
                recipient.id
        }
        
        response = commit_friend_request(
            db,
            existing_request,
            "Friend request could not be sent.",
        )
        notify_friend_requests_changed(affected_user_ids)
        return response

    raise bad_request("Invalid friend request state.", code=ErrorCode.INVALID_FRIEND_REQUEST_STATE)


def get_friendship(db: Session, user_a_id: int, user_b_id: int,) -> Friendship | None:
    normalized_a_id, normalized_b_id = normalize_friend_pair(user_a_id, user_b_id,)

    return (
        db.query(Friendship)
        .filter(
            Friendship.user_a_id == normalized_a_id,
            Friendship.user_b_id == normalized_b_id,
        )
        .first()
    )


def create_friendship(db: Session, user_a_id: int, user_b_id: int,) -> Friendship:
    normalized_a_id, normalized_b_id = normalize_friend_pair(user_a_id, user_b_id,)

    friendship = Friendship(user_a_id=normalized_a_id, user_b_id=normalized_b_id,)

    db.add(friendship)

    return friendship


def get_or_create_friendship(db: Session, user_a_id: int, user_b_id: int,) -> Friendship:
    existing_friendship = get_friendship(db, user_a_id, user_b_id,)

    if existing_friendship:
        return existing_friendship

    return create_friendship(db, user_a_id, user_b_id,)


def require_pending_received_request(db: Session, request_id: int, current_user_id: int, action: str,) -> FriendRequest:
    friend_request = (
        db.query(FriendRequest)
        .filter(FriendRequest.id == request_id)
        .with_for_update()
        .first()
    )

    if friend_request is None:
        raise not_found("Friend request not found.", code=ErrorCode.FRIEND_REQUEST_NOT_FOUND)

    if friend_request.recipient_id != current_user_id:
        raise forbidden(f"You cannot {action} this friend request.", code=ErrorCode.NOT_FRIEND_REQUEST_RECIPIENT)

    if friend_request.status != PENDING:
        raise bad_request("Friend request is not pending.", code=ErrorCode.FRIEND_REQUEST_NOT_PENDING)

    return friend_request


def accept_pending_friend_request(db: Session, friend_request: FriendRequest,) -> FriendRequestResponse:
    friend_request.status = ACCEPTED
    friend_request.responded_at = utc_now()

    get_or_create_friendship(
        db,
        friend_request.requester_id,
        friend_request.recipient_id,
    )
    affected_user_ids = {
        friend_request.requester_id,
        friend_request.recipient_id
    }
    response = commit_friend_request(
        db,
        friend_request,
        "Friend request could not be accepted.",
    )

    notify_friendship_changed(affected_user_ids)
    return response


def send_friend_request(db: Session, current_user: User, recipient: User,) -> FriendRequestResponse:
    if recipient.id == current_user.id:
        raise bad_request("You cannot send a friend request to yourself.", code=ErrorCode.CANNOT_ADD_SELF)

    if get_friendship(db, current_user.id, recipient.id):
        raise bad_request("Users are already friends.", code=ErrorCode.ALREADY_FRIENDS)

    existing_request = get_existing_friend_request(
        db,
        current_user.id,
        recipient.id,
    )

    if existing_request:
        return handle_existing_friend_request(
            db=db,
            existing_request=existing_request,
            current_user=current_user,
            recipient=recipient,
        )

    pair_user_a_id, pair_user_b_id = normalize_friend_pair(
        current_user.id,
        recipient.id,
    )

    friend_request = FriendRequest(
        requester_id=current_user.id,
        recipient_id=recipient.id,
        pair_user_a_id=pair_user_a_id,
        pair_user_b_id=pair_user_b_id,
        status=PENDING,
    )

    db.add(friend_request)

    affected_user_ids = {
        current_user.id,
        recipient.id,
    }

    # Keep the IntegrityError here: a concurrent insert may have created
    # the request already, and we still need to handle that request.
    try:
        response = snapshot_friend_request(db, friend_request)
        db.commit()
    except IntegrityError:
        db.rollback()

        existing_request = get_existing_friend_request(
            db,
            current_user.id,
            recipient.id,
        )

        if existing_request:
            return handle_existing_friend_request(
                db=db,
                existing_request=existing_request,
                current_user=current_user,
                recipient=recipient,
            )

        raise bad_request("Friend request already exists.", code=ErrorCode.FRIEND_REQUEST_ALREADY_SENT)

    notify_friend_requests_changed(affected_user_ids)
    return response


def accept_friend_request(db: Session, request_id: int, current_user: User,) -> FriendRequestResponse:
    friend_request = require_pending_received_request(
        db,
        request_id,
        current_user.id,
        "accept",
    )

    return accept_pending_friend_request(
        db,
        friend_request,
    )


def reject_friend_request(db: Session, request_id: int, current_user: User,) -> FriendRequestResponse:
    friend_request = require_pending_received_request(
        db,
        request_id,
        current_user.id,
        "reject",
    )

    affected_user_ids = {
        friend_request.requester_id,
        friend_request.recipient_id
    }

    friend_request.status = REJECTED
    friend_request.responded_at = utc_now()

    response = commit_friend_request(
        db,
        friend_request,
        "Friend request could not be rejected.",
    )
    notify_friend_requests_changed(affected_user_ids)
    return response


def cancel_friend_request(db: Session, request_id: int, current_user: User,) -> None:
    friend_request = (
        db.query(FriendRequest)
        .filter(FriendRequest.id == request_id)
        .with_for_update()
        .first()
    )

    if friend_request is None:
        raise not_found("Friend request not found.", code=ErrorCode.FRIEND_REQUEST_NOT_FOUND)

    if friend_request.requester_id != current_user.id:
        raise forbidden("You cannot cancel this friend request.", code=ErrorCode.NOT_FRIEND_REQUEST_REQUESTER)

    if friend_request.status != PENDING:
        raise bad_request("Friend request is not pending.", code=ErrorCode.FRIEND_REQUEST_NOT_PENDING)

    # Capture the IDs before deleting the ORM object
    affected_user_ids = {
        friend_request.requester_id,
        friend_request.recipient_id,
    }

    db.delete(friend_request)
    db.commit()

    notify_friend_requests_changed(affected_user_ids)


def remove_friend(db: Session, current_user: User, friend_id: int) -> None:
    if friend_id == current_user.id:
        raise bad_request("You cannot remove yourself as a friend.", code=ErrorCode.CANNOT_REMOVE_SELF)

    # Lock the request before checking/deleting the friendship, matching the
    # ordering used when a pending request is accepted. 
    existing_request = get_existing_friend_request(
        db,
        current_user.id,
        friend_id,
    )
    
    friendship = get_friendship(
        db,
        current_user.id,
        friend_id,
    )

    affected_user_ids = {
        current_user.id,
        friend_id
    }
    
    if friendship is None:
        raise not_found("Friendship not found.", code=ErrorCode.FRIENDSHIP_NOT_FOUND)

    db.delete(friendship)

    if existing_request:
        db.delete(existing_request)

    db.commit()
    notify_friendship_changed(affected_user_ids)
