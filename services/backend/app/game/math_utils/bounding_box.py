from typing import Self

from pydantic.dataclasses import dataclass

from .vector2 import Vector2Int


@dataclass(frozen=True)
class Bound2D:
    min: int
    max: int


class BoundingBox:
    def __init__(self, min: Vector2Int, size: Vector2Int):
        self.min: Vector2Int = min.clone()
        self.size: Vector2Int = size.clone()
        self.max: Vector2Int = Vector2Int.addition(min, size)

    def is_overlap(self, other: Self) -> bool:
        return not (
            self.min.x > other.max.x - 1
            or self.max.x - 1 < other.min.x
            or self.min.y > other.max.y - 1
            or self.max.y - 1 < other.min.y
        )

    def is_point_within(self, point: Vector2Int) -> bool:
        return not (
            point.x < self.min.x
            or point.x > self.max.x - 1
            or point.y < self.min.y
            or point.y > self.max.y - 1
        )

    def place(self, position: Vector2Int) -> Self:
        self.min = position.clone()
        self.max = Vector2Int.addition(self.min, self.size)
        return self

    def move(self, offset: Vector2Int) -> Self:
        _ = self.min.add(offset)
        self.max = Vector2Int.addition(self.min, self.size)
        return self

    def shrink(self) -> Self:
        if self.size.x < 2 or self.size.y < 2:
            raise ArithmeticError("Bounding box size is too small to shrink")

        _ = self.min.addXY(1, 1)
        _ = self.max.subXY(1, 1)
        _ = self.size.subXY(2, 2)
        return self

    def area(self) -> int:
        return self.size.x * self.size.y

    def clone(self) -> Self:
        return type(self)(self.min.clone(), self.size.clone())

    def __str__(self) -> str:
        return f"min {self.min}, max {self.max}, size {self.size}"
