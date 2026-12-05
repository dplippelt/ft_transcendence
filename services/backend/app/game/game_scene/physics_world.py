from dataclasses import dataclass, field
from math import inf

from app.game.math_utils.vector2 import Vector2


@dataclass
class Box:
    min: Vector2
    max: Vector2

    def move(self, delta: Vector2) -> None:
        self.min.add(delta)
        self.max.add(delta)

@dataclass
class Body:
    entity_id: int = field(init=False, default=0)
    is_static: bool
    position: Vector2
    box: Box

    def move(self, delta: Vector2) -> None:
        self.position.add(delta)
        self.box.move(delta)

@dataclass
class Circle:
    center: Vector2
    radius: float

@dataclass(frozen=True)
class CollisionData:
    normal: Vector2
    time_ratio: float

class PhysicsWorld:
    def __init__(self):
        self.bodies: list[Body] = []

    def add_body(self, body: Body) -> None:
        self.bodies.append(body)

    def remove_body(self, body: Body) -> None:
        self.bodies.remove(body)

    def sweep(self, body: Body, velocity: Vector2) -> CollisionData:
        nearest = CollisionData(Vector2.zero(), 1.0)
        for other in self.bodies:
            if other.is_static == False:
                continue

            data = self.__sweep_box(body.box, velocity, other.box)
            if data.time_ratio < nearest.time_ratio:
                nearest = data

        return nearest

    def circle_overlap(self, point: Vector2, radius: float) -> list[Body]:
        overlaps: list[Body] = []
        for body in self.bodies:
            if self.__overlap_circle(point, radius, body.box):
                overlaps.append(body)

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
