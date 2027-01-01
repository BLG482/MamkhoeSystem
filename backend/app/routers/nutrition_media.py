from typing import Annotated

from fastapi import APIRouter, Depends, Header, Path, Request
from fastapi.concurrency import run_in_threadpool

from app.core.deps import get_current_user, require_admin
from app.routers.image_upload import read_image
from app.services import nutrition_media_service


router = APIRouter(prefix="/api", tags=["Nutrition images"])
MealID = Annotated[int, Path(gt=0, le=2**63 - 1)]


@router.get("/nutrition/meal-media")
def list_media(_user: dict = Depends(get_current_user)):
    return nutrition_media_service.list_media()


@router.put("/admin/nutrition/meals/{meal_id}/media")
async def upload_media(meal_id: MealID, request: Request, x_current_media: str = Header(""),
                       _admin: dict = Depends(require_admin)):
    return await run_in_threadpool(nutrition_media_service.change_media, meal_id, x_current_media,
                                   await read_image(request))


@router.delete("/admin/nutrition/meals/{meal_id}/media")
def delete_media(meal_id: MealID, x_current_media: str = Header(""), _admin: dict = Depends(require_admin)):
    return nutrition_media_service.change_media(meal_id, x_current_media)
