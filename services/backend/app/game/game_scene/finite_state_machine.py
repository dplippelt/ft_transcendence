from abc import ABC, abstractmethod

from app.game.dungeon.dungeon import Dungeon
from app.game.game_scene.game_scene import (
    Blackboard,
    Entity,
    EntityState,
    FiniteStateType,
    GameScene,
)
from app.game.game_scene.physics_world import PhysicsWorld
from app.game.game_scene.world_context import WorldContext


class FiniteState(ABC):
    key = "FiniteStateType"

    def enter(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext
    ) -> None:
        pass

    def exit(self, entity: Entity, blackboard: Blackboard, world: WorldContext) -> None:
        pass

    @abstractmethod
    def update(
        self, entity: Entity, blackboard: Blackboard, world: WorldContext, dt: float
    ) -> FiniteStateType | None: ...


class FiniteStateMachine:
    def __init__(
        self,
        entity: Entity,
        states: dict[FiniteStateType, FiniteState],
        game_scene: GameScene,
        physics_world: PhysicsWorld,
        dungeon: Dungeon,
    ):
        if entity.blackboard is None:
            raise TypeError(
                "`FiniteStateMachine` cannot be constructed with None for `blackboard`"
            )

        self.entity: Entity = entity
        self.blackboard: Blackboard = entity.blackboard
        self.world_context: WorldContext = WorldContext(
            game_scene, physics_world, dungeon
        )
        self.states: dict[FiniteStateType, FiniteState] = states

        self.states[entity.fsm_state].enter(
            self.entity, self.blackboard, self.world_context
        )

    @property
    def current(self) -> FiniteState:
        return self.states[self.entity.fsm_state]

    def change_state(self, next_state: FiniteStateType):
        if self.entity.fsm_state == next_state:
            return

        self.current.exit(self.entity, self.blackboard, self.world_context)
        self.entity.fsm_state = next_state
        self.current.enter(self.entity, self.blackboard, self.world_context)

    def update(self, dt: float) -> None:
        if (
            self.entity.state & EntityState.DEAD
        ) or self.entity.fsm_state == FiniteStateType.DEAD:
            self.change_state(FiniteStateType.DEAD)
            return

        next_state = self.current.update(
            self.entity, self.blackboard, self.world_context, dt
        )
        if next_state is not None:
            self.change_state(next_state)
