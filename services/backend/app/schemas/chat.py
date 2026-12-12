from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class ChatMessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def reject_blank_or_nul(cls, value: str) -> str:
        if not value.strip() or "\x00" in value:
            raise ValueError("Message must contain text and no NUL characters")
        return value


class ChatMessageResponse(BaseModel):
    id: int
    sender_id: int
    receiver_id: int
    content: str
    created_at: datetime
    read_at: datetime | None = None

    model_config = {
        "from_attributes": True
    }
