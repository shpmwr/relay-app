import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import auth, chats, media, users
from app.core.config import settings
from app.db.database import init_models
from app.ws.router import router as ws_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("relay.main")

app = FastAPI(
    title=f"{settings.APP_NAME} API",
    description="Backend API for Relay - a real-time messaging platform.",
    version="1.0.0",
)

_cors_origins = settings.cors_origins_list
_allow_all_origins = _cors_origins == ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    # Bearer tokens go in the Authorization header, not cookies, so we don't
    # need credentialed CORS - that lets us safely support a wildcard origin
    # (useful for reaching the API from any device on your LAN) without
    # violating the spec, which forbids combining "*" with credentials.
    allow_credentials=not _allow_all_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(chats.router)
app.include_router(media.router)
app.include_router(ws_router)

import os

os.makedirs(settings.MEDIA_ROOT, exist_ok=True)
app.mount("/media", StaticFiles(directory=settings.MEDIA_ROOT), name="media")


@app.on_event("startup")
async def on_startup():
    logger.info("Starting %s API in %s mode", settings.APP_NAME, settings.ENV)
    await init_models()


@app.get("/api/health", tags=["health"])
async def health_check():
    return {"status": "ok", "app": settings.APP_NAME}
