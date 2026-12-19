from dataclasses import dataclass, field
from math import inf
from typing import Self

from app.game.math_utils.vector2 import Vector2


@dataclass
class Box:
    min: Vector2
    max: Vector2

    def move(self, delta: Vector2) -> None:
        self.min.add(delta)
        self.max.add(delta)

    def clone(self) -> Self:
        return type(self)(self.min.clone(), self.max.clone())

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

    def circle_overlap(self, point: Vector2, radius: float, include_static: bool = True) -> list[Body]:
        overlaps: list[Body] = []

        for body in self.bodies:
            if body.is_static == include_static and self.__overlap_circle(point, radius, body.box):
                overlaps.append(body)

        return overlaps

    def box_overlap(self, box: Box, include_static: bool = True) -> list[Body]:
        overlaps: list[Body] = []

        for body in self.bodies:
            if body.is_static == include_static and self.__overlap_box(box, body.box):
                overlaps.append(body)

        return overlaps

    def __sweep_box(self, a: Box, velocity: Vector2, b: Box) -> CollisionData:
        miss = CollisionData(Vector2.zero(), 1.0)

        # Stationary axis: must already overlap strictly, otherwise no hit
        if velocity.x == 0.0 and (a.max.x <= b.min.x or a.min.x >= b.max.x):
            return miss
        if velocity.y == 0.0 and (a.max.y <= b.min.y or a.min.y >= b.max.y):
            return miss

        if velocity.x > 0.0:
            inv_entry_x = b.min.x - a.max.x
            inv_exit_x = b.max.x - a.min.x
        else:
            inv_entry_x = b.max.x - a.min.x
            inv_exit_x = b.min.x - a.max.x

        if velocity.y > 0.0:
            inv_entry_y = b.min.y - a.max.y
            inv_exit_y = b.max.y - a.min.y
        else:
            inv_entry_y = b.max.y - a.min.y
            inv_exit_y = b.min.y - a.max.y

        if velocity.x == 0.0:
            entry_x, exit_x = -inf, inf
        else:
            entry_x, exit_x = inv_entry_x / velocity.x, inv_exit_x / velocity.x

        if velocity.y == 0.0:
            entry_y, exit_y = -inf, inf
        else:
            entry_y, exit_y = inv_entry_y / velocity.y, inv_exit_y / velocity.y

        entry_time = max(entry_x, entry_y)
        exit_time = min(exit_x, exit_y)

        if entry_time >= exit_time or entry_time > 1.0 or (entry_x < 0.0 and entry_y < 0.0):
            return miss

        if entry_x > entry_y:
            normal = Vector2(-1.0 if velocity.x > 0.0 else 1.0, 0.0)
        else:
            normal = Vector2(0.0, -1.0 if velocity.y > 0.0 else 1.0)

        return CollisionData(normal, max(entry_time, 0.0))

    def __overlap_circle(self, point: Vector2, radius: float, box: Box) -> bool:
        nearest_point = Vector2.clamp(point, box.min, box.max)
        return Vector2.distance_squared(nearest_point, point) <= radius ** 2

    def __overlap_box(self, box_a: Box, box_b: Box) -> bool:
        return not (
            box_a.min.x > box_b.max.x or
            box_a.min.y > box_b.max.y or
            box_a.max.x < box_b.min.x or
            box_a.max.y < box_b.min.y
        )
