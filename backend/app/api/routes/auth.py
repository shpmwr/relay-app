import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.database import get_db
from app.models.user import User
from app.schemas.user import TokenResponse, UserLogin, UserMe, UserRegister

logger = logging.getLogger("relay.auth")
router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: UserRegister, db: AsyncSession = Depends(get_db)):
    conflict_conditions = [User.username == payload.username]
    if payload.email:
        conflict_conditions.append(User.email == payload.email)
    if payload.phone_number:
        conflict_conditions.append(User.phone_number == payload.phone_number)

    existing = await db.execute(select(User).where(or_(*conflict_conditions)))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that username, email, or phone number already exists.",
        )

    user = User(
        username=payload.username,
        email=payload.email,
        phone_number=payload.phone_number,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
    )
    db.add(user)
    try:
        await db.commit()
    except Exception:
        await db.rollback()
        logger.exception("Failed to create user")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Registration failed.")
    await db.refresh(user)

    token = create_access_token(subject=str(user.id))
    return TokenResponse(access_token=token, user=UserMe.model_validate(user))


@router.post("/login", response_model=TokenResponse)
async def login(payload: UserLogin, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(User).where(
            or_(
                User.username == payload.identifier,
                User.email == payload.identifier,
                User.phone_number == payload.identifier,
            )
        )
    )
    user = result.scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username/email/phone or password.",
        )

    token = create_access_token(subject=str(user.id))
    return TokenResponse(access_token=token, user=UserMe.model_validate(user))


@router.get("/me", response_model=UserMe)
async def get_me(current_user: User = Depends(get_current_user)):
    return UserMe.model_validate(current_user)
