import json
import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import and_, select

from app.api.deps import get_user_id_from_token
from app.db.database import AsyncSessionLocal
from app.models.chat import ChatParticipant
from app.models.user import User
from app.ws.manager import manager

logger = logging.getLogger("relay.ws.router")
router = APIRouter()


async def _get_chat_participant_ids(chat_id: uuid.UUID) -> list[uuid.UUID]:
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(ChatParticipant.user_id).where(ChatParticipant.chat_id == chat_id)
        )
        return [row[0] for row in result.all()]


async def _is_participant(chat_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(ChatParticipant).where(
                and_(ChatParticipant.chat_id == chat_id, ChatParticipant.user_id == user_id)
            )
        )
        return result.scalar_one_or_none() is not None


async def _set_online_status(user_id: uuid.UUID, is_online: bool) -> None:
    async with AsyncSessionLocal() as db:
        user = await db.get(User, user_id)
        if user is not None:
            user.is_online = is_online
            user.last_seen = datetime.now(timezone.utc)
            await db.commit()


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, token: str = Query(...)):
    user_id = await get_user_id_from_token(token)
    if user_id is None:
        await websocket.close(code=4401)
        return

    was_already_online = manager.is_online(user_id)
    await manager.connect(user_id, websocket)
    if not was_already_online:
        await _set_online_status(user_id, True)

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "data": {"detail": "Invalid JSON"}}))
                continue

            msg_type = payload.get("type")

            if msg_type == "typing":
                chat_id_raw = payload.get("chat_id")
                try:
                    chat_id = uuid.UUID(chat_id_raw)
                except (TypeError, ValueError):
                    continue
                if not await _is_participant(chat_id, user_id):
                    continue
                participant_ids = await _get_chat_participant_ids(chat_id)
                event = {
                    "type": "typing",
                    "data": {
                        "chat_id": str(chat_id),
                        "user_id": str(user_id),
                        "is_typing": bool(payload.get("is_typing", True)),
                    },
                }
                for pid in participant_ids:
                    if pid != user_id:
                        await manager.send_to_user(pid, event)

            elif msg_type in ("call_offer", "call_answer", "call_ice_candidate", "call_end", "call_decline"):
                # Pure signaling relay for WebRTC - the server never touches
                # audio/video itself, it just forwards the offer/answer/ICE
                # candidates between the two participants of a chat so their
                # browsers can establish a direct (or STUN-assisted) peer
                # connection. Scoped to 1:1 chats only.
                chat_id_raw = payload.get("chat_id")
                try:
                    chat_id = uuid.UUID(chat_id_raw)
                except (TypeError, ValueError):
                    continue
                if not await _is_participant(chat_id, user_id):
                    continue
                participant_ids = await _get_chat_participant_ids(chat_id)
                if len(participant_ids) != 2:
                    continue  # calling is only supported for 1:1 chats currently
                event = {
                    "type": msg_type,
                    "data": {
                        "chat_id": str(chat_id),
                        "from_user_id": str(user_id),
                        "payload": payload.get("payload"),
                    },
                }
                for pid in participant_ids:
                    if pid != user_id:
                        await manager.send_to_user(pid, event)

            elif msg_type == "ping":
                await websocket.send_text(json.dumps({"type": "pong", "data": {}}))

            else:
                logger.debug("Unhandled websocket message type: %s", msg_type)

    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("Unexpected error in websocket connection for user %s", user_id)
    finally:
        manager.disconnect(user_id, websocket)
        if not manager.is_online(user_id):
            await _set_online_status(user_id, False)
            # notify contacts that this user went offline is out of scope for MVP broadcast-to-all;
            # clients poll presence via user objects returned from REST endpoints and chat events.
