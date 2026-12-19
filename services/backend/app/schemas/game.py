from enum import IntEnum, IntFlag, auto
from typing import Literal

from pydantic import BaseModel, Field

from app.game.math_utils.bounding_box import Bound2D
from app.schemas import combat


class GameState(IntEnum):
    PAUSED = auto()
    RUNNING = auto()
    LEVEL_COMPLETE = auto()
    GAME_OVER = auto()
    GAME_WON = auto()


class ActionType(IntEnum):
    NONE = 0
    MOVE = auto()
    PICK_CARD = auto()
    DRAW_CARD = auto()
    PLAY_CARDS = auto()
    LEAVE = auto()


class Direction(IntFlag):
    UP = auto()
    RIGHT = auto()
    DOWN = auto()
    LEFT = auto()


class PlayerState(IntFlag):
    NONE = 0
    WAITING = auto()
    ALIVE = auto()
    IN_COMBAT = auto()
    CONNECTED = auto()
    LEAVE = auto()


class PlayerRole(IntEnum):
    KNIGHT = 0
    SOLDIER = 1


class Action(BaseModel):
    type: ActionType
    direction: Direction
    card: int
    cards: list[str] = Field(default_factory=list)


class PlayerAction(BaseModel):
    type: Literal["game.player.action"]
    game_id: str
    sequence: int
    action: Action


class Entity(BaseModel):
    x: float
    y: float


class Player(Entity):
    player_id: int
    role: PlayerRole
    sequence: int
    state: PlayerState
    hp: int
    max_hp: int
    mp: int
    max_mp: int


class Enemy(Entity):
    enemy_id: int


class DungeonConfigState(BaseModel):
    room_count: Bound2D
    room_width: Bound2D
    room_height: Bound2D
    door_count: Bound2D


class GameSceneState(BaseModel):
    dungeon_seed: int
    dungeon_config: DungeonConfigState
    enemies: list[Enemy]
    exit_door_unlocked: bool


class GameSnapshot(BaseModel):
    type: Literal["game.snapshot"]
    game_id: str
    ticks_per_second: int
    tick_id: int
    state: GameState
    user_player_id: int
    players: list[Player]
    game_scene: GameSceneState
    level: int
    total_level: int
    combat: list[combat.CombatState]
