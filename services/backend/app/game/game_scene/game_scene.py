from dataclasses import dataclass, field
from enum import IntEnum, auto
from random import getrandbits
from typing import ClassVar

from app.game.dungeon.dungeon import Dungeon
from app.game.dungeon.dungeon_models import DungeonConfig
from app.game.game_scene.physics_world import Body, Box, CollisionData, PhysicsWorld
from app.game.math_utils.bounding_box import Bound2D
from app.game.math_utils.vector2 import Vector2
from app.schemas.game import (
    Direction,
    DungeonConfigState,
    Enemy,
    EnemyFSMState,
    GameSceneState,
)


class EntityType(IntEnum):
    PLAYER = auto()
    ENEMY = auto()


class EntityState(IntEnum):
    ALIVE = auto()
    IN_COMBAT = auto()
    DEAD = auto()
    GHOST = auto()


@dataclass
class Entity:
    id: int = field(init=False)
    type: int
    body: Body
    speed: float
    state: EntityState = field(init=False, default=EntityState.ALIVE)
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


class GameScene:
    def __init__(self):
        self.dungeon_config = DungeonConfig(
            room_count=Bound2D(3, 5),
            room_width=Bound2D(3, 7),
            room_height=Bound2D(3, 7),
            door_count=Bound2D(2, 6),
        )
        self.dungeon_seed = getrandbits(32)
        self.dungeon = Dungeon()
        self.physics_world = PhysicsWorld()
        self.dungeon.generate(
            self.dungeon_seed, self.dungeon_config, self.physics_world
        )

        self.last_entity_id = 0
        self.entities: dict[int, Entity] = {}
        self.player_inputs: dict[int, Vector2] = {}

    def create_player(self) -> PlayerState:
        spawn_point = self.dungeon.get_player_spawn_point()
        min = Vector2.sub(spawn_point, Vector2(0.5, 0.5))
        max = Vector2.add(spawn_point, Vector2(0.5, 0.5))

        player = Entity(
            type=EntityType.PLAYER,
            body=Body(
                is_static=False,
                position=spawn_point,
                box=Box(min=min, max=max),
            ),
            speed=5,
        )
        self.physics_world.add_body(player.body)
        self.entities[player.id] = player

        return PlayerState(
            id=player.id,
            x=player.body.position.x,
            y=player.body.position.y,
            is_alive=player.state != EntityState.DEAD,
            in_combat_with=player.combat_entity_id
            if player.combat_entity_id != -1
            else None,
        )

    def set_player_input(self, player_id: int, direction: Direction) -> None:
        player_entity = self.entities.get(player_id)
        if player_entity is None or player_entity.type != EntityType.PLAYER:
            return

        dx = int(direction & Direction.RIGHT != 0) - int(direction & Direction.LEFT != 0)
        dy = int(direction & Direction.DOWN != 0) - int(direction & Direction.UP != 0)

        self.player_inputs[player_id] = Vector2(dx, dy)

    def combat_over(self, player_id: int, has_won: bool) -> None:
        player = self.entities.get(player_id)
        if (
            player is None
            or player.type != EntityType.PLAYER
            or player.state != EntityState.IN_COMBAT
        ):
            return

        if has_won:
            self._kill_entity(player.combat_entity_id)
            player.combat_entity_id = -1
            player.state = EntityState.ALIVE
        else:
            self._kill_entity(player.id)
            enemy = self.entities[player.combat_entity_id]
            enemy.combat_entity_id = -1
            enemy.state = EntityState.ALIVE

    def get_player_state(self, player_id: int) -> PlayerState | None:
        player = self.entities.get(player_id)
        if player is None or player.type != EntityType.PLAYER:
            return None

        return PlayerState(
            id=player.id,
            x=player.body.position.x,
            y=player.body.position.y,
            is_alive=player.state != EntityState.DEAD,
            in_combat_with=player.combat_entity_id
            if player.combat_entity_id != -1
            else None,
        )

    def update(self, delta_time: float) -> None:
        self._player_update(delta_time)
        self._enemy_update(delta_time)

    def get_state(self) -> GameSceneState:
        return GameSceneState(
            dungeon_seed=self.dungeon_seed,
            dungeon_config=self._get_dungeon_config_state(),
            enemies=self._get_enemy_states(),
        )

    def _player_update(self, delta_time: float) -> None:
        for player_id, input in self.player_inputs.items():
            player = self.entities.get(player_id)
            if player is None or player.state != EntityState.ALIVE:
                continue

            self.__move_and_slide(player, input, delta_time)

        self.player_inputs.clear()

    def _enemy_update(self, delta_time: float) -> None:
        pass # TODO: Next PR Enemy

    def _kill_entity(self, id: int) -> None:
        entity = self.entities[id]
        entity.state = EntityState.DEAD
        self.physics_world.remove_body(entity.body)

    def _get_enemy_states(self) -> list[Enemy]:
        enemies: list[Enemy] = []
        for entity in self.entities.values():
            if entity.type != EntityType.ENEMY:
                continue

            enemies.append(
                Enemy(
                    x=entity.body.position.x,
                    y=entity.body.position.y,
                    enemy_id=entity.id,
                    fsm_state=EnemyFSMState.IDLE,
                )
            )

        return enemies

    def _get_dungeon_config_state(self) -> DungeonConfigState:
        return DungeonConfigState(
            room_count=(
                self.dungeon_config.room_count.min,
                self.dungeon_config.room_count.max,
            ),
            room_width=(
                self.dungeon_config.room_width.min,
                self.dungeon_config.room_width.max,
            ),
            room_height=(
                self.dungeon_config.room_height.min,
                self.dungeon_config.room_height.max,
            ),
            door_count=(
                self.dungeon_config.door_count.min,
                self.dungeon_config.door_count.max,
            ),
        )

    # TODO: Apply a Skin-width to prevent the body from entering the collider
    def __move_and_slide(
        self, entity: Entity, direction: Vector2, delta_time: float
    ) -> None:
        velocity: Vector2 = direction.normalize().scale(entity.speed * delta_time)

        for _ in range(4):
            result: CollisionData = self.physics_world.sweep(entity.body, velocity)
            step = Vector2.scaled_from(velocity, result.time_ratio)
            entity.body.move(step)

            remaining_time = 1.0 - result.time_ratio
            if remaining_time < 0.01:
                break

            dot_product = (
                velocity.x * result.normal.y + velocity.y * result.normal.x
            ) * remaining_time
            velocity = Vector2(
                result.normal.y * dot_product, result.normal.x * dot_product
            )

            if result.time_ratio == 1.0:
                break
