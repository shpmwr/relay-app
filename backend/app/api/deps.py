import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access_token
from app.db.database import get_db
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

CREDENTIALS_EXCEPTION = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)


async def get_current_user(
    token: str | None = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if token is None:
        raise CREDENTIALS_EXCEPTION
    user_id_str = decode_access_token(token)
    if user_id_str is None:
        raise CREDENTIALS_EXCEPTION
    try:
        user_id = uuid.UUID(user_id_str)
    except ValueError:
        raise CREDENTIALS_EXCEPTION
    user = await db.get(User, user_id)
    if user is None:
        raise CREDENTIALS_EXCEPTION
    return user


async def get_user_id_from_token(token: str) -> uuid.UUID | None:
    """Used by the WebSocket endpoint, which cannot use the OAuth2PasswordBearer dependency."""
    user_id_str = decode_access_token(token)
    if user_id_str is None:
        return None
    try:
        return uuid.UUID(user_id_str)
    except ValueError:
        return None
