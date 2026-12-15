import random

from app.game.dungeon.dungeon_models import DungeonConfig, Room, RoomType, Tile
from app.game.dungeon.map_builder import Map, MapBuilder
from app.game.dungeon.room_setup import RoomSetup
from app.game.game_scene.physics_world import Body, Box, PhysicsWorld
from app.game.math_utils.random_util import random_point
from app.game.math_utils.vector2 import Vector2


class Dungeon:
    def __init__(self):
        self.seed: int | None = None
        self.map: Map | None = None
        self.walls: list[Body] = []
        self.exit_door: Body | None = None
        self.exit_stairs: Box | None = None
        self.map_builder: MapBuilder = MapBuilder()
        self.room_setup: RoomSetup = RoomSetup()

    def generate(self, seed: int, config: DungeonConfig, physics_world: PhysicsWorld):
        self.__set_seed(seed)
        self.map = self.map_builder.create(config)
        self.room_setup.apply(self.map)
        self.__create_wall_colliders(physics_world)
        self.__door_passage(physics_world)
        self.__exit_passage()

    def get_player_spawn_point(self) -> Vector2:
        if (
            self.map is None
            or self.map.entrance is None
            or self.map.entrance.tile_node is None
        ):
            raise RuntimeError("Unable to retrieve player spawn point")

        return self.map.entrance.tile_node.position.to_vector2()

    def get_enemy_spawn_points(self) -> list[Vector2]:
        if self.map is None:
            return []

        return [
            room.tile_node.position.to_vector2()
            for room in self.map.rooms
            if room.type is RoomType.STANDARD and room.tile_node is not None
        ]

    def get_exit_point(self) -> Vector2:
        if self.map is None or self.map.exit is None or self.map.exit.tile_node is None:
            raise RuntimeError("Unable to retrieve the exit point")

        return self.map.exit.tile_node.position.to_vector2()

    def position_to_room(self, position: Vector2) -> Room | None:
        if self.map is None:
            return None

        tile_position = position.to_vector2int()
        for room in self.map.rooms:
            if room.aabb.is_point_within(tile_position):
                return room
        return None

    def get_random_position_in_room(self, position: Vector2) -> Vector2:
        room = self.position_to_room(position)
        if room is None:
            return position

        inside = room.aabb.clone().shrink()
        return random_point(inside.min, inside.max).to_vector2()

    def __create_wall_colliders(self, physics_world: PhysicsWorld) -> None:
        if self.map is None:
            raise RuntimeError("Dungeon map is None")

        walls_tiles = (Tile.WALL, Tile.CORNER)
        w, h = self.map.width, self.map.height
        grid: list[list[Box | None]] = [[None] * w for _ in range(h)]
        boxes: list[Box] = []

        for y in range(h):
            x = 0
            while x < w:
                if self.map.map[y][x] not in walls_tiles:
                    x += 1
                    continue
                x0 = x
                while x < w and self.map.map[y][x] in walls_tiles:
                    x += 1

                top = grid[y - 1][x0] if y > 0 else None
                if (
                    top is not None
                    and top.min.x == x0
                    and top.max.x == x
                    and top.max.y == y
                ):
                    top.max.y = y + 1
                    box = top
                else:
                    box = Box(Vector2(x0, y), Vector2(x, y + 1))
                    boxes.append(box)
                for i in range(x0, x):
                    grid[y][i] = box

        walls: list[Body] = [
            Body(is_static=True, position=b.min.clone(), box=b) for b in boxes
        ]

        for wall in walls:
            physics_world.add_body(wall)

        self.walls = walls

    def __door_passage(self, physics_world: PhysicsWorld) -> None:
        if self.map is None or self.map.exit is None:
            raise RuntimeError("Unable to create the door passage body")

        position = self.map.exit.aabb.min.to_vector2()
        size = self.map.exit.aabb.size.to_vector2()

        self.exit_door = Body(
            is_static=True,
            position=position,
            box=Box(min=position.clone(), max=Vector2.addition(position, size)),
        )
        physics_world.add_body(self.exit_door)

    def __exit_passage(self) -> None:
        if self.map is None or self.map.exit is None or self.map.exit.tile_node is None:
            raise RuntimeError("Unable to create the exit passage body")

        position = self.map.exit.tile_node.position.to_vector2()
        min = position.clone().addXY(.1, .1)
        max = position.clone().addXY(.9, .9)
        self.exit_stairs = Box(min, max)

    def unlock_door_passage(self, physics_world: PhysicsWorld) -> None:
        if self.exit_door is None:
            return

        physics_world.remove_body(self.exit_door)
        self.exit_door = None

    def __set_seed(self, seed: int) -> None:
        self.seed = seed
        random.seed(seed)
