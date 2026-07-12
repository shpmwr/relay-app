import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.message import MessagePublic
from app.schemas.user import UserPublic


class ChatCreate(BaseModel):
    participant_ids: list[uuid.UUID] = Field(min_length=1)
    is_group: bool = False
    name: str | None = Field(default=None, max_length=120)


class ChatUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    avatar_url: str | None = None


class MuteUpdate(BaseModel):
    muted: bool


class ParticipantsAdd(BaseModel):
    user_ids: list[uuid.UUID] = Field(min_length=1)


class ChatParticipantPublic(BaseModel):
    user: UserPublic
    role: str

    class Config:
        from_attributes = True


class ChatPublic(BaseModel):
    id: uuid.UUID
    is_group: bool
    name: str | None
    avatar_url: str | None
    created_at: datetime
    participants: list[ChatParticipantPublic]
    last_message: MessagePublic | None = None
    unread_count: int = 0
    muted: bool = False

    class Config:
        from_attributes = True
