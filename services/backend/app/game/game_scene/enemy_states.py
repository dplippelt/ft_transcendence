import random
from typing import override

from app.game.game_scene.finite_state_machine import FiniteState
from app.game.game_scene.game_models import (
    Blackboard,
    Entity,
    EntityState,
    FiniteStateType,
)
from app.game.game_scene.physics_world import Body
from app.game.game_scene.world_context import WorldContext
from app.game.math_utils.vector2 import Vector2


class IdleState(FiniteState):
    key = FiniteStateType.IDLE

    @override
    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        blackboard.wait_time = random.uniform(
            blackboard.min_wait_time, blackboard.max_wait_time
        )

    @override
    def exit(self, entity: Entity, blackboard: Blackboard, world: WorldContext) -> None:
        blackboard.wait_time = 0.0

    @override
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None:
        if world.has_nearby_players(entity, blackboard.room, blackboard.search_radius):
            return FiniteStateType.CHASE

        blackboard.wait_time -= dt
        if blackboard.wait_time <= 0.0:
            return FiniteStateType.WANDER
        return FiniteStateType.IDLE


class WanderState(FiniteState):
    key = FiniteStateType.WANDER

    @override
    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        blackboard.target = world.get_wander_target(entity)

    @override
    def exit(self, entity: Entity, blackboard: Blackboard, world: WorldContext) -> None:
        blackboard.target = None

    @override
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None:
        if world.has_nearby_players(entity, blackboard.room, blackboard.search_radius):
            return FiniteStateType.CHASE

        if world.move_towards(
            entity, blackboard.target, blackboard.stopping_distance, dt
        ):
            return FiniteStateType.IDLE
        return FiniteStateType.WANDER


class ChaseState(FiniteState):
    key = FiniteStateType.CHASE

    @override
    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        players = world.get_nearby_players(
            entity, blackboard.room, blackboard.search_radius
        )
        blackboard.target = players[0].body if len(players) > 0 else None

    @override
    def exit(self, entity: Entity, blackboard: Blackboard, world: WorldContext) -> None:
        blackboard.target = None

    @override
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None:
        if not self.__is_target_reachable(entity.body.position, blackboard, world):
            return FiniteStateType.RECALL

        if world.move_towards(
            entity, blackboard.target, blackboard.stopping_distance, dt
        ):
            return FiniteStateType.COMBAT

        return FiniteStateType.CHASE

    def __is_target_reachable(
        self, position: Vector2, blackboard: Blackboard, world: WorldContext
    ) -> bool:
        target = blackboard.target
        if target is None or isinstance(target, Vector2):
            return False

        if not world.is_entity_alive(target.entity_id):
            return False

        if not blackboard.room.aabb.is_point_within(target.position.to_vector2int()):
            return False

        chase_distance = blackboard.chase_radius**2
        return Vector2.distance_squared(position, target.position) < chase_distance


class RecallState(FiniteState):
    key = FiniteStateType.RECALL

    @override
    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        blackboard.target = world.get_wander_target(entity)

    @override
    def exit(self, entity: Entity, blackboard: Blackboard, world: WorldContext) -> None:
        blackboard.target = None

    @override
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None:
        if world.move_towards(
            entity, blackboard.target, blackboard.stopping_distance, dt
        ):
            return FiniteStateType.IDLE
        return FiniteStateType.RECALL


class CombatState(FiniteState):
    key = FiniteStateType.COMBAT

    @override
    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        if not isinstance(blackboard.target, Body):
            raise TypeError("`entity.blackboard.target` should be of type `Body`")

        world.on_combat_initiated(entity.id, blackboard.target.entity_id)

    @override
    def exit(self, entity: Entity, blackboard: Blackboard, world: WorldContext) -> None:
        blackboard.target = None

    @override
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None:
        if entity.state == EntityState.IN_COMBAT:
            return FiniteStateType.COMBAT

        if entity.state == EntityState.ALIVE:
            return FiniteStateType.RECALL
        return FiniteStateType.DEAD


class DeadState(FiniteState):
    key = FiniteStateType.DEAD

    @override
    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        blackboard.target = None

    @override
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None:
        return FiniteStateType.DEAD


def create_enemy_states() -> dict[FiniteStateType, FiniteState]:
    states = [
        IdleState(),
        WanderState(),
        ChaseState(),
        CombatState(),
        RecallState,
        DeadState(),
    ]

    return {s.key: s for s in states}
