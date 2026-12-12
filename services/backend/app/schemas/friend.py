from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, model_validator

from app.schemas.user import USERNAME_PATTERN, PublicUserResponse


class FriendRequestStatus(str, Enum):
    pending = "pending"
    accepted = "accepted"
    rejected = "rejected"


# A small public user object for friend related responses, so that we don't
# expose sensitive user information -- same shape as PublicUserResponse.
FriendUserResponse = PublicUserResponse


# schemas for sending a friend request
class FriendRequestCreate(BaseModel):
    username: str | None = Field(default=None, min_length=3, max_length=50, pattern=USERNAME_PATTERN)
    user_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def require_one_recipient_identifier(self):
        if (self.username is None) == (self.user_id is None):
            raise ValueError("Provide exactly one of username or user_id")

        return self


# schemas represents a pending or handled friend request
class FriendRequestResponse(BaseModel):
    id: int
    requester: FriendUserResponse
    recipient: FriendUserResponse
    status: FriendRequestStatus
    created_at: datetime
    responded_at: datetime | None = None

    model_config = {
        "from_attributes": True
    }


# schemas represents an actual confirmed friend in the user's friend list
class FriendResponse(BaseModel):
    id: int
    friend: FriendUserResponse
    created_at: datetime
    is_online: bool

    model_config = {
        "from_attributes": True
    }


# schemas for returning a list of friends in the user's friend list
class FriendListResponse(BaseModel):
    friends: list[FriendResponse]
