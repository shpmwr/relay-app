"""
Central application configuration.

All values are loaded from environment variables (via a .env file in local
development, or real environment variables in production/containers).
"""
from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://relay:relay_dev_password@localhost:5432/relay_db"

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Managed Postgres hosts (Render, Railway, Heroku, etc.) hand out a
        plain postgres:// or postgresql:// DSN. SQLAlchemy's async engine
        needs the asyncpg driver named explicitly, so we rewrite it here
        instead of requiring you to hand-edit the connection string."""
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+asyncpg://", 1)
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+asyncpg://", 1)
        return value

    # JWT / auth
    JWT_SECRET_KEY: str = "insecure-dev-secret-change-me"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # At-rest message encryption (server-held key - see app/core/crypto.py for
    # exactly what this does and doesn't protect against).
    ENCRYPTION_KEY: str = "fRqpc1gqwx-1nDVLSifK5j14DNdBHjvybGerJCAuGqI="

    # Media
    MEDIA_ROOT: str = "./media"
    MAX_UPLOAD_MB: int = 25

    # App metadata
    APP_NAME: str = "Relay"
    ENV: str = "development"

    @property
    def cors_origins_list(self) -> List[str]:
        raw = self.CORS_ORIGINS.strip()
        if raw == "*":
            return ["*"]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
