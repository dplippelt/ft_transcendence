from dataclasses import dataclass, field
from enum import IntEnum, auto
from random import getrandbits
from typing import ClassVar

from app.game.dungeon.dungeon import Dungeon
from app.game.dungeon.dungeon_models import DungeonConfig
from app.game.math_utils.bounding_box import Bound2D
from app.game.math_utils.vector2 import Vector2
from app.game.physics.physics_world import Body, Box, CollisionData, PhysicsWorld


class EntityType(IntEnum):
    player = auto()
    enemy = auto()


@dataclass
class Entity:
    id: int = field(init=False)
    type: int
    body: Body
    speed: float
    _counter: ClassVar[int] = 0

    def __post_init__(self):
        type(self)._counter += 1
        self.id = type(self)._counter
        self.body.entity_id = self.id

#TODO: delta tick must be included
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
        self.dungeon.generate(self.dungeon_seed, self.dungeon_config, self.physics_world)

        self.last_entity_id = 0
        self.entities: dict[int, Entity]

    def create_player(self) -> int:
        spawn_point = self.dungeon.get_player_spawn_point()
        player = Entity(
            type=EntityType.player,
            body=Body(
                is_static=False,
                position=spawn_point,
                box=Box(min=spawn_point.clone(), max=Vector2(1, 1))
            ),
            speed=5
        )
        self.physics_world.add_body(player.body)
        self.entities[player.id] = player

        return player.id

    def move_player(self, player_id, direction, delta_time: float) -> None:
        player = self.entities.get(player_id)
        if player is None:
            return

        self.__move_and_slide(player, direction, delta_time)

    def enemy_update(self, delta_time: float) -> None:
        pass

    def get_snapshot(self) -> None: # TODO: Create snapshots
        pass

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
