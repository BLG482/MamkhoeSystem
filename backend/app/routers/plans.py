from typing import Optional
from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.schemas.recommendation import (
    NutritionRecommendRequest,
    NutritionChoiceRequest,
    NutritionSwapRequest,
    PlanActionRequest,
    PlanFeedbackRequest,
    RescheduleSessionRequest,
    SwapExerciseRequest,
    WorkoutRecommendRequest,
)
from app.services import recommendation_service

router = APIRouter(prefix="/api", tags=["3. Recommendations & Plans"])


@router.post("/recommendations/nutrition")
def recommend_nutrition(
    req: NutritionRecommendRequest, current_user: dict = Depends(get_current_user)
):
    return recommendation_service.request_nutrition_plan(current_user["account_id"], req)


@router.post("/recommendations/nutrition/choice")
def nutrition_choice(req: NutritionChoiceRequest, current_user: dict = Depends(get_current_user)):
    return recommendation_service.nutrition_choice(current_user["account_id"], req)


@router.post("/recommendations/nutrition/{plan_id}/swap")
def swap_nutrition(plan_id: int, req: NutritionSwapRequest, current_user: dict = Depends(get_current_user)):
    return recommendation_service.swap_nutrition(current_user["account_id"], plan_id, req)


@router.get("/recommendations/nutrition/catalog")
def nutrition_catalog(current_user: dict = Depends(get_current_user)):
    return recommendation_service.nutrition_catalog()


@router.post("/recommendations/workout")
def recommend_workout(
    req: WorkoutRecommendRequest, current_user: dict = Depends(get_current_user)
):
    return recommendation_service.request_workout_plan(current_user["account_id"], req)


@router.get("/plans")
def list_plans(domain: Optional[str] = None, current_user: dict = Depends(get_current_user)):
    return recommendation_service.list_plans(current_user["account_id"], domain)


@router.get("/plans/{plan_id}")
def get_plan_detail(plan_id: int, current_user: dict = Depends(get_current_user)):
    return recommendation_service.get_plan_detail(current_user["account_id"], plan_id)


@router.post("/plans/{plan_id}/apply")
def apply_plan(
    plan_id: int,
    req: PlanActionRequest = PlanActionRequest(),
    current_user: dict = Depends(get_current_user),
):
    return recommendation_service.apply_plan(current_user["account_id"], plan_id, req)


@router.post("/plans/{plan_id}/stop")
def stop_plan(
    plan_id: int,
    req: PlanActionRequest = PlanActionRequest(),
    current_user: dict = Depends(get_current_user),
):
    return recommendation_service.stop_plan(current_user["account_id"], plan_id, req)


@router.put("/plans/{plan_id}/feedback")
def upsert_feedback(
    plan_id: int, req: PlanFeedbackRequest, current_user: dict = Depends(get_current_user)
):
    return recommendation_service.upsert_feedback(current_user["account_id"], plan_id, req)


@router.put("/plans/{plan_id}/sessions/{session_key}/date")
def reschedule_session(
    plan_id: int,
    session_key: str,
    req: RescheduleSessionRequest,
    current_user: dict = Depends(get_current_user),
):
    return recommendation_service.reschedule_session(
        current_user["account_id"], plan_id, session_key, req
    )


@router.get("/plans/{plan_id}/exercises/{planned_exercise_id}/swap-options")
def get_exercise_swap_options(
    plan_id: int,
    planned_exercise_id: int,
    current_user: dict = Depends(get_current_user),
):
    return recommendation_service.get_swap_options(
        current_user["account_id"], plan_id, planned_exercise_id
    )


@router.post("/plans/{plan_id}/exercises/{planned_exercise_id}/swap")
def swap_planned_exercise(
    plan_id: int,
    planned_exercise_id: int,
    req: SwapExerciseRequest = SwapExerciseRequest(),
    current_user: dict = Depends(get_current_user),
):
    return recommendation_service.swap_planned_exercise(
        current_user["account_id"], plan_id, planned_exercise_id, req
    )
