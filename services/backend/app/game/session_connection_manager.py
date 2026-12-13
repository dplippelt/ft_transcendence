import asyncio
import logging
from time import monotonic
from typing import Any

from fastapi import WebSocket, status

from app.schemas.game import GameSnapshot

CLIENT_TIMEOUT = 10.0
EMPTY_SESSION = 0
SEND_TIMEOUT = 5.0 # only to detect a dead connection: a slow client no longer blocks the game loop
CLOSE_TIMEOUT = 1.0

logger = logging.getLogger(__name__)


class Connection:
    def __init__(self, user_id: int, websocket: WebSocket, last_seen: float) -> None:
        self.user_id: int = user_id
        self.websocket: WebSocket = websocket
        self.last_seen: float = last_seen
        self.failed: bool = False
        self._latest_data: dict[str, Any] | None = None
        self._close_request: tuple[int, str] | None = None
        self._ready: asyncio.Event = asyncio.Event()
        self._sender: asyncio.Task[None] = asyncio.create_task(self._send_loop())

    def is_timed_out(self):
        return monotonic() - self.last_seen > CLIENT_TIMEOUT

    def update_last_seen(self):
        self.last_seen = monotonic()

    def push_snapshot(self, snapshot: GameSnapshot) -> None:
        if self._close_request is not None:
            return
        self._latest_data = snapshot.model_dump(mode="json")
        self._ready.set()

    def request_close(self, code: int, reason: str) -> None:
        if self._close_request is None:
            self._close_request = (code, reason)
        self._ready.set()

    async def _send_loop(self) -> None:
        try:
            while self._close_request is None:
                await self._ready.wait()
                self._ready.clear()
                data, self._latest_data = self._latest_data, None
                if data is not None and self._close_request is None:
                    await asyncio.wait_for(self.websocket.send_json(data), timeout=SEND_TIMEOUT)
        except Exception:
            logger.exception(f"Failed to send snapshot to {self.user_id}")
            self.failed = True
            self._close_request = (status.WS_1013_TRY_AGAIN_LATER, "server send failed")
        code, reason = self._close_request
        try:
            await asyncio.wait_for(self.websocket.close(code=code, reason=reason), timeout=CLOSE_TIMEOUT)
        except Exception:
            logger.exception(f"Failed to close websocket from {self.user_id}")

    def stop(self) -> None:
        self._sender.cancel()

    def __eq__(self, other: object) -> bool:
        if isinstance(other, Connection):
            return self.websocket == other.websocket
        return self.websocket == other


class SessionConnectionManager:
    def __init__(self):
        self.connections: dict[int, Connection] = {}

    async def accept_connection(self, user_id: int, websocket: WebSocket) -> bool:
        previous = self.connections.get(user_id)

        try:
            await websocket.accept()
        except Exception:
            logger.exception(f"Failed to accept websocket connection from {user_id}")
            return False

        self.connections[user_id] = Connection(user_id, websocket, monotonic())

        if previous is not None:
            previous.request_close(status.WS_1000_NORMAL_CLOSURE, "new connection is made")

        return True

    def remove_connection(self, user_id: int, websocket: WebSocket) -> None:
        if not self.is_user_connected(user_id, websocket):
            return
        self.connections[user_id].stop()
        del self.connections[user_id]

    def close_connection(
        self, user_id: int, websocket: WebSocket | None = None, code: int = status.WS_1013_TRY_AGAIN_LATER, reason: str = "connection time out"
    ) -> None:
        connection = self.connections.get(user_id)
        if connection is None:
            return

        if websocket is not None and websocket is not connection.websocket:
            return

        # Remove first: while close() is awaited, the connection must no longer look connected
        del self.connections[user_id]

        connection.request_close(code, reason)

    def drop_connections(self, reason: str) -> None:
        for connection in self.connections.values():
            connection.request_close(status.WS_1000_NORMAL_CLOSURE, reason)

        self.connections.clear()

    def get_user_connections(self) -> list[Connection]:
        return list(self.connections.values())

    def is_user_connected(
        self, user_id: int, websocket: WebSocket | None = None
    ) -> bool:
        if user_id in self.connections:
            return websocket is None or self.connections[user_id].websocket == websocket

        return False

    def update_last_seen_of_user(self, user_id: int) -> None:
        if not user_id in self.connections:
            return
        self.connections[user_id].update_last_seen()

    def time_out_inactive_users(self) -> list[int]:
        timed_out_users = []
        user_ids = list(self.connections.keys())
        for user_id in user_ids:
            if self.connections[user_id].is_timed_out():
                self.close_connection(user_id)
                timed_out_users.append(user_id)

        return timed_out_users

    def count(self) -> int:
        return len(self.connections)

    def is_empty(self) -> bool:
        return len(self.connections) == EMPTY_SESSION
