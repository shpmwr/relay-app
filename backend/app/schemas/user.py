import re
import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

PHONE_PATTERN = re.compile(r"^\+?[1-9]\d{6,14}$")  # loose E.164-style validation


class UserRegister(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_\.]+$")
    email: EmailStr | None = None
    phone_number: str | None = Field(default=None, max_length=32)
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=64)

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        cleaned = value.strip().replace(" ", "").replace("-", "")
        if not PHONE_PATTERN.match(cleaned):
            raise ValueError("Enter a valid phone number, e.g. +14155552671.")
        return cleaned

    @model_validator(mode="after")
    def require_email_or_phone(self):
        if not self.email and not self.phone_number:
            raise ValueError("Provide either an email address or a phone number.")
        return self


class UserLogin(BaseModel):
    identifier: str  # username, email, or phone number
    password: str


class UserPublic(BaseModel):
    id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    status_text: str
    is_online: bool
    last_seen: datetime | None = None

    class Config:
        from_attributes = True


class UserMe(UserPublic):
    email: EmailStr | None = None
    phone_number: str | None = None
    last_seen_visibility: str = "everyone"
    read_receipts_enabled: bool = True
    notification_sound_enabled: bool = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserMe


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=64)
    status_text: str | None = Field(default=None, max_length=140)
    avatar_url: str | None = None
    last_seen_visibility: str | None = Field(default=None, pattern="^(everyone|nobody)$")
    read_receipts_enabled: bool | None = None
    notification_sound_enabled: bool | None = None
