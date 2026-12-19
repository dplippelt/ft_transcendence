from collections import deque
from uuid import uuid4

from app.game.combat.combat_manager import TICKS_PER_SECOND, CombatManager, EnemyLevel
from app.game.game_scene.game_scene import GameScene
from app.schemas.combat import CombatPlayerStatus, CombatResult
from app.schemas.game import (
    Action,
    ActionType,
    GameSnapshot,
    GameState,
    Player,
    PlayerAction,
    PlayerRole,
    PlayerState,
)

FINISHED_COMBAT_TICKS = 1 * TICKS_PER_SECOND # Keep a finished combat in the snapshot for a while, so the client sees combat_end.
MAX_INPUT_BACKLOG = 3 # actions allowed to wait in the queue


class GameSimulation:
    def __init__(self, game_id: str, ops_mask: int | None = None, total_level: int = 2):
        self.game_id: str = game_id
        self.tick_id: int = 0
        self.game_state: GameState = GameState.PAUSED

        self.level: int = 1
        self.total_level = total_level
        self.game_scene = GameScene()
        self.players: dict[int, Player] = {}
        self.host_user_id: int | None = None  # the host plays the knight, everyone else the soldier
        self.player_actions: dict[int, deque[PlayerAction]] = {}

        self.combats: dict[int, CombatManager] = {}  # key: user_id
        self._combat_finished_at: dict[int, int] = {}
        self.ops_mask: int | None = ops_mask

    def tick(self, delta_time: float) -> None:
        if self.is_game_end():
            return

        self.tick_id += 1

        # 1. one action per player per tick
        for user_id, player in self.players.items():
            queue = self.player_actions.get(user_id)
            if not queue:
                continue
            while len(queue) > MAX_INPUT_BACKLOG and queue[0].action.type is ActionType.NONE:
                player.sequence = queue.popleft().sequence
            player_action = queue.popleft()
            self._apply_action(user_id, player_action.action)
            player.sequence = player_action.sequence

        self.game_scene.update(delta_time)
        self._check_level_completed()
        self._game_player_update()

        # 3. time-driven
        for combat in self.combats.values():
            combat.update(self.tick_id)

        # 4. finished combats: copy hp/mp back, remove after a grace period
        self._clean_up_combats()
        self._check_game_over()

    def _apply_action(self, user_id: int, action: Action):
        combat = self.combats.get(user_id)
        match action.type:
            case ActionType.PLAY_CARDS if combat:
                combat.play_cards(action.cards, self.tick_id)
            case ActionType.DRAW_CARD if combat:
                combat.redraw(self.tick_id)
            case ActionType.MOVE if combat is None:
                self.game_scene.set_player_input(
                    self.players[user_id].player_id, action.direction
                )
            # case ActionType.LEAVE:
            case _:
                pass

    def _start_combat(self, user_id: int, enemy_id: int) -> None:
        player = self.players[user_id]
        combat = CombatManager(
            combat_id=str(uuid4()),
            player_id=player.player_id,
            enemy_id=enemy_id,
            player=CombatPlayerStatus(hp=player.hp, max_hp=player.max_hp, mp=player.mp, max_mp=player.max_mp),
            enemy=EnemyLevel.EASY.value,  # TODO should be from the enemy's level
            ops_mask=self.ops_mask,
        )
        combat.start(self.tick_id)
        self.combats[user_id] = combat
        player.state |= PlayerState.IN_COMBAT

    def _clean_up_combats(self) -> None:
        for user_id, combat in list(self.combats.items()):
            if not combat.is_over():
                continue

            finished_at = self._combat_finished_at.get(user_id)
            if finished_at is None:
                # First tick after the end: apply the result to the player right away
                self._combat_finished_at[user_id] = self.tick_id
                self._finish_combat(user_id, combat)
            elif self.tick_id - finished_at >= FINISHED_COMBAT_TICKS:
                # The client has had time to receive combat_end: drop it from the snapshot
                del self.combats[user_id]
                del self._combat_finished_at[user_id]

    def _finish_combat(self, user_id: int, combat: CombatManager) -> None:
        player = self.players[user_id]
        state = combat.get_state()
        player.hp = state.player.hp
        player.mp = state.player.mp
        player.state &= ~PlayerState.IN_COMBAT
        if state.result is CombatResult.LOSE:
            player.state &= ~PlayerState.ALIVE
            self.game_scene.combat_over(player.player_id, False)
        elif state.result is CombatResult.WIN:
            self.game_scene.combat_over(player.player_id, True)

    def _check_level_completed(self) -> None:
        if not self.game_scene.is_completed() or self.combats:
            return

        if self.level < self.total_level:
            self._next_level()
        else:
            self.game_state = GameState.GAME_WON

    def _next_level(self) -> None:
        new_level = GameScene()
        for player in self.players.values():
            game_player = new_level.create_player()
            player.x = game_player.x
            player.y = game_player.y
            player.player_id = game_player.id
            player.hp = player.max_hp
            player.mp = player.max_mp
            player.state |= PlayerState.ALIVE

        self.game_scene = new_level
        self.level += 1

    def _check_game_over(self) -> None:
        if self.combats:
            return

        for player in self.players.values():
            if player.state & PlayerState.ALIVE:
                return

        self.game_state = GameState.GAME_OVER

    def is_game_end(self) -> bool:
        return self.game_state == GameState.GAME_OVER or self.game_state == GameState.GAME_WON

    def _game_player_update(self):
        for user_id, player in self.players.items():
            if not (player.state & PlayerState.ALIVE):
                continue

            game_player = self.game_scene.get_player_state(player.player_id)
            if game_player is None or game_player.is_alive == False:
                player.state &= ~PlayerState.ALIVE
                continue

            player.x = game_player.x
            player.y = game_player.y

            if (
                not (player.state & PlayerState.IN_COMBAT)
                and user_id not in self.combats
                and game_player.in_combat_with is not None
            ):
                self._start_combat(user_id, game_player.in_combat_with)

    def create_player(self, role: PlayerRole) -> Player:
        game_player = self.game_scene.create_player()
        return Player(
            x=game_player.x,
            y=game_player.y,
            player_id=game_player.id,
            role=role,
            state=PlayerState.ALIVE | PlayerState.CONNECTED,
            sequence=0,
            hp=10,
            max_hp=10,
            mp=10,
            max_mp=10,
        )

    def connect_player(self, user_id: int):
        if user_id not in self.players:
            # A player who disconnects stays in self.players, so they keep their role on reconnect.
            role = PlayerRole.KNIGHT if user_id == self.host_user_id else PlayerRole.SOLDIER
            self.players[user_id] = self.create_player(role)

        player = self.players[user_id]
        player.state |= PlayerState.CONNECTED
        player.sequence = 0
        self.player_actions.pop(user_id, None)

    def disconnect_player(self, user_id: int) -> None:
        if user_id not in self.players:
            return

        self.players[user_id].state &= ~PlayerState.CONNECTED

    def remove_player(self, user_id: int) -> None:
        player = self.players.pop(user_id, None)
        self.player_actions.pop(user_id, None)
        self.combats.pop(user_id, None)
        self._combat_finished_at.pop(user_id, None)

        if player is not None:
            self.game_scene.remove_player(player.player_id)

    def get_players(self) -> list[Player]:
        players: list[Player] = []

        for player in self.players.values():
            if (player.state & PlayerState.ALIVE) == 0 or (player.state & PlayerState.CONNECTED) == 0:
                continue
            players.append(player)

        return players

    def enqueue_player_action(self, user_id: int, player_action: PlayerAction):
        assert user_id in self.players, f"user {user_id} not listed"
        user_player = self.players[user_id]

        # player action sequence continues from the last processed action and is not too far in the future
        if (
            user_player.sequence > player_action.sequence
            or user_player.sequence + 128 < player_action.sequence
        ):
            return

        player_actions = self.player_actions.setdefault(user_id, deque())

        # the player queue is not full and remains in order
        if player_actions and (
            len(player_actions) > 32
            or player_action.sequence <= player_actions[-1].sequence
        ):
            return

        player_actions.append(player_action)

    def get_snapshot(self, user_id: int) -> GameSnapshot:
        assert user_id in self.players, "user not connected as player"

        return GameSnapshot(
            type="game.snapshot",
            game_id=self.game_id,
            ticks_per_second=TICKS_PER_SECOND,
            tick_id=self.tick_id,
            state=self.game_state,
            user_player_id=self.players[user_id].player_id,
            players=self.get_players(),
            game_scene=self.game_scene.get_state(),
            level=self.level,
            total_level=self.total_level,
            combat=[self.combats[user_id].get_state()] if user_id in self.combats else [],
        )
