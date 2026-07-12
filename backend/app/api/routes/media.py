import logging
import os
import uuid

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status

from app.api.deps import get_current_user
from app.core.config import settings
from app.models.user import User

logger = logging.getLogger("relay.media")
router = APIRouter(prefix="/api/media", tags=["media"])

ALLOWED_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp",  # images
    ".mp4", ".mov", ".webm",  # video
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".txt", ".zip",  # files
    ".mp3", ".wav", ".ogg", ".m4a",  # audio
}


@router.post("/upload")
async def upload_media(
    file: UploadFile,
    current_user: User = Depends(get_current_user),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"File type '{ext}' is not allowed.",
        )

    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    os.makedirs(settings.MEDIA_ROOT, exist_ok=True)

    stored_name = f"{uuid.uuid4().hex}{ext}"
    destination = os.path.join(settings.MEDIA_ROOT, stored_name)

    size = 0
    try:
        async with aiofiles.open(destination, "wb") as out_file:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    await out_file.close()
                    os.remove(destination)
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds the {settings.MAX_UPLOAD_MB}MB limit.",
                    )
                await out_file.write(chunk)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to store uploaded file")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Upload failed.")

    return {
        "media_url": f"/media/{stored_name}",
        "media_filename": file.filename,
        "size_bytes": size,
    }
