import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.user import UserPublic


class MessageCreate(BaseModel):
    message_type: str = Field(default="text", pattern="^(text|image|file)$")
    content: str | None = Field(default=None, max_length=8000)
    media_url: str | None = None
    media_filename: str | None = None
    reply_to_id: uuid.UUID | None = None


class ReplyPreview(BaseModel):
    id: uuid.UUID
    sender_display_name: str
    preview_text: str


class MessagePublic(BaseModel):
    id: uuid.UUID
    chat_id: uuid.UUID
    sender: UserPublic
    message_type: str
    content: str | None
    media_url: str | None
    media_filename: str | None
    created_at: datetime
    edited_at: datetime | None
    is_deleted: bool = False
    reply_to: ReplyPreview | None = None

    class Config:
        from_attributes = True
