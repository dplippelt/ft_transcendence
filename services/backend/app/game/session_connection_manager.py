import asyncio
import logging
from time import monotonic
from typing import Any

from fastapi import WebSocket, status

from app.schemas.game import GameSnapshot

CLIENT_TIMEOUT = 10.0
EMPTY_SESSION = 0
SEND_TIMEOUT = 0.1

logger = logging.getLogger(__name__)


class Connection:
    def __init__(self, user_id: int, websocket: WebSocket, last_seen: float) -> None:
        self.user_id: int = user_id
        self.websocket: WebSocket = websocket
        self.last_seen: float = last_seen
        self.failed: bool = False
        self._latest: dict[str, Any] | None = None
        self._ready: asyncio.Event = asyncio.Event()
        self._sender: asyncio.Task[None] = asyncio.create_task(self._send_loop())

    def is_timed_out(self):
        return monotonic() - self.last_seen > CLIENT_TIMEOUT

    def update_last_seen(self):
        self.last_seen = monotonic()

    def push_snapshot(self, snapshot: GameSnapshot) -> None:
        self._latest = snapshot.model_dump(mode="json")
        self._ready.set()

    async def _send_loop(self) -> None:
        try:
            while True:
                await self._ready.wait()
                self._ready.clear()
                data, self._latest = self._latest, None
                if data is None:
                    continue
                await asyncio.wait_for(self.websocket.send_json(data), timeout=SEND_TIMEOUT)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception(f"Failed to send snapshot to {self.user_id}")
            self.failed = True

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
        if previous is None:
            return True

        previous.stop()
        try:
            await previous.websocket.close(
                code=status.WS_1000_NORMAL_CLOSURE, reason="new connection is made"
            )
        except Exception:
            logger.exception(f"Failed to close previous websocket from {user_id}")
        return True

    def remove_connection(self, user_id: int, websocket: WebSocket) -> None:
        if not self.is_user_connected(user_id, websocket):
            return
        self.connections[user_id].stop()
        del self.connections[user_id]

    async def close_connection(
        self, user_id: int, websocket: WebSocket | None = None, code: int = status.WS_1013_TRY_AGAIN_LATER, reason: str = "connection time out"
    ) -> None:
        connection = self.connections.get(user_id)
        if connection is None:
            return

        if websocket is not None and websocket is not connection.websocket:
            return

        # Remove first: while close() is awaited, the connection must no longer look connected
        self.connections[user_id].stop()
        del self.connections[user_id]

        try:
            await connection.websocket.close(
                code=code, reason=reason
            )
        except Exception:
            logger.exception(f"Failed to close websocket from {user_id}")

    async def drop_connections(self, reason: str) -> None:
        for connection in self.connections.values():
            connection.stop()
            try:
                await connection.websocket.close(code=status.WS_1000_NORMAL_CLOSURE, reason=reason)
            except Exception:
                logger.exception(f"Failed to drop websocket from {connection.user_id}")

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

    async def time_out_inactive_users(self) -> list[int]:
        timed_out_users = []
        user_ids = list(self.connections.keys())
        for user_id in user_ids:
            if self.connections[user_id].is_timed_out():
                await self.close_connection(user_id)
                timed_out_users.append(user_id)

        return timed_out_users

    def count(self) -> int:
        return len(self.connections)

    def is_empty(self) -> bool:
        return len(self.connections) == EMPTY_SESSION
