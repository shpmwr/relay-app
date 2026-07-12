import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.core.crypto import decrypt_text, encrypt_text
from app.core.serializers import user_to_public
from app.db.database import get_db
from app.models.block import UserBlock
from app.models.chat import Chat, ChatParticipant
from app.models.message import Message, MessageStatus
from app.models.user import User
from app.schemas.chat import ChatCreate, ChatPublic, ChatUpdate, MuteUpdate, ParticipantsAdd
from app.schemas.message import MessageCreate, MessagePublic, ReplyPreview
from app.ws.manager import manager

router = APIRouter(prefix="/api/chats", tags=["chats"])


async def _load_chat_with_relations(db: AsyncSession, chat_id: uuid.UUID) -> Chat | None:
    result = await db.execute(
        select(Chat)
        .options(selectinload(Chat.participants).selectinload(ChatParticipant.user))
        .where(Chat.id == chat_id)
    )
    return result.scalar_one_or_none()


def _build_reply_preview(reply_message: Message | None) -> ReplyPreview | None:
    if reply_message is None:
        return None
    if reply_message.is_deleted:
        text = "This message was deleted"
    elif reply_message.message_type == "image":
        text = "Photo"
    elif reply_message.message_type == "file":
        text = reply_message.media_filename or "File"
    else:
        text = decrypt_text(reply_message.content) or ""
    return ReplyPreview(
        id=reply_message.id,
        sender_display_name=reply_message.sender.display_name,
        preview_text=text[:120],
    )


def _message_to_public(message: Message, reply_message: Message | None = None) -> MessagePublic:
    return MessagePublic(
        id=message.id,
        chat_id=message.chat_id,
        sender=user_to_public(message.sender),
        message_type=message.message_type,
        content=None if message.is_deleted else decrypt_text(message.content),
        media_url=None if message.is_deleted else message.media_url,
        media_filename=None if message.is_deleted else message.media_filename,
        created_at=message.created_at,
        edited_at=message.edited_at,
        is_deleted=message.is_deleted,
        reply_to=_build_reply_preview(reply_message),
    )


async def _serialize_chat(db: AsyncSession, chat: Chat, viewer_id: uuid.UUID) -> ChatPublic:
    participant_row = next((p for p in chat.participants if p.user_id == viewer_id), None)
    last_read_at = participant_row.last_read_at if participant_row else None
    cleared_at = participant_row.cleared_at if participant_row else None
    visible_since = cleared_at or datetime.fromtimestamp(0, tz=timezone.utc)

    last_msg_result = await db.execute(
        select(Message)
        .options(selectinload(Message.sender))
        .where(and_(Message.chat_id == chat.id, Message.created_at > visible_since))
        .order_by(Message.created_at.desc())
        .limit(1)
    )
    last_message = last_msg_result.scalar_one_or_none()

    unread_query = select(func.count(Message.id)).where(
        and_(
            Message.chat_id == chat.id,
            Message.sender_id != viewer_id,
            Message.created_at > (last_read_at or visible_since),
            Message.created_at > visible_since,
        )
    )
    unread_count = (await db.execute(unread_query)).scalar_one()

    data = {
        "id": chat.id,
        "is_group": chat.is_group,
        "name": chat.name,
        "avatar_url": chat.avatar_url,
        "created_at": chat.created_at,
        "participants": [
            {"user": user_to_public(p.user), "role": p.role} for p in chat.participants
        ],
        "last_message": _message_to_public(last_message) if last_message else None,
        "unread_count": unread_count,
        "muted": participant_row.muted if participant_row else False,
    }
    return ChatPublic.model_validate(data)


async def _require_participant(db: AsyncSession, chat_id: uuid.UUID, user_id: uuid.UUID) -> ChatParticipant:
    result = await db.execute(
        select(ChatParticipant).where(
            and_(ChatParticipant.chat_id == chat_id, ChatParticipant.user_id == user_id)
        )
    )
    participant = result.scalar_one_or_none()
    if participant is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a participant of this chat.")
    return participant


@router.post("", response_model=ChatPublic, status_code=status.HTTP_201_CREATED)
async def create_chat(
    payload: ChatCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant_ids = set(payload.participant_ids)
    participant_ids.add(current_user.id)

    if not payload.is_group and len(participant_ids) == 2:
        other_id = next(pid for pid in participant_ids if pid != current_user.id)

        block_check = await db.execute(
            select(UserBlock).where(
                and_(UserBlock.blocker_id == other_id, UserBlock.blocked_id == current_user.id)
            )
        )
        if block_check.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can't start a conversation with this user.",
            )

        existing_result = await db.execute(
            select(Chat)
            .join(ChatParticipant, Chat.id == ChatParticipant.chat_id)
            .where(Chat.is_group.is_(False))
            .group_by(Chat.id)
        )
        candidate_chats = existing_result.scalars().unique().all()
        for candidate in candidate_chats:
            full = await _load_chat_with_relations(db, candidate.id)
            member_ids = {p.user_id for p in full.participants}
            if member_ids == participant_ids:
                my_row = next((p for p in full.participants if p.user_id == current_user.id), None)
                if my_row and my_row.hidden:
                    my_row.hidden = False
                    await db.commit()
                return await _serialize_chat(db, full, current_user.id)

    users_result = await db.execute(select(User).where(User.id.in_(participant_ids)))
    found_users = users_result.scalars().all()
    if len(found_users) != len(participant_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="One or more users not found.")

    if payload.is_group and not payload.name:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Group chats require a name.")

    chat = Chat(is_group=payload.is_group, name=payload.name, created_by=current_user.id)
    db.add(chat)
    await db.flush()

    for pid in participant_ids:
        role = "admin" if (pid == current_user.id and payload.is_group) else "member"
        db.add(ChatParticipant(chat_id=chat.id, user_id=pid, role=role))

    await db.commit()

    full_chat = await _load_chat_with_relations(db, chat.id)
    serialized = await _serialize_chat(db, full_chat, current_user.id)

    payload_event = {"type": "chat_created", "data": serialized.model_dump(mode="json")}
    await manager.broadcast_to_users(list(participant_ids), payload_event)

    return serialized


@router.get("", response_model=list[ChatPublic])
async def list_chats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Chat)
        .join(ChatParticipant, Chat.id == ChatParticipant.chat_id)
        .options(selectinload(Chat.participants).selectinload(ChatParticipant.user))
        .where(and_(ChatParticipant.user_id == current_user.id, ChatParticipant.hidden.is_(False)))
    )
    chats = result.scalars().unique().all()

    serialized = [await _serialize_chat(db, c, current_user.id) for c in chats]
    serialized.sort(
        key=lambda c: c.last_message.created_at if c.last_message else c.created_at,
        reverse=True,
    )
    return serialized


@router.get("/{chat_id}/messages", response_model=list[MessagePublic])
async def list_messages(
    chat_id: uuid.UUID,
    before: datetime | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant = await _require_participant(db, chat_id, current_user.id)
    visible_since = participant.cleared_at or datetime.fromtimestamp(0, tz=timezone.utc)

    query = select(Message).options(selectinload(Message.sender)).where(
        and_(Message.chat_id == chat_id, Message.created_at > visible_since)
    )
    if before is not None:
        query = query.where(Message.created_at < before)
    query = query.order_by(Message.created_at.desc()).limit(limit)

    result = await db.execute(query)
    messages = list(reversed(result.scalars().all()))

    reply_ids = {m.reply_to_id for m in messages if m.reply_to_id is not None}
    reply_lookup: dict[uuid.UUID, Message] = {}
    if reply_ids:
        reply_result = await db.execute(
            select(Message).options(selectinload(Message.sender)).where(Message.id.in_(reply_ids))
        )
        reply_lookup = {m.id: m for m in reply_result.scalars().all()}

    return [_message_to_public(m, reply_lookup.get(m.reply_to_id)) for m in messages]


@router.post("/{chat_id}/messages", response_model=MessagePublic, status_code=status.HTTP_201_CREATED)
async def send_message(
    chat_id: uuid.UUID,
    payload: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_participant(db, chat_id, current_user.id)

    chat = await _load_chat_with_relations(db, chat_id)
    if chat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")

    if not chat.is_group:
        other = next((p for p in chat.participants if p.user_id != current_user.id), None)
        if other is not None:
            block_check = await db.execute(
                select(UserBlock).where(
                    and_(UserBlock.blocker_id == other.user_id, UserBlock.blocked_id == current_user.id)
                )
            )
            if block_check.scalar_one_or_none() is not None:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can't message this user.")

    if payload.message_type == "text" and not (payload.content and payload.content.strip()):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Message content is empty.")
    if payload.message_type in ("image", "file") and not payload.media_url:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Media URL is required.")

    reply_message = None
    if payload.reply_to_id is not None:
        reply_result = await db.execute(
            select(Message).options(selectinload(Message.sender)).where(
                and_(Message.id == payload.reply_to_id, Message.chat_id == chat_id)
            )
        )
        reply_message = reply_result.scalar_one_or_none()
        if reply_message is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="The message you're replying to wasn't found.")

    message = Message(
        chat_id=chat_id,
        sender_id=current_user.id,
        message_type=payload.message_type,
        content=encrypt_text(payload.content),
        media_url=payload.media_url,
        media_filename=payload.media_filename,
        reply_to_id=payload.reply_to_id,
    )
    db.add(message)
    await db.flush()

    for p in chat.participants:
        if p.user_id != current_user.id:
            db.add(MessageStatus(message_id=message.id, user_id=p.user_id, status="delivered"))
        if p.hidden:
            p.hidden = False

    await db.commit()
    await db.refresh(message)

    result = await db.execute(
        select(Message).options(selectinload(Message.sender)).where(Message.id == message.id)
    )
    full_message = result.scalar_one()
    serialized = _message_to_public(full_message, reply_message)

    participant_ids = [p.user_id for p in chat.participants]
    event = {"type": "message", "data": serialized.model_dump(mode="json")}
    await manager.broadcast_to_users(participant_ids, event)

    return serialized


@router.delete("/{chat_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_message(
    chat_id: uuid.UUID,
    message_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_participant(db, chat_id, current_user.id)

    result = await db.execute(
        select(Message).where(and_(Message.id == message_id, Message.chat_id == chat_id))
    )
    message = result.scalar_one_or_none()
    if message is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    if message.sender_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own messages.")

    message.is_deleted = True
    message.content = None
    message.media_url = None
    message.media_filename = None
    await db.commit()

    participants_result = await db.execute(
        select(ChatParticipant.user_id).where(ChatParticipant.chat_id == chat_id)
    )
    participant_ids = [row[0] for row in participants_result.all()]
    await manager.broadcast_to_users(
        participant_ids,
        {"type": "message_deleted", "data": {"chat_id": str(chat_id), "message_id": str(message_id)}},
    )
    return None


@router.patch("/{chat_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(
    chat_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant = await _require_participant(db, chat_id, current_user.id)
    participant.last_read_at = datetime.now(timezone.utc)

    if current_user.read_receipts_enabled:
        unread_result = await db.execute(
            select(MessageStatus)
            .join(Message, Message.id == MessageStatus.message_id)
            .where(
                and_(
                    Message.chat_id == chat_id,
                    MessageStatus.user_id == current_user.id,
                    MessageStatus.status != "read",
                )
            )
        )
        statuses = unread_result.scalars().all()
        for s in statuses:
            s.status = "read"
            s.updated_at = datetime.now(timezone.utc)

    await db.commit()

    if current_user.read_receipts_enabled:
        other_participants = await db.execute(
            select(ChatParticipant.user_id).where(
                and_(ChatParticipant.chat_id == chat_id, ChatParticipant.user_id != current_user.id)
            )
        )
        other_ids = [row[0] for row in other_participants.all()]
        await manager.broadcast_to_users(
            other_ids,
            {"type": "read_receipt", "data": {"chat_id": str(chat_id), "user_id": str(current_user.id)}},
        )
    return None


@router.patch("/{chat_id}", response_model=ChatPublic)
async def update_chat(
    chat_id: uuid.UUID,
    payload: ChatUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_participant(db, chat_id, current_user.id)
    chat = await _load_chat_with_relations(db, chat_id)
    if chat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")
    if not chat.is_group:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Only group chats can be renamed or re-imaged.")

    if payload.name is not None:
        chat.name = payload.name
    if payload.avatar_url is not None:
        chat.avatar_url = payload.avatar_url

    await db.commit()
    chat = await _load_chat_with_relations(db, chat_id)
    serialized = await _serialize_chat(db, chat, current_user.id)

    participant_ids = [p.user_id for p in chat.participants]
    await manager.broadcast_to_users(
        participant_ids, {"type": "chat_updated", "data": serialized.model_dump(mode="json")}
    )
    return serialized


@router.patch("/{chat_id}/mute", response_model=ChatPublic)
async def mute_chat(
    chat_id: uuid.UUID,
    payload: MuteUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant = await _require_participant(db, chat_id, current_user.id)
    participant.muted = payload.muted
    await db.commit()
    chat = await _load_chat_with_relations(db, chat_id)
    return await _serialize_chat(db, chat, current_user.id)


@router.post("/{chat_id}/clear", status_code=status.HTTP_204_NO_CONTENT)
async def clear_chat(
    chat_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant = await _require_participant(db, chat_id, current_user.id)
    participant.cleared_at = datetime.now(timezone.utc)
    await db.commit()
    return None


@router.delete("/{chat_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_chat(
    chat_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant = await _require_participant(db, chat_id, current_user.id)
    participant.hidden = True
    await db.commit()
    return None


@router.post("/{chat_id}/participants", response_model=ChatPublic, status_code=status.HTTP_201_CREATED)
async def add_participants(
    chat_id: uuid.UUID,
    payload: ParticipantsAdd,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    membership = await _require_participant(db, chat_id, current_user.id)
    chat = await _load_chat_with_relations(db, chat_id)
    if chat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")
    if not chat.is_group:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Cannot add members to a direct message.")
    if membership.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only group admins can add members.")

    existing_ids = {p.user_id for p in chat.participants}
    new_ids = [uid for uid in payload.user_ids if uid not in existing_ids]
    if not new_ids:
        return await _serialize_chat(db, chat, current_user.id)

    users_result = await db.execute(select(User).where(User.id.in_(new_ids)))
    found_users = users_result.scalars().all()
    if len(found_users) != len(new_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="One or more users not found.")

    for uid in new_ids:
        db.add(ChatParticipant(chat_id=chat_id, user_id=uid, role="member"))
    await db.commit()

    chat = await _load_chat_with_relations(db, chat_id)
    serialized = await _serialize_chat(db, chat, current_user.id)
    all_ids = [p.user_id for p in chat.participants]
    await manager.broadcast_to_users(all_ids, {"type": "chat_updated", "data": serialized.model_dump(mode="json")})
    return serialized


@router.delete("/{chat_id}/participants/{user_id}", response_model=ChatPublic)
async def remove_participant(
    chat_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    membership = await _require_participant(db, chat_id, current_user.id)
    chat = await _load_chat_with_relations(db, chat_id)
    if chat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")
    if not chat.is_group:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Cannot remove members from a direct message.")

    is_self_leaving = user_id == current_user.id
    if not is_self_leaving and membership.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only group admins can remove other members.")

    target = next((p for p in chat.participants if p.user_id == user_id), None)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="That user is not in this group.")

    remaining_ids = [p.user_id for p in chat.participants if p.user_id != user_id]

    await db.delete(target)
    await db.commit()

    if remaining_ids:
        chat = await _load_chat_with_relations(db, chat_id)
        serialized = await _serialize_chat(db, chat, current_user.id)
        await manager.broadcast_to_users(
            remaining_ids, {"type": "chat_updated", "data": serialized.model_dump(mode="json")}
        )
        await manager.broadcast_to_users([user_id], {"type": "chat_removed", "data": {"chat_id": str(chat_id)}})
        return serialized
    else:
        await manager.broadcast_to_users([user_id], {"type": "chat_removed", "data": {"chat_id": str(chat_id)}})
        return ChatPublic(
            id=chat_id, is_group=True, name=chat.name, avatar_url=chat.avatar_url,
            created_at=chat.created_at, participants=[], last_message=None, unread_count=0, muted=False,
        )
