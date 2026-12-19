import logging
from enum import IntEnum, auto

from app.game.game_scene.world_context import WorldContext

logger = logging.getLogger(__name__)


class LevelState(IntEnum):
    ONGOING = auto()
    LEVEL_CLEARED = auto()
    LEVEL_WON = auto()
    LEVEL_LOST = auto()


class LevelProgress:
    def __init__(self, world_context: WorldContext):
        self.level_state = LevelState.ONGOING
        self.world = world_context
        self.__enemies_left = 0
        self.__players_left = 0

    def add_player(self) -> None:
        self.__players_left += 1

    def set_enemy_count(self, count: int) -> None:
        self.__enemies_left = max(0, count)

    def player_defeated(self) -> None:
        if self.__players_left <= 0:
            return

        self.__players_left -= 1

        if self.__players_left == 0:
            logger.debug(">>> LEVEL LOST <<<")
            self.level_state = LevelState.LEVEL_LOST

    def enemy_defeated(self):
        if self.__enemies_left <= 0:
            return

        self.__enemies_left -= 1
        if self.__enemies_left == 0:
            self.level_state = LevelState.LEVEL_CLEARED
            self.world.open_passage()

    def update(self):
        if self.level_state != LevelState.LEVEL_CLEARED:
            return

        if self.world.player_reached_exit():
            logger.debug(">>> LEVEL WON <<<")
            self.level_state = LevelState.LEVEL_WON

    def get_level_state(self) -> LevelState:
        return self.level_state
