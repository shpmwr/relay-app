import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.serializers import user_to_public
from app.db.database import get_db
from app.models.block import UserBlock
from app.models.user import User
from app.schemas.user import UserMe, UserPublic, UserUpdate

router = APIRouter(prefix="/api/users", tags=["users"])


class ContactMatchRequest(BaseModel):
    phone_numbers: list[str] = Field(min_length=1, max_length=2000)


def _normalize_phone(raw: str) -> str:
    return "".join(ch for ch in raw if ch.isdigit() or ch == "+")


@router.get("/search", response_model=list[UserPublic])
async def search_users(
    q: str = Query(min_length=1, max_length=64),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    like_pattern = f"%{q.lower()}%"
    result = await db.execute(
        select(User).where(
            and_(
                User.id != current_user.id,
                (
                    User.username.ilike(like_pattern)
                    | User.display_name.ilike(like_pattern)
                    | User.phone_number.ilike(like_pattern)
                ),
            )
        ).limit(20)
    )
    users = result.scalars().all()
    return [user_to_public(u) for u in users]


@router.post("/match-contacts", response_model=list[UserPublic])
async def match_contacts(
    payload: ContactMatchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Given a list of phone numbers (e.g. from the device's contact picker,
    or typed in manually), returns which of them belong to registered Relay
    users - the same server-side "who's already on the app" lookup WhatsApp
    performs against your phone's contacts."""
    normalized = {_normalize_phone(p) for p in payload.phone_numbers if p.strip()}
    if not normalized:
        return []

    result = await db.execute(
        select(User).where(
            and_(User.id != current_user.id, User.phone_number.in_(normalized))
        )
    )
    return [user_to_public(u) for u in result.scalars().all()]


@router.patch("/me", response_model=UserMe)
async def update_me(
    payload: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.display_name is not None:
        current_user.display_name = payload.display_name
    if payload.status_text is not None:
        current_user.status_text = payload.status_text
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url
    if payload.last_seen_visibility is not None:
        current_user.last_seen_visibility = payload.last_seen_visibility
    if payload.read_receipts_enabled is not None:
        current_user.read_receipts_enabled = payload.read_receipts_enabled
    if payload.notification_sound_enabled is not None:
        current_user.notification_sound_enabled = payload.notification_sound_enabled

    await db.commit()
    await db.refresh(current_user)
    return UserMe.model_validate(current_user)


@router.get("/blocked", response_model=list[UserPublic])
async def list_blocked_users(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(User).join(UserBlock, UserBlock.blocked_id == User.id).where(
            UserBlock.blocker_id == current_user.id
        )
    )
    return [user_to_public(u) for u in result.scalars().all()]


@router.post("/{user_id}/block", status_code=status.HTTP_204_NO_CONTENT)
async def block_user(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="You can't block yourself.")

    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    existing = await db.execute(
        select(UserBlock).where(
            and_(UserBlock.blocker_id == current_user.id, UserBlock.blocked_id == user_id)
        )
    )
    if existing.scalar_one_or_none() is None:
        db.add(UserBlock(blocker_id=current_user.id, blocked_id=user_id))
        await db.commit()
    return None


@router.delete("/{user_id}/block", status_code=status.HTTP_204_NO_CONTENT)
async def unblock_user(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(
        select(UserBlock).where(
            and_(UserBlock.blocker_id == current_user.id, UserBlock.blocked_id == user_id)
        )
    )
    block = existing.scalar_one_or_none()
    if block is not None:
        await db.delete(block)
        await db.commit()
    return None
