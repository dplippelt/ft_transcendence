from dataclasses import dataclass
from enum import IntEnum, auto
from math import inf

from services.backend.app.game.dungeon.dungeon import Dungeon
from services.backend.app.game.dungeon.dungeon_models import Tile
from services.backend.app.game.math_utils.vector2 import Vector2
from services.backend.app.game.physics.collider import CollisionData


# TODO: body type: STATIC | KINEMATIC
@dataclass
class Body:
    position: Vector2
    velocity: Vector2

@dataclass
class Box:
    min: Vector2
    max: Vector2

    def move(self, delta: Vector2) -> None:
        self.min.add(delta)
        self.max.add(delta)

@dataclass
class Circle:
    center: Vector2
    radius: float

class EntityType(IntEnum):
    player = auto()
    enemy = auto()

@dataclass
class Entity:
    id: int
    type: int
    body: Body
    box: Box
    speed: float

class PhysicsWorld:
    def __init__(self):
        self.entities: list[Entity] = []

    def add_entity(self, entity: Entity) -> None:
        self.entities.append(entity)

    def remove_entity(self, enity: Entity) -> None:
        self.entities.remove(enity)

    def sweep(self, entity: Entity) -> CollisionData:
        nearest = CollisionData(Vector2.zero(), 1.0)
        for other in self.entities:
            data = self.__sweep_box(entity.box, entity.body.velocity, other.box)
            if data.time_ratio < nearest.time_ratio:
                nearest = data

        return nearest

    def circle_overlap(self, point: Vector2, radius: float) -> list[Entity]:
        overlaps: list[Entity] = []
        for entity in self.entities:
            if self.__overlap_circle(point, radius, entity.box):
                overlaps.append(entity)

        return overlaps

    def __sweep_box(self, box_a: Box, velocity: Vector2, box_b: Box) -> CollisionData:
        inv_entry = Vector2.zero()
        inv_exit = Vector2.zero()
        if velocity.x > 0.0:
            inv_entry.x = box_b.min.x - box_a.max.x
            inv_exit.x = box_b.max.x - box_a.min.x
        else:
            inv_entry.x = box_b.max.x - box_a.min.x
            inv_exit.x = box_b.min.x - box_a.max.x

        if velocity.y > 0.0:
            inv_entry.y = box_b.min.y - box_a.max.y
            inv_exit.y = box_b.max.y - box_a.min.y
        else:
            inv_entry.y = box_b.max.y - box_a.min.y
            inv_exit.y = box_b.min.y - box_a.max.y

        entry = Vector2.zero()
        exit = Vector2.zero()
        if velocity.x == 0.0:
            entry.x = -inf
            exit.x = inf
        else:
            entry.x = inv_entry.x / velocity.x
            exit.x = inv_exit.x / velocity.x

        if velocity.y == 0.0:
            entry.y = -inf
            exit.y = inf
        else:
            entry.y = inv_entry.y / velocity.y
            exit.y = inv_exit.y / velocity.y

        entry_time = max(entry.x, entry.y)
        exit_time = min(exit.x, exit.y)

        if entry_time > exit_time or (entry.x < 0.0 and entry.y < 0.0) or entry.x > 1.0 or entry.y > 1.0:
            return CollisionData(Vector2.zero(), 1.0)

        if entry.x > entry.y:
            normal = Vector2(1.0) if inv_entry.x < 0.0 else Vector2(-1, 0)
        else:
            normal = Vector2(0, 1) if inv_entry.y < 0.0 else Vector2(0, -1)


        return CollisionData(normal, entry_time)

    def __overlap_circle(self, point: Vector2, radius: float, box: Box) -> bool:
        nearest_point = Vector2.clamp(point, box.min, box.max)
        return Vector2.distance_squared(nearest_point, point) <= radius ** 2


def move_and_slide(entity: Entity, direction: Vector2, physics_world: PhysicsWorld) -> None:
    entity.body.velocity = direction.normalize().scale(entity.speed)

    next_velocity = Vector2.zero()
    for _ in range(4):
        result: CollisionData = physics_world.sweep(entity)
        next_velocity.add(Vector2.scaled_from(entity.body.velocity, result.time_ratio))

        remaining_time = 1.0 - result.time_ratio
        if remaining_time < 0.01:
            break

        dot_product = (entity.body.velocity.x * result.normal.y + entity.body.velocity.y * result.normal.x) * remaining_time
        entity.body.velocity = Vector2(result.normal.y * dot_product, result.normal.x * dot_product)

        if result.time_ratio == 1.0:
            break

    entity.body.velocity = next_velocity
    entity.body.position.add(next_velocity)
    entity.box.move(next_velocity)


def dungeon_to_physics_world(dungeon: Dungeon, physics_world: PhysicsWorld) -> None:
    if dungeon.map is None:
        raise RuntimeError("Dungeon map is None")

    grid: list[list[Box | None]] = [[None] * dungeon.map.width for _ in range(dungeon.map.height)]
    for y in range(dungeon.map.height):
        for x in range(dungeon.map.width):
            if dungeon.map.map[y][x] != Tile.WALL or dungeon.map.map[y][x] != Tile.CORNER:
                continue

            left = grid[y][x - 1] if x > 0 else None
            if left is None:
                grid[y][x] = Box(Vector2(x, y), Vector2(x + 1, y + 1))
            else:
                grid[y][x] = left
                left.max.x = x + 1

    for y in range(dungeon.map.height):
        for x in range(dungeon.map.width):
            curr = grid[y][x]
            top = grid[y - 1][x] if y > 0 else None
            if curr is None or top is None:
                continue

            if curr.min.x == top.min.x and curr.max.x == top.min.x:
                grid[y][x] = top
                top.max.y = curr.max.y

    unique_boxes: set[Box] = set()
    for y in range(dungeon.map.height):
        for x in range(dungeon.map.width):
            box = grid[y][x] if grid[y][x] else None
            if box is None or box in unique_boxes:
                continue

            unique_boxes.add(box)
