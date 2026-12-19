import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import WebSocket

from app.game import game_session, session_connection_manager
from app.game.game_session import GameSession, JoinStatus, SessionState
from app.schemas.game import Action, ActionType, Direction, PlayerAction


@pytest.mark.parametrize("waiting_ticks", [0, 200], ids=["immediate-join", "delayed-join"])
def test_player_actions_remain_processable_after_waiting(monkeypatch, waiting_ticks):
    """Model the current client's 20 actions/sec without real-time sleeps.

    The session may run or wait before the guest joins. The invariant is
    that the host can still submit actions after a delayed guest joins.
    """

    async def scenario():
        host, guest = 1, 2
        now = 0.0
        monkeypatch.setattr(game_session, "monotonic", lambda: now)
        monkeypatch.setattr(session_connection_manager, "monotonic", lambda: now)
        session = GameSession("test-session", {host, guest})
        # Same initial state as start(), but drive the real loop ourselves.
        session.state = SessionState.WAITING_FOR_PLAYERS
        host_socket = AsyncMock(spec=WebSocket)
        guest_socket = AsyncMock(spec=WebSocket)
        assert await session.join(host, host_socket) is JoinStatus.GAME_JOINED
        assert session.connection_manager.count() == 1

        sent = {host: 0, guest: 0}
        steps = 0

        def send_action(user_id):
            sent[user_id] += 1
            session.enqueue_player_action(
                user_id,
                PlayerAction(
                    type="game.player.action",
                    game_id=session.id,
                    sequence=sent[user_id],
                    action=Action(type=ActionType.NONE, direction=Direction(0), card=0),
                ),
            )

        async def join_guest():
            assert await session.join(guest, guest_socket) is JoinStatus.GAME_JOINED
            assert session.state is SessionState.RUNNING

        if waiting_ticks == 0:
            await join_guest()

        async def fake_sleep(delay):  # matches asyncio.sleep(delay=...)
            nonlocal now, steps
            await asyncio.sleep(0) # let the per-connection sender tasks send the pushed snapshots
            steps += 1
            now = steps / 20
            # The frontend begins sending only after receiving its first snapshot.
            if host_socket.send_json.await_count:
                send_action(host)
            if guest_socket.send_json.await_count:
                send_action(guest)
            if waiting_ticks and steps == waiting_ticks + 1:
                assert session.connection_manager.count() == 1
                host_socket.send_json.assert_awaited()
                assert sent[host] >= waiting_ticks - 2
                await join_guest()
            if steps >= waiting_ticks + 202:
                session.state = SessionState.SESSION_OVER

        # Replace only the game-loop sleep, not asyncio globally. Real websocket
        # connection management, snapshot broadcast and simulation still run.
        monkeypatch.setattr(game_session, "asyncio", SimpleNamespace(sleep=fake_sleep))
        await session.game_loop()

        host_ack = session.game.players[host].sequence
        guest_ack = session.game.players[guest].sequence
        assert guest_ack > 100, "Control: the second player should be able to play"
        assert host_ack > waiting_ticks, (
            f"Host actions stopped progressing: sent={sent[host]}, "
            f"ack={host_ack}, queue={len(session.game.player_actions.get(host, ()))}, "
            f"guest_ack={guest_ack}, waited_ticks={waiting_ticks}"
        )
        assert sent[host] - host_ack <= 5, (
            f"Host action backlog did not recover: sent={sent[host]}, ack={host_ack}"
        )

    asyncio.run(scenario())
