import asyncio

from fastapi import APIRouter, status

from app.api.dependencies import CompletedUser, DbSession
from app.core.exceptions import ErrorCode, not_found
from app.schemas.identifiers import ResourceId
from app.schemas.lobby import (
    LobbyCreate,
    LobbyGameResponse,
    LobbyInviteCreate,
    LobbyInviteResponse,
    LobbyMessageCreate,
    LobbyMessageResponse,
    LobbyResponse,
    LobbyStartGameRequest,
    LobbySwitchRequest,
)
from app.services.lobby_notification_service import (
    notify_game_start,
    notify_invite,
    notify_lobby_closed,
    notify_lobby_game_state,
    notify_lobby_updated,
    notify_lobby_updated_in_async,
    notify_other_members,
)
from app.services.lobby_service import (
    close_lobby,
    create_lobby,
    get_lobby_by_id,
    get_lobby_messages,
    get_running_game_session_id,
    invite_friend_to_lobby,
    join_lobby,
    leave_lobby,
    leave_lobby_game_session,
    list_lobbies,
    load_lobby,
    send_lobby_message,
    start_game_session,
    switch_lobby,
    to_lobby_response,
)

router = APIRouter()


@router.get("", response_model=list[LobbyResponse])
def get_lobbies(current_user: CompletedUser, db: DbSession):
    lobbies = list_lobbies(db)
    return [to_lobby_response(lobby) for lobby in lobbies]


@router.post("", response_model=LobbyResponse, status_code=status.HTTP_201_CREATED)
def post_lobby(lobby_data: LobbyCreate, current_user: CompletedUser, db: DbSession):
    lobby = create_lobby(db, current_user, lobby_data.name)
    notify_lobby_updated(lobby)
    return to_lobby_response(lobby)


@router.get("/{lobby_id}", response_model=LobbyResponse)
def get_lobby(lobby_id: ResourceId, current_user: CompletedUser, db: DbSession):
    lobby = get_lobby_by_id(db, lobby_id)

    if lobby is None:
        raise not_found("Lobby not found", code=ErrorCode.LOBBY_NOT_FOUND)

    return to_lobby_response(lobby)


# All authenticated viewers (including people browsing) get the updated listing.
@router.post("/{lobby_id}/join", response_model=LobbyResponse)
def join(lobby_id: ResourceId, current_user: CompletedUser, db: DbSession):
    lobby = join_lobby(db, current_user, lobby_id)
    notify_lobby_updated(lobby)
    return to_lobby_response(lobby)


# Only invitation acceptance uses switching. Ordinary joins still enforce
# one-lobby-per-player; this endpoint transitions memberships atomically.
@router.post("/{lobby_id}/switch", response_model=LobbyResponse)
def switch(lobby_id: ResourceId, switch_data: LobbySwitchRequest, current_user: CompletedUser, db: DbSession):
    result = switch_lobby(
        db, current_user, lobby_id,
        invitation_id=switch_data.invitation_id,
        confirmed=switch_data.confirmed,
    )
    if result.changed:
        if result.previous_lobby_id is not None:
            leave_lobby_game_session(result.previous_lobby_id, current_user.id)
            previous = get_lobby_by_id(db, result.previous_lobby_id)
            if previous is None:
                notify_lobby_closed(result.previous_lobby_id)
            else:
                notify_lobby_updated(previous)
        notify_lobby_updated(result.lobby)
    return to_lobby_response(result.lobby)


# The public broadcast includes the departing user's other tabs too.
@router.post("/{lobby_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave(lobby_id: ResourceId, current_user: CompletedUser, db: DbSession):
    leave_lobby(db, current_user, lobby_id,)
    leave_lobby_game_session(lobby_id, current_user.id)
    lobby = get_lobby_by_id(db, lobby_id,)
    if lobby is None:
        notify_lobby_closed(lobby_id)
        return
    notify_lobby_updated(lobby)



@router.delete("/{lobby_id}", status_code=status.HTTP_204_NO_CONTENT)
def close(lobby_id: ResourceId, current_user: CompletedUser, db: DbSession):
    close_lobby(db, current_user, lobby_id)
    leave_lobby_game_session(lobby_id, current_user.id)
    notify_lobby_closed(lobby_id)



@router.get("/{lobby_id}/messages", response_model=list[LobbyMessageResponse])
def get_messages(lobby_id: ResourceId, current_user: CompletedUser, db: DbSession):
    return get_lobby_messages(db, current_user, lobby_id)


@router.post("/{lobby_id}/messages", response_model=LobbyMessageResponse, status_code=status.HTTP_201_CREATED)
def post_message(
    lobby_id: ResourceId,
    message_data: LobbyMessageCreate,
    current_user: CompletedUser,
    db: DbSession,
):
    message = send_lobby_message(db, current_user, lobby_id, message_data.content)

    notify_other_members(db, lobby_id, current_user.id, message)

    return message


@router.post("/{lobby_id}/invite", response_model=LobbyInviteResponse)
def invite(
    lobby_id: ResourceId,
    invite_data: LobbyInviteCreate,
    current_user: CompletedUser,
    db: DbSession,
):
    lobby, invitation = invite_friend_to_lobby(db, current_user, lobby_id, invite_data.friend_id)

    # The cooldown stays reserved even when nothing was delivered (friend
    # just not connected right now, the common case) -- releasing it here
    # made the spam guard a no-op for most real invites, since most friends
    # aren't actively connected at the moment they're invited.
    delivered = notify_invite(invite_data.friend_id, lobby, current_user, invitation.id)

    return LobbyInviteResponse(delivered=delivered)


@router.post("/{lobby_id}/start", response_model=LobbyGameResponse, status_code=status.HTTP_201_CREATED)
async def start_game(lobby_id: ResourceId, body: LobbyStartGameRequest, current_user: CompletedUser):
    async def on_ended():
        await notify_lobby_game_state(lobby_id)

    user_ids, game_session = await start_game_session(current_user, lobby_id, on_ended, body.ops_mask)

    await notify_game_start(user_ids, lobby_id, game_session)

    lobby = await asyncio.to_thread(load_lobby, lobby_id)
    if lobby is not None:
        await notify_lobby_updated_in_async(lobby)

    return LobbyGameResponse(game_session_id=game_session.id)


@router.get("/{lobby_id}/game", response_model=LobbyGameResponse)
def get_game(lobby_id: ResourceId, current_user: CompletedUser, db: DbSession):
    return LobbyGameResponse(game_session_id=get_running_game_session_id(db=db, user=current_user, lobby_id=lobby_id))
