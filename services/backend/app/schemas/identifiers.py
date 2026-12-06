from typing import Annotated

from fastapi import Path

ResourceId = Annotated[int, Path(gt=0)]
