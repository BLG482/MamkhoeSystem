from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.core.deps import get_current_user
from app.schemas.health import (
    Consent, Event, ExerciseFeedback, MealFeedback, Nutrition, Preferences, Workout,
)
from app.services import health_service as service

router = APIRouter(prefix="/api", tags=["6. Health profiles & feedback"])


def account_id(user: dict = Depends(get_current_user)):
    return user["account_id"]


Owner = Annotated[int, Depends(account_id)]


@router.get("/nutrition/profile")
def get_nutrition(uid: Owner):
    return service.profile(uid, Nutrition)


@router.put("/nutrition/profile")
def put_nutrition(uid: Owner, req: Nutrition):
    return service.profile(uid, Nutrition, req)


@router.get("/nutrition/preferences")
def get_preferences(uid: Owner):
    return service.preferences(uid)


@router.put("/nutrition/preferences")
def put_preferences(uid: Owner, req: Preferences):
    return service.preferences(uid, req)


@router.get("/workout/profile")
def get_workout(uid: Owner):
    return service.profile(uid, Workout)


@router.put("/workout/profile")
def put_workout(uid: Owner, req: Workout):
    return service.profile(uid, Workout, req)


@router.put("/profile/training-consent")
def consent(uid: Owner, req: Consent):
    return service.consent(uid, req)


@router.put("/feedback/meals/{planned_meal_id}")
def meal_feedback(uid: Owner, planned_meal_id: int, req: MealFeedback):
    return service.feedback(uid, planned_meal_id, req)


@router.put("/feedback/exercises/{planned_exercise_id}")
def exercise_feedback(uid: Owner, planned_exercise_id: int, req: ExerciseFeedback):
    return service.feedback(uid, planned_exercise_id, req)


@router.post("/events", status_code=201, responses={200: {"description": "Đã ghi nhận"}})
def event(uid: Owner, req: Event, response: Response):
    event_id, created = service.event(uid, req)
    if not created:
        response.status_code = 200
    return {"event_id": event_id}
