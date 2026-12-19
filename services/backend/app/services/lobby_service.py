import asyncio
import logging
import secrets
import threading
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta

import anyio.from_thread
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import ErrorCode, bad_request, conflict, forbidden, not_found
from app.db.database import SessionLocal
from app.game.game_session import GameSession
from app.game.game_session_manager import game_session_manager
from app.models.lobby import Lobby
from app.models.lobby_invitation import LobbyInvitation
from app.models.lobby_member import LobbyMember
from app.models.lobby_message import LobbyMessage
from app.models.user import User
from app.schemas.lobby import LobbyResponse
from app.services.friend_service import get_friendship, utc_now

HOST = "host"
GUEST = "guest"
MAX_MEMBERS = 2
MAX_MESSAGE_HISTORY = 200

INVITE_COOLDOWN = timedelta(seconds=30)
INVITE_VALIDITY = timedelta(minutes=10)

# Separate from INVITE_COOLDOWN: the cooldown only blocks re-inviting the
# *same* friend, so without this a host could still fan out invites to many
# different friends back-to-back with no throttling at all.
INVITE_RATE_LIMIT_WINDOW = timedelta(seconds=10)
INVITE_RATE_LIMIT_MAX = 5

# In-process only, same tradeoff as ConnectionManager: fine for a
# single-process deployment, just a spam guard rather than a source of
# truth, so losing it on restart or missing it across workers is fine.
# Guarded by _recent_invites_lock since route handlers are sync `def`s and
# run on real threadpool threads, not serialized coroutines.
_recent_invites: dict[tuple[int, int], tuple[datetime, str]] = {}
_invite_send_times: dict[int, list[datetime]] = {}
_recent_invites_lock = threading.Lock()
_active_lobbies = dict[int, GameSession]()

logger = logging.getLogger(__name__)


def _lobby_query(db: Session):
    return (
        db.query(Lobby)
        .options(joinedload(Lobby.members).joinedload(LobbyMember.user))
    )


def list_lobbies(db: Session) -> list[Lobby]:
    return (
        _lobby_query(db)
        .order_by(Lobby.created_at.desc())
        .all()
    )


def get_lobby_by_id(db: Session, lobby_id: int) -> Lobby | None:
    return (
        _lobby_query(db)
        .filter(Lobby.id == lobby_id) 
        .first()
    )


def get_member(db: Session, lobby_id: int, user_id: int) -> LobbyMember | None:
    return (
        db.query(LobbyMember)
        .filter(
            LobbyMember.lobby_id == lobby_id,
            LobbyMember.user_id == user_id,
        )
        .first()
    )


# helper for extracting PostgreSQL's constraint name
def get_constraint_name(exc: IntegrityError) -> str | None:
    return getattr(
        getattr(exc.orig, "diag", None),
        "constraint_name",
        None,
    )


def create_lobby(db: Session, user: User, name: str) -> Lobby:
    membership = get_user_lobby_membership(db, user.id)

    if membership is not None:
        raise conflict(
                "You must leave your current lobby before creating another.",
                code=ErrorCode.ALREADY_IN_ANOTHER_LOBBY,
            )
    
    existing = db.query(Lobby).filter(func.lower(Lobby.name) == name.lower()).first()

    if existing:
        raise conflict("A lobby with this name already exists.", code=ErrorCode.LOBBY_NAME_ALREADY_EXISTS)

    lobby = Lobby(name=name)
    db.add(lobby)
    db.add(LobbyMember(lobby=lobby, user=user, role=HOST))

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        constraint_name = get_constraint_name(exc)
        if constraint_name == "uq_lobby_members_user_id":
            raise conflict(
                "You must leave your current lobby before creating another.",
                code=ErrorCode.ALREADY_IN_ANOTHER_LOBBY,
            ) from exc

        if constraint_name == "uq_lobbies_name_lower":
            raise conflict(
                "A lobby with this name already exists.",
                code=ErrorCode.LOBBY_NAME_ALREADY_EXISTS,
            ) from exc
        raise bad_request("Could not create lobby.") from exc

    db.refresh(lobby)

    return lobby


def join_lobby(db: Session, user: User, lobby_id: int) -> Lobby:
    # Locks the lobby row so concurrent joins serialize instead of both
    # reading the same member count and both passing the MAX_MEMBERS check.
    lobby = (
        db.query(Lobby)
        .filter(Lobby.id == lobby_id)
        .with_for_update()
        .first()
    )

    if lobby is None:
        raise not_found("Lobby not found.", code=ErrorCode.LOBBY_NOT_FOUND)

    # Joining the same lobby remains idempotent.
    if get_member(db, lobby_id, user.id) is not None:
        return get_lobby_or_404(db, lobby_id)

    _reject_if_in_game(lobby_id, "This lobby is in a game.")

    # Reject membership in any other lobby.
    membership = get_user_lobby_membership(db, user.id)

    if membership is not None:
        raise conflict(
            "You must leave your current lobby before joining another.",
            code=ErrorCode.ALREADY_IN_ANOTHER_LOBBY,
        )

    member_count = (
        db.query(LobbyMember)
        .filter(LobbyMember.lobby_id == lobby_id)
        .count()
    )

    if member_count >= MAX_MEMBERS:
        raise conflict("This lobby is full.", code=ErrorCode.LOBBY_FULL)

    db.add(LobbyMember(lobby=lobby, user=user, role=GUEST))
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()

        if get_constraint_name(exc) == "uq_lobby_members_user_id":
            raise conflict(
                "You must leave your current lobby before joining another.",
                code=ErrorCode.ALREADY_IN_ANOTHER_LOBBY,
            ) from exc
        raise bad_request("Could not join lobby.") from exc
    return get_lobby_or_404(db, lobby_id)


@dataclass(frozen=True)
class LobbySwitchResult:
    lobby: Lobby
    previous_lobby_id: int | None
    changed: bool


def _lock_lobbies_for_switch(db: Session,lobby_id: int, previous_lobby_id: int | None,) -> dict[int, Lobby]:
    # Lock the old and destination lobbies before the invitation row.
    # Deleting a hosted lobby cascades to its invitations, so acquiring
    # invitation locks first can deadlock when two hosts switch between
    # each other's lobbies concurrently.
    lobby_ids = {lobby_id}
    if previous_lobby_id is not None:
        lobby_ids.add(previous_lobby_id)
    return {
        lobby.id: lobby
        for lobby in (
            db.query(Lobby)
            .filter(Lobby.id.in_(lobby_ids))
            .order_by(Lobby.id)
            .with_for_update()
            .all()
        )
    }


def _remove_previous_membership(db: Session, membership: LobbyMember, old_lobby: Lobby | None,) -> None:
    if old_lobby is None:
        db.delete(membership)
    elif membership.role == HOST:
        remaining = [m for m in old_lobby.members if m.user_id != membership.user_id]
        if remaining:
            remaining[0].role = HOST
            db.delete(membership)
        else:
            # Load members before deletion: the ORM's passive_deletes
            # otherwise relies on database FK cascading. Loading here
            # keeps the cleanup correct in SQLite tests too.
            _ = old_lobby.members
            db.delete(old_lobby)
    else:
        db.delete(membership)
    db.flush()


def switch_lobby(db: Session, user: User, lobby_id: int, *, invitation_id: str, confirmed: bool = False,) -> LobbySwitchResult:
    try:
        db.query(User).filter(User.id == user.id).with_for_update(key_share=True).one()
        membership = get_user_lobby_membership(db, user.id)
        previous_lobby_id = membership.lobby_id if membership else None

        locked_lobbies = _lock_lobbies_for_switch(db, lobby_id, previous_lobby_id)
        target = locked_lobbies.get(lobby_id)

        # An ID alone must never authorize switching. The recipient is taken
        # from the authenticated user, not from the request body. This lock
        # comes after the lobby locks, matching the cascade deletion order.
        invitation = (
            db.query(LobbyInvitation)
            .filter(
                LobbyInvitation.id == invitation_id,
                LobbyInvitation.lobby_id == lobby_id,
                LobbyInvitation.recipient_id == user.id,
            )
            .with_for_update()
            .first()
        )
        if invitation is None:
            raise forbidden("No valid invitation for this lobby.", code=ErrorCode.LOBBY_INVITATION_INVALID)
        if target is None:
            raise not_found("Lobby not found.", code=ErrorCode.LOBBY_NOT_FOUND)

        # A consumed invitation is only retryable when the player is still
        # in its destination (e.g. the first HTTP response was lost).
        if invitation.used_at is not None:
            if previous_lobby_id == lobby_id:
                db.rollback()
                return LobbySwitchResult(get_lobby_or_404(db, lobby_id), previous_lobby_id, False)
            raise forbidden("Invitation has already been used.", code=ErrorCode.LOBBY_INVITATION_INVALID)

        expires_at = invitation.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=utc_now().tzinfo)
        if expires_at <= utc_now():
            raise forbidden("Invitation has expired.", code=ErrorCode.LOBBY_INVITATION_INVALID)
        if get_member(db, lobby_id, invitation.inviter_id) is None:
            raise forbidden("Inviter is no longer in this lobby.", code=ErrorCode.LOBBY_INVITATION_INVALID)

        inviter_id = invitation.inviter_id
        recipient_id = invitation.recipient_id
        if previous_lobby_id == lobby_id:
            invitation.used_at = utc_now()
            db.commit()
            release_invite_cooldown(inviter_id, recipient_id, invitation_id)
            return LobbySwitchResult(get_lobby_or_404(db, lobby_id), previous_lobby_id, False)

        _reject_if_in_game(lobby_id, "This lobby is in a game.")

        member_count = db.query(LobbyMember).filter(LobbyMember.lobby_id == lobby_id).count()
        if member_count >= MAX_MEMBERS:
            raise conflict("This lobby is full.", code=ErrorCode.LOBBY_FULL)

        # The client cache can be stale. Never close a hosted lobby solely
        # because the client didn't know it was already in one.
        if membership is not None and not confirmed:
            raise conflict(
                "Switching will leave or close your current lobby. Please confirm.",
                code=ErrorCode.LOBBY_SWITCH_CONFIRMATION_REQUIRED,
            )

        if membership is not None:
            _remove_previous_membership(db, membership, locked_lobbies.get(previous_lobby_id))

        db.add(LobbyMember(lobby=target, user=user, role=GUEST))
        invitation.used_at = utc_now()
        db.commit()
        release_invite_cooldown(inviter_id, recipient_id, invitation_id)
    except IntegrityError as exc:
        db.rollback()
        if get_constraint_name(exc) == "uq_lobby_members_user_id":
            raise conflict(
                "Your lobby membership changed. Please try again.",
                code=ErrorCode.ALREADY_IN_ANOTHER_LOBBY,
            ) from exc
        raise conflict("Could not switch lobby. Please try again.") from exc
    except Exception:
        db.rollback()
        raise

    return LobbySwitchResult(get_lobby_or_404(db, lobby_id), previous_lobby_id, True)


def get_lobby_or_404(db: Session, lobby_id: int) -> Lobby:
    lobby = db.query(Lobby).filter(Lobby.id == lobby_id).first()

    if lobby is None:
        raise not_found("Lobby not found.", code=ErrorCode.LOBBY_NOT_FOUND)

    return lobby


def close_lobby(db: Session, user: User, lobby_id: int) -> None:
    lobby = (
        db.query(Lobby).filter(Lobby.id == lobby_id).with_for_update().first()
    )

    if lobby is None:
        raise not_found("Lobby not found.", code=ErrorCode.LOBBY_NOT_FOUND)

    member = get_member(db, lobby_id, user.id)

    if member is None or member.role != HOST:
        raise forbidden("Only the host can close this lobby.", code=ErrorCode.NOT_LOBBY_HOST)

    if len(lobby.members) > 1:
        _reject_if_in_game(lobby_id, "You cannot close the lobby during a game. Use Leave instead")

    db.delete(lobby)
    db.commit()


def leave_lobby(db: Session, user: User, lobby_id: int, *, commit: bool = True, missing_ok: bool = False) -> None:
    lobby = (
        db.query(Lobby).filter(Lobby.id == lobby_id).with_for_update().first()
    )

    if lobby is None:
        if missing_ok:
            return
        raise not_found("Lobby not found.", code=ErrorCode.LOBBY_NOT_FOUND)

    member = get_member(db, lobby_id, user.id)

    if member is None:
        if missing_ok:
            return
        raise forbidden("You are not a member of this lobby.", code=ErrorCode.NOT_LOBBY_MEMBER)

    remaining = [m for m in lobby.members if m.user_id != user.id]
    if not remaining:
        db.delete(lobby)
    else:
        if member.role == HOST:
            remaining[0].role = HOST
        db.delete(member)

    if commit:
        db.commit()
    else:
        # The account deletion workflow owns the transaction.
        db.flush()


def require_lobby_member(db: Session, lobby_id: int, user_id: int) -> LobbyMember:
    get_lobby_or_404(db, lobby_id)

    member = get_member(db, lobby_id, user_id)

    if member is None:
        raise forbidden("You are not a member of this lobby.", code=ErrorCode.NOT_LOBBY_MEMBER)

    return member


def get_member_ids(db: Session, lobby_id: int) -> list[int]:
    return [
        user_id
        for (user_id,) in db.query(LobbyMember.user_id).filter(LobbyMember.lobby_id == lobby_id).all()
    ]


def get_other_member_ids(db: Session, lobby_id: int, user_id: int) -> list[int]:
    return [
        member_id
        for member_id in get_member_ids(db, lobby_id)
        if member_id != user_id
    ]


def get_lobby_messages(db: Session, user: User, lobby_id: int) -> list[LobbyMessage]:
    require_lobby_member(db, lobby_id, user.id)

    return (
        db.query(LobbyMessage)
        .options(joinedload(LobbyMessage.sender))
        .filter(LobbyMessage.lobby_id == lobby_id)
        .order_by(LobbyMessage.created_at.desc(), LobbyMessage.id.desc())
        .limit(MAX_MESSAGE_HISTORY)
        .all()
    )[::-1]


def get_user_lobby_membership(db: Session, user_id: int,) -> LobbyMember | None:
    return (
            db.query(LobbyMember)
            .filter(LobbyMember.user_id == user_id)
            .first()
        )


def send_lobby_message(db: Session, user: User, lobby_id: int, content: str) -> LobbyMessage:
    require_lobby_member(db, lobby_id, user.id)

    message = LobbyMessage(
        lobby_id=lobby_id,
        # Set via the relationship (not sender_id=user.id) so message.sender
        # is already populated from the User we have in memory, instead of
        # a lazy-loaded query when the response/notification serialize it.
        sender=user,
        content=content,
    )

    db.add(message)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()

        # Most likely cause: the lobby was closed between the membership
        # check above and this commit, so the FK to lobby_id no longer
        # resolves -- report that specifically (raises LOBBY_NOT_FOUND).
        get_lobby_or_404(db, lobby_id)

        # The lobby still exists, so it wasn't that -- an unexpected
        # constraint failure with no more specific code to report.
        raise conflict("Could not send message.", code=ErrorCode.LOBBY_MESSAGE_SEND_FAILED)

    db.refresh(message)

    return message


def _check_invite_cooldown(user_id: int, friend_id: int, invitation_id: str) -> None:
    # Keyed by the inviter (not the lobby) so cycling through fresh lobbies
    # can't be used to bypass the cooldown for the same sender/friend pair.
    # Check-then-set happens under the lock so two concurrent requests for
    # the same pair can't both observe "not on cooldown" before either
    # records it -- route handlers are sync `def`s, so this really can race
    # across threadpool threads.
    now = utc_now()
    key = (user_id, friend_id)

    with _recent_invites_lock:
        # Opportunistic cleanup so this dict doesn't grow unboundedly. Uses
        # pop(..., None) instead of del since the lock makes a genuine
        # double-delete impossible anyway, but pop stays safe either way.
        for stale_key, (sent_at, _) in list(_recent_invites.items()):
            if now - sent_at >= INVITE_COOLDOWN:
                _recent_invites.pop(stale_key, None)

        if key in _recent_invites:
            raise conflict("You already invited this friend recently.", code=ErrorCode.INVITE_ALREADY_SENT)

        _recent_invites[key] = (now, invitation_id)


def release_invite_cooldown(user_id: int, friend_id: int, invitation_id: str) -> None:
    # Release only the reservation belonging to this invitation, either when
    # sending fails or when the recipient successfully consumes it. An older
    # invitation can still be valid after its cooldown has expired, so it
    # must not clear a newer invitation's reservation for the same pair.
    with _recent_invites_lock:
        key = (user_id, friend_id)
        reservation = _recent_invites.get(key)

        if reservation is not None and reservation[1] == invitation_id:
            _recent_invites.pop(key, None)


def _check_invite_rate_limit(user_id: int) -> datetime:
    # Global per-sender throttle, independent of which friend is being
    # invited -- caps how many invites (to any mix of friends) a user can
    # send in a rolling window, since _check_invite_cooldown alone only
    # stops repeat invites to the *same* friend.
    with _recent_invites_lock:
        # now is computed *inside* the lock (unlike the cooldown check,
        # where a single dict-value overwrite makes ordering irrelevant) --
        # this dict relies on each user's list staying sorted ascending so
        # the sweep below can early-exit at the first non-stale entry.
        # Computing now before acquiring the lock would let append order
        # (decided by lock-acquisition order) diverge from timestamp order
        # under concurrent calls, silently breaking that assumption.
        now = utc_now()
        cutoff = now - INVITE_RATE_LIMIT_WINDOW

        # Opportunistic cleanup across *all* users, not just this one --
        # mirrors _check_invite_cooldown's sweep. Pruning only user_id's own
        # entry would leave a stale, never-visited list behind forever for
        # any user who sends a few invites and then stops calling this at
        # all, since nothing else would ever revisit their key to prune it.
        # This is still lazy cleanup, not a hard bound: an inactive user's
        # empty/stale entry lingers until *some* invite request (from any
        # user) triggers the next sweep, not on a fixed schedule. Fine for
        # the same reason the rest of this dict's tradeoffs are (see the
        # module-level comment above) -- no TTL/background sweep for what's
        # ultimately a best-effort spam guard.
        for stale_user_id, stale_times in list(_invite_send_times.items()):
            while stale_times and stale_times[0] < cutoff:
                stale_times.pop(0)

            if not stale_times:
                _invite_send_times.pop(stale_user_id, None)

        times = _invite_send_times.setdefault(user_id, [])

        if len(times) >= INVITE_RATE_LIMIT_MAX:
            raise conflict(
                "You're sending invites too quickly. Try again shortly.",
                code=ErrorCode.INVITE_RATE_LIMIT_EXCEEDED,
            )

        times.append(now)

    return now


def release_invite_rate_limit(user_id: int, sent_at: datetime) -> None:
    # Mirrors release_invite_cooldown: an invite reserved here but that
    # failed for some other reason (friendship not found, transient error)
    # shouldn't cost the sender a slot in their rate-limit window. Removes
    # the exact timestamp this call reserved rather than popping blindly, so
    # a concurrent invite from the same user in between isn't dropped.
    with _recent_invites_lock:
        times = _invite_send_times.get(user_id)

        if times:
            try:
                times.remove(sent_at)
            except ValueError:
                pass


def invite_friend_to_lobby(db: Session, user: User, lobby_id: int, friend_id: int) -> tuple[Lobby, LobbyInvitation]:
    lobby = get_lobby_or_404(db, lobby_id)

    # Invitations are persisted so their authorization can be checked when
    # the recipient accepts. They do not alter lobby membership.
    if get_member(db, lobby_id, user.id) is None:
        raise forbidden("You are not a member of this lobby.", code=ErrorCode.NOT_LOBBY_MEMBER)

    _reject_if_in_game(lobby_id, "You cannot invite friends during a game.")

    if friend_id == user.id:
        raise bad_request("You cannot invite yourself.", code=ErrorCode.CANNOT_INVITE_SELF)

    member_ids = {
        member_id
        for (member_id,) in db.query(LobbyMember.user_id).filter(LobbyMember.lobby_id == lobby_id).all()
    }

    if friend_id in member_ids:
        raise conflict("This friend is already in the lobby.", code=ErrorCode.ALREADY_LOBBY_MEMBER)

    if len(member_ids) >= MAX_MEMBERS:
        raise conflict("This lobby is full.", code=ErrorCode.LOBBY_FULL)

    inviter_id = user.id
    invitation_id = secrets.token_urlsafe(32)
    rate_limit_sent_at = _check_invite_rate_limit(inviter_id)

    try:
        _check_invite_cooldown(user.id, friend_id, invitation_id)
    except Exception:
        release_invite_rate_limit(user.id, rate_limit_sent_at)
        raise

    try:
        friendship = get_friendship(db, user.id, friend_id)
    except Exception:
        # Release on ANY failure here, not just a clean "not found" -- a
        # transient DB error shouldn't cost the sender a real retry window
        # for an invite that was never actually sent.
        release_invite_cooldown(user.id, friend_id, invitation_id)
        release_invite_rate_limit(user.id, rate_limit_sent_at)
        raise

    if friendship is None:
        release_invite_cooldown(user.id, friend_id, invitation_id)
        release_invite_rate_limit(user.id, rate_limit_sent_at)
        raise not_found("Friendship not found.", code=ErrorCode.FRIENDSHIP_NOT_FOUND)

    now = utc_now()
    invitation = LobbyInvitation(
        id=invitation_id,
        lobby_id=lobby_id,
        inviter_id=user.id,
        recipient_id=friend_id,
        expires_at=now + INVITE_VALIDITY,
    )
    try:
        # Opportunistically remove expired/used records. No background job
        # is needed for this short-lived authorization state.
        db.query(LobbyInvitation).filter(
            LobbyInvitation.expires_at <= now
        ).delete(synchronize_session=False)
        db.add(invitation)
        db.commit()
    except Exception as error:
        db.rollback()
        release_invite_cooldown(inviter_id, friend_id, invitation_id)
        release_invite_rate_limit(inviter_id, rate_limit_sent_at)
        # Do not mask other integrity failures as a missing recipient.
        if isinstance(error, IntegrityError) and db.query(User.id).filter(User.id == friend_id).first() is None:
            raise not_found("User not found.", code=ErrorCode.USER_NOT_FOUND) from None
        raise
    return lobby, invitation


def _register_game_session(user: User, lobby_id: int, session: GameSession) -> list[int]:
    with SessionLocal() as db:
        # Locks the lobby row in the same manner as join, leave and switch do
        lobby = db.query(Lobby).filter(Lobby.id == lobby_id).with_for_update().first()

        if lobby is None:
            raise not_found("Lobby not found.", code=ErrorCode.LOBBY_NOT_FOUND)

        if lobby_id in _active_lobbies:
            raise forbidden("Lobby already runs a game session.", code=ErrorCode.LOBBY_ALREADY_RUNS_GAME_SESSION)

        host = get_member(db, lobby_id, user.id)
        if host is None:
            raise forbidden("You are not a member of this lobby.", code=ErrorCode.NOT_LOBBY_MEMBER)

        if host.role != HOST:
            raise forbidden("You are not the host of this lobby.", code=ErrorCode.NOT_LOBBY_HOST)

        user_ids = get_other_member_ids(db, lobby_id, user.id)
        if not user_ids:
            raise forbidden("You cannot host the game alone.", code=ErrorCode.LOBBY_MISSING_PLAYERS)

        user_ids.append(host.user_id)

        session.allowed_user_list = set(user_ids)
        session.game.host_user_id = host.user_id
        _active_lobbies[lobby_id] = session
        # Nothing was changed: committing only releases the lock
        db.commit()
        return user_ids


async def start_game_session(user: User, lobby_id: int, on_ended: Callable[[], Awaitable[None]], ops_mask: int) -> tuple[list[int], GameSession]:
    game_session = game_session_manager.create(set(), ops_mask)

    try:
        user_ids = await asyncio.to_thread(_register_game_session, user, lobby_id, game_session)
    except Exception:
        if _active_lobbies.get(lobby_id) is game_session:
            del _active_lobbies[lobby_id]
        await game_session_manager.remove_session(game_session.id)
        raise

    async def on_removed() -> None:
        if _active_lobbies.get(lobby_id) is game_session:
            del _active_lobbies[lobby_id]
        await on_ended()

    game_session.on_removed = on_removed
    return (user_ids, game_session)


def to_lobby_response(lobby: Lobby) -> LobbyResponse:
    response = LobbyResponse.model_validate(lobby)
    response.in_game = lobby.id in _active_lobbies
    return response


def load_lobby(lobby_id: int) -> Lobby | None:
    with SessionLocal() as db:
        return get_lobby_by_id(db, lobby_id)


def get_running_game_session_id(db: Session, user: User, lobby_id: int) -> str:
    require_lobby_member(db, lobby_id, user.id)
    session = _active_lobbies.get(lobby_id)
    if session is None:
        raise not_found("This lobby has no running game.", code=ErrorCode.LOBBY_NOT_IN_GAME)
    return session.id


def _reject_if_in_game(lobby_id: int, message: str) -> None:
    if lobby_id in _active_lobbies:
        raise conflict(message, code=ErrorCode.LOBBY_IN_GAME)


async def _leave_lobby_game_session(lobby_id: int, user_id: int) -> None:
    session = _active_lobbies.get(lobby_id)
    if session is not None:
        await session.remove_player(user_id)


def leave_lobby_game_session(lobby_id: int, user_id: int) -> None:
    # Sync-callable from non-async route handlers, like ConnectionManager.notify().
    # Best-effort: the lobby change is already committed, so a failure here
    # must not turn the request into a 500.
    try:
        anyio.from_thread.run(_leave_lobby_game_session, lobby_id, user_id)
    except Exception:
        logger.warning("Failed to remove user %s from the game of lobby %s", user_id, lobby_id, exc_info=True)
