import uuid
from enum import IntFlag, StrEnum

type Number = int | float

class Operator(StrEnum):
    PLUS = "+"
    MINUS = "-"
    MULTIPLY = "×"
    DIVIDE = "/"
    MODULO = "mod"

# Same bit order as the frontend OperatorBit (utils.ts)
class OperatorBit(IntFlag):
    PLUS = 1 << 0
    MINUS = 1 << 1
    MULTIPLY = 1 << 2
    MODULO = 1 << 3
    DIVIDE = 1 << 4

DEFAULT_OPERATOR_MASK = OperatorBit.PLUS | OperatorBit.MINUS

OPERATOR_BY_BIT: dict[OperatorBit, Operator] = {
    OperatorBit.PLUS: Operator.PLUS,
    OperatorBit.MINUS: Operator.MINUS,
    OperatorBit.MULTIPLY: Operator.MULTIPLY,
    OperatorBit.MODULO: Operator.MODULO,
    OperatorBit.DIVIDE: Operator.DIVIDE,
}

def operators_from_mask(mask: int | None = None) -> list[Operator]:
    if mask is None:
        mask = DEFAULT_OPERATOR_MASK
    return [op for bit, op in OPERATOR_BY_BIT.items() if mask & bit]

type CardValue = Number | Operator

class Card:
    def __init__(
        self,
        value: CardValue
    ):
        self.id = str(uuid.uuid4())
        self.value = value

    def is_number(self) -> bool:
        return not isinstance(self.value, Operator)

    def is_operator(self) -> bool:
        return isinstance(self.value, Operator)

    def is_division_operator(self) -> bool:
        return self.value == Operator.DIVIDE or self.value == Operator.MODULO

