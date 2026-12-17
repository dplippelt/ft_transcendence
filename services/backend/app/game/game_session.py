import asyncio
import logging
from asyncio.exceptions import CancelledError
from collections.abc import Awaitable, Callable
from enum import Enum, StrEnum, auto
from time import monotonic

from fastapi import WebSocket, status

from app.schemas.game import GameSnapshot, PlayerAction

from .game_simulation import GameSimulation
from .session_connection_manager import Connection, SessionConnectionManager

SESSION_TIMEOUT = 140.0

logger = logging.getLogger(__name__)


class SessionState(Enum):
    INITIALIZE = auto()
    WAITING_FOR_PLAYERS = auto()
    RUNNING = auto()
    SESSION_OVER = auto()


class JoinStatus(StrEnum):
    GAME_JOINED = "Game joined"
    GAME_FULL = "Game is full"
    GAME_NOT_JOINED = "Game not joined"
    GAME_NOT_FOUND = "Game not found"
    GAME_FAILED_TO_CONNECT = "Game failed to accept connection"


class GameSession:
    def __init__(
        self,
        id: str,
        allowed_user_list: set[int] | None = None,
    ):
        self.id: str = id
        self.connection_manager: SessionConnectionManager = SessionConnectionManager()
        self.allowed_user_list: set[int] | None = allowed_user_list
        self.game: GameSimulation = GameSimulation(self.id)
        self.state: SessionState = SessionState.INITIALIZE
        self.task: asyncio.Task[None] | None = None
        self.lock: asyncio.Lock = asyncio.Lock()
        self.time_since_last_action: float = monotonic()
        self.on_removed: Callable[[], Awaitable[None]] | None = None
        self._callback_tasks: set[asyncio.Task[None]] = set()

    def start(self):
        if self.task:
            return

        self.task = asyncio.create_task(self.game_loop())
        self.task.add_done_callback(self.task_ended)
        self.state = SessionState.WAITING_FOR_PLAYERS

    async def stop(self):
        if self.task and self.task.cancel():
            try:
                await self.task
            except CancelledError:
                pass
        self.task = None

        async with self.lock:
            await self.connection_manager.drop_connections("Game session has stopped")

    # TODO: Support spectators
    async def join(self, user_id: int, socket: WebSocket) -> JoinStatus:
        async with self.lock:
            if self.is_over():
                return JoinStatus.GAME_NOT_FOUND

            if self.allowed_user_list is not None and user_id not in self.allowed_user_list:
                return JoinStatus.GAME_NOT_JOINED

            is_connected: bool = await self.connection_manager.accept_connection(user_id, socket)
            if not is_connected:
                return JoinStatus.GAME_FAILED_TO_CONNECT

            self.game.connect_player(user_id)
            self.update_time_since_action(user_id)

            if self.state is SessionState.WAITING_FOR_PLAYERS:
                self.state = SessionState.RUNNING

        return JoinStatus.GAME_JOINED

    async def leave(self, user_id: int, websocket: WebSocket) -> None:
        async with self.lock:
            self.connection_manager.remove_connection(user_id, websocket)

            if not self.connection_manager.is_user_connected(user_id):
                self.game.disconnect_player(user_id)

            self._wait_for_players_if_empty()

    async def remove_player(self, user_id: int) -> None:
        async with self.lock:
            if self.allowed_user_list is not None:
                self.allowed_user_list.discard(user_id)
            await self.connection_manager.close_connection(user_id, code=status.WS_1000_NORMAL_CLOSURE, reason="Left the game")
            self.game.remove_player(user_id)

            self._wait_for_players_if_empty()

    def websocket_connected(self, user_id: int, websocket: WebSocket) -> bool:
        return self.connection_manager.is_user_connected(user_id, websocket)

    async def broadcast(self) -> None:
        async with self.lock:
            connected_users = self.connection_manager.get_user_connections()

        failed_deliveries: list[Connection] = []
        for user in connected_users:
            if user.user_id not in self.game.players:
                continue # removed (left the lobby) while broadcasting
            delivered = await user.send_snapshot(self.game.get_snapshot(user.user_id))
            if not delivered:
                failed_deliveries.append(user)

        if not failed_deliveries:
            return

        async with self.lock:
            for user in failed_deliveries:
                await self.connection_manager.close_connection(
                    user.user_id, user.websocket
                )
                if not self.connection_manager.is_user_connected(user.user_id):
                    self.game.disconnect_player(user.user_id)

            self._wait_for_players_if_empty()

    async def check_user_activity(self):
        async with self.lock:
            timed_out_users = await self.connection_manager.time_out_inactive_users()
            for user_id in timed_out_users:
                self.game.disconnect_player(user_id)

            self._wait_for_players_if_empty()

    async def game_loop(self):
        # [To Jose] The elapsed real time is accumulated, and as many fixed ticks are run as that
        # time requires (the same approach as the client's MultiGameManagerScene).
        # Sleeping only yields to the event loop until the next tick is due: if it
        # oversleeps, the extra time stays in the elapsed_time and is caught up on the
        # next iteration, so the tick rate never drifts below 1 / FIXED_TIME_STEP.
        # (Previously each iteration slept FIXED_TIME_STEP minus the work time; the
        # oversleep of every asyncio.sleep() was lost, the server ticked slightly
        # slower than the clients sent actions, and the action queues kept growing.)
        FIXED_TIME_STEP: float = 1.0 / 20.0
        # Upper bound of ticks run in one loop iteration, to avoid a long burst after a pause
        MAX_TICKS_PER_LOOP = 5
        GAME_OVER_LINGER = 5.0

        elapsed_time = 0.0
        previous = monotonic()
        game_end_at: float | None = None

        while True:
            if self.is_over():
                break
            now = monotonic()
            elapsed_time += now - previous
            previous = now

            await self.check_user_activity()
            ticks = 0
            while elapsed_time >= FIXED_TIME_STEP and ticks < MAX_TICKS_PER_LOOP:
                elapsed_time -= FIXED_TIME_STEP
                ticks += 1
                if self.state == SessionState.RUNNING:
                    self.game.tick(FIXED_TIME_STEP)
            if ticks == MAX_TICKS_PER_LOOP:
                elapsed_time = 0.0

            if ticks > 0:
                await self.broadcast()

            if self.game.is_game_end():
                game_end_at = monotonic() if game_end_at is None else game_end_at
                if monotonic() - game_end_at > GAME_OVER_LINGER:
                    async with self.lock:
                        await self.connection_manager.drop_connections("Game over")
                    break

            await asyncio.sleep(delay=max(0, FIXED_TIME_STEP - elapsed_time))

    def update_time_since_action(self, user_id: int):
        self.time_since_last_action = monotonic()
        self.connection_manager.update_last_seen_of_user(user_id)

    def enqueue_player_action(self, user_id: int, player_action: PlayerAction) -> None:
        self.update_time_since_action(user_id)
        self.game.enqueue_player_action(user_id, player_action)

    def get_snapshot(self, user_id: int) -> GameSnapshot:
        return self.game.get_snapshot(user_id)

    def task_ended(self, task: asyncio.Task[None]):
        try:
            task.result()
        except CancelledError:
            pass
        except Exception:
            logger.exception(f"session {self.id} failed")

        self.state = SessionState.SESSION_OVER

        if task.cancelled() or self.on_removed is None:
            return
        callback = asyncio.create_task(self._notify_removed())
        self._callback_tasks.add(callback)
        callback.add_done_callback(self._callback_tasks.discard)

    def is_over(self) -> bool:
        if (
            self.state == SessionState.WAITING_FOR_PLAYERS
            or self.state == SessionState.INITIALIZE
        ) and (monotonic() - self.time_since_last_action) > SESSION_TIMEOUT:
            return True

        return self.state == SessionState.SESSION_OVER

    def _wait_for_players_if_empty(self) -> None:
        if self.connection_manager.is_empty() and self.state is not SessionState.SESSION_OVER:
            self.state = SessionState.WAITING_FOR_PLAYERS

    async def _notify_removed(self) -> None:
        try:
            await self.on_removed()
        except Exception:
            logger.exception("on_removed callback failed for session %s", self.id)
