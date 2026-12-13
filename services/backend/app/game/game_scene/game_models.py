from dataclasses import dataclass, field
from enum import IntEnum, auto
from typing import ClassVar

from app.game.dungeon.dungeon_models import Room
from app.game.game_scene.physics_world import Body
from app.game.math_utils.vector2 import Vector2

MIN_SPEED: float = 1e-6
PLAYER_SPEED: float = 7.0
ENEMY_SPEED: float = 6.0
SHELL_WIDTH: float = 0.01


class EntityType(IntEnum):
    PLAYER = auto()
    ENEMY = auto()


class EntityState(IntEnum):
    ALIVE = auto()
    IN_COMBAT = auto()
    DEAD = auto()
    GHOST = auto()


class FiniteStateType(IntEnum):
    IDLE = auto()
    WANDER = auto()
    CHASE = auto()
    COMBAT = auto()
    RECALL = auto()
    DEAD = auto()


@dataclass
class Blackboard:
    min_wait_time: float
    max_wait_time: float
    search_radius: float
    chase_radius: float
    stopping_distance: float
    room: Room
    wait_time: float = field(init=False, default=0.0)
    target: Vector2 | Body | None = field(init=False, default=None)


@dataclass
class Entity:
    id: int = field(init=False)
    type: int
    body: Body
    speed: float
    state: EntityState = field(init=False, default=EntityState.ALIVE)
    fsm_state: FiniteStateType = field(init=False, default=FiniteStateType.IDLE)
    blackboard: Blackboard | None = field(default=None)
    combat_entity_id: int = field(init=False, default=-1)
    _counter: ClassVar[int] = 0

    def __post_init__(self):
        type(self)._counter += 1
        self.id = type(self)._counter
        self.body.entity_id = self.id


@dataclass(frozen=True)
class PlayerState:
    id: int
    x: float
    y: float
    is_alive: bool
    in_combat_with: int | None
