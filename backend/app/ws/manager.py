"""
In-memory WebSocket connection manager.

Tracks active connections per user id and provides helpers to broadcast
events to specific users or to every participant of a chat. This is a
single-process implementation; for horizontal scaling, swap the in-memory
dict for a Redis pub/sub backed fan-out.
"""
import json
import logging
import uuid
from collections import defaultdict

from fastapi import WebSocket

logger = logging.getLogger("relay.ws")


class ConnectionManager:
    def __init__(self) -> None:
        # a user may have multiple tabs/devices open at once
        self.active_connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: uuid.UUID, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections[user_id].add(websocket)
        logger.info("User %s connected (%d active sockets)", user_id, len(self.active_connections[user_id]))

    def disconnect(self, user_id: uuid.UUID, websocket: WebSocket) -> None:
        connections = self.active_connections.get(user_id)
        if connections and websocket in connections:
            connections.remove(websocket)
        if connections is not None and not connections:
            del self.active_connections[user_id]
        logger.info("User %s disconnected", user_id)

    def is_online(self, user_id: uuid.UUID) -> bool:
        return bool(self.active_connections.get(user_id))

    async def send_to_user(self, user_id: uuid.UUID, payload: dict) -> None:
        connections = list(self.active_connections.get(user_id, ()))
        message = json.dumps(payload, default=str)
        for connection in connections:
            try:
                await connection.send_text(message)
            except Exception:
                logger.exception("Failed to send message to a socket for user %s", user_id)

    async def broadcast_to_users(self, user_ids: list[uuid.UUID], payload: dict) -> None:
        for user_id in user_ids:
            await self.send_to_user(user_id, payload)


manager = ConnectionManager()
