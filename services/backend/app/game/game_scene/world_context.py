from __future__ import annotations

from typing import TYPE_CHECKING

from app.game.dungeon.dungeon_models import Room
from app.game.game_scene.game_models import Entity, EntityState, EntityType
from app.game.game_scene.physics_world import Body
from app.game.math_utils.vector2 import Vector2

if TYPE_CHECKING:
    from app.game.game_scene.game_scene import GameScene

EXCLUDE_STATIC = False


class WorldContext:
    def __init__(self, game_scene: GameScene):
        self.game_scene = game_scene
        self.dungeon = game_scene.dungeon
        self.physics_world = game_scene.physics_world

    def is_entity_alive(self, entity_id: int) -> bool:
        entity = self.game_scene.entities.get(entity_id)
        return entity is not None and entity.state == EntityState.ALIVE

    def has_nearby_players(self, entity: Entity, room: Room, radius: float) -> bool:
        return len(self.get_nearby_players(entity, room, radius)) > 0

    def get_nearby_players(
        self, entity: Entity, room: Room, radius: float
    ) -> list[Entity]:
        bodies = self.physics_world.circle_overlap(
            entity.body.position, radius, EXCLUDE_STATIC
        )
        players: list[Entity] = []
        for other in bodies:
            if other is entity.body or other.entity_id < 1:
                continue

            if not room.aabb.is_point_within(other.position.to_vector2int()):
                continue

            subject = self.game_scene.entities[other.entity_id]
            if subject.type == EntityType.PLAYER:
                players.append(subject)

        return players

    def get_wander_target(self, entity: Entity) -> Vector2:
        return self.dungeon.get_random_position_in_room(entity.body.position)

    def on_combat_initiated(self, enemy_id: int, player_id: int) -> None:
        self.game_scene.combat_start(player_id, enemy_id)

    def move_towards(
        self,
        entity: Entity,
        target: Vector2 | Body | None,
        stopping_distance: float,
        dt: float,
    ) -> bool:
        direction = self.__get_direction(entity.body.position, target)
        if direction.magnitude_squared() <= stopping_distance**2:
            return True

        entity.body.move(direction.normalize().scale(entity.speed * dt))
        return False

    def open_passage(self) -> None:
        self.dungeon.unlock_door_passage(self.physics_world)

    def player_reached_exit(self) -> bool:
        if self.dungeon.exit_stairs is None:
            return False

        exit = self.dungeon.exit_stairs
        bodies = self.physics_world.box_overlap(exit, EXCLUDE_STATIC)
        for body in bodies:
            entity = self.game_scene.entities.get(body.entity_id)
            if entity is not None and entity.type == EntityType.PLAYER and entity.state == EntityState.ALIVE:
                return True

        return False

    def __get_direction(
        self, position: Vector2, target: Vector2 | Body | None
    ) -> Vector2:
        if isinstance(target, Vector2):
            return Vector2.subtract(target, position)
        if isinstance(target, Body):
            return Vector2.subtract(target.position, position)
        return Vector2.zero()
