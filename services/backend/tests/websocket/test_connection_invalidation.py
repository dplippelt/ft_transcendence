import asyncio
from unittest.mock import AsyncMock, call

import anyio

from app.core.websocket_manager import SESSION_INVALIDATED_CLOSE_CODE, ConnectionManager


def test_invalidation_closes_all_tabs_and_preserves_other_users():
    async def exercise():
        presence = AsyncMock()
        manager = ConnectionManager(on_presence_changed=presence)
        first, second, unrelated = AsyncMock(), AsyncMock(), AsyncMock()
        await manager.connect(42, first)
        await manager.connect(42, second)
        await manager.connect(43, unrelated)
        await asyncio.sleep(0)
        presence.reset_mock()

        # Real sync-to-async bridge used by the account deletion workflow.
        await anyio.to_thread.run_sync(manager.invalidate_user_connections, 42)
        await asyncio.sleep(0)
        expected = call(code=SESSION_INVALIDATED_CLOSE_CODE, reason="Session invalidated")
        assert first.close.await_args_list == [expected]
        assert second.close.await_args_list == [expected]
        unrelated.close.assert_not_awaited()
        assert not manager.is_online(42)
        assert manager.is_online(43)
        presence.assert_awaited_once_with(manager, 42)

        # The receive loops may still finish after server-initiated closure.
        manager.disconnect(42, first)
        manager.disconnect(42, second)
        await manager.close_user_connections(42)
        await asyncio.sleep(0)
        presence.assert_awaited_once_with(manager, 42)
        assert not await manager.send_to_user(42, {"type": "test"})
        assert await manager.send_to_user(43, {"type": "test"})

    asyncio.run(exercise())


def test_failed_socket_close_does_not_prevent_closing_other_tabs():
    async def exercise():
        manager = ConnectionManager()
        broken, healthy = AsyncMock(), AsyncMock()
        broken.close.side_effect = RuntimeError("Already disconnected")
        await manager.connect(42, broken)
        await manager.connect(42, healthy)

        await manager.close_user_connections(42)

        broken.close.assert_awaited_once()
        healthy.close.assert_awaited_once_with(
            code=SESSION_INVALIDATED_CLOSE_CODE, reason="Session invalidated",
        )
        assert not manager.is_online(42)

    asyncio.run(exercise())


def test_in_flight_failed_send_does_not_replace_terminal_close():
    async def exercise():
        manager = ConnectionManager()
        socket = AsyncMock()
        started = asyncio.Event()
        finish_send = asyncio.Event()

        async def fail_send(_payload):
            started.set()
            await finish_send.wait()
            raise RuntimeError("Socket closed during send")

        socket.send_json.side_effect = fail_send
        await manager.connect(42, socket)
        pending_send = asyncio.create_task(manager.send_to_user(42, {"type": "test"}))
        await started.wait()
        await manager.close_user_connections(42)
        finish_send.set()
        assert not await pending_send
        socket.close.assert_awaited_once_with(
            code=SESSION_INVALIDATED_CLOSE_CODE, reason="Session invalidated",
        )

    asyncio.run(exercise())
