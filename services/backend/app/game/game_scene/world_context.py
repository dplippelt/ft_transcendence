from app.game.dungeon.dungeon import Dungeon
from app.game.game_scene.game_scene import Entity, EntityState, EntityType, GameScene
from app.game.game_scene.physics_world import Body, PhysicsWorld
from app.game.math_utils.vector2 import Vector2


class WorldContext:
    def __init__(
        self, game_scene: GameScene, physics_world: PhysicsWorld, dungeon: Dungeon
    ):
        self.physics_world = physics_world
        self.dungeon = dungeon
        self.game_scene = game_scene

    def is_entity_alive(self, entity_id: int) -> bool:
        entity = self.game_scene.entities.get(entity_id)
        return entity is not None and entity.state == EntityState.ALIVE

    def has_nearby_players(self, entity: Entity, radius: float) -> bool:
        # TODO: must be in the same room!
        bodies = self.physics_world.circle_overlap(entity.body.position, radius, False)
        for body in bodies:
            if body is entity.body or body.entity_id < 1:
                continue

            if self.game_scene.entities[body.entity_id].type == EntityType.PLAYER:
                return True

        return False

    def get_nearby_players(self, entity: Entity, radius: float) -> list[Entity]:
        bodies = self.physics_world.circle_overlap(entity.body.position, radius, False)
        players: list[Entity] = []
        for other in bodies:
            if other is entity.body or other.entity_id < 1:
                continue

            entity = self.game_scene.entities[other.entity_id]
            if entity.type == EntityType.PLAYER:
                players.append(entity)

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

    def __get_direction(
        self, position: Vector2, target: Vector2 | Body | None
    ) -> Vector2:
        if isinstance(target, Vector2):
            return Vector2.subtract(target, position)
        if isinstance(target, Body):
            return Vector2.subtract(target.position, position)
        return Vector2.zero()
