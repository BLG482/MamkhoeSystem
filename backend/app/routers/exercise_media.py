from typing import Literal

from fastapi import APIRouter, Depends, Header, Request
from fastapi.concurrency import run_in_threadpool

from app.core.deps import get_current_user, require_admin
from app.routers.image_upload import read_image
from app.services import media_service

router = APIRouter(prefix="/api", tags=["Exercise images"])
Slot = Literal["start", "end"]


@router.get("/exercise-media")
def list_media(include_sources: bool = False, _user: dict = Depends(get_current_user)):
    return media_service.list_media(include_sources)


@router.put("/admin/exercises/{exercise_id}/media/{slot}")
async def upload_media(exercise_id: str, slot: Slot, request: Request,
                       x_current_media: str = Header(""), _admin: dict = Depends(require_admin)):
    return await run_in_threadpool(media_service.change_media, exercise_id, slot, x_current_media,
                                   await read_image(request))


@router.delete("/admin/exercises/{exercise_id}/media/{slot}")
def delete_media(exercise_id: str, slot: Slot, x_current_media: str = Header(""),
                 _admin: dict = Depends(require_admin)):
    return media_service.change_media(exercise_id, slot, x_current_media)
