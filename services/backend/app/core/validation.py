from typing import TypedDict

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ValidationErrorItem(TypedDict):
    loc: tuple[str | int, ...] | list[str | int]
    msg: str
    type: str


async def validation_error_handler(
    _request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    detail: list[ValidationErrorItem] = [
        {
            "loc": error["loc"],
            "msg": error["msg"],
            "type": error["type"],
        }
        for error in exc.errors()
    ]

    return JSONResponse(
        status_code=422,
        content={"detail": jsonable_encoder(detail)},
    )
