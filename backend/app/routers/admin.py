from typing import Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, StrictBool

from app.core.deps import require_admin
from app.schemas.admin import (
    AdminAccountCreateRequest,
    AdminAccountUpdateRequest,
    AdminFeedbackCreateRequest,
    AdminFeedbackUpdateRequest,
    AdminMealFeedbackModerationRequest,
    AdminGoalCreateRequest,
    AdminGoalUpdateRequest,
    AdminMeasurementCreateRequest,
    AdminMeasurementUpdateRequest,
    AdminPlanUpdateRequest,
    LockAccountRequest,
    UpdateAccountRoleRequest,
    WorkoutRetrainRequest,
    WorkoutRollbackRequest,
)
from app.schemas.exercises import ExerciseInput, ExerciseUpdate
from app.schemas.nutrition_catalog import NewCatalogMeal
from app.services import admin_service, exercise_service, recommendation_service

router = APIRouter(prefix="/api/admin", tags=["5. Admin"])


@router.get("/overview")
def get_admin_overview(_admin: dict = Depends(require_admin)):
    return admin_service.get_overview()


@router.get("/exercises")
def list_exercises(search: str = "", _admin: dict = Depends(require_admin)):
    return exercise_service.list_exercises(search)


@router.get("/nutrition/meals")
def list_nutrition_meals(_admin: dict = Depends(require_admin)):
    return recommendation_service.nutrition_meal_catalog()


@router.get("/nutrition/meals/ingredients")
def nutrition_meal_ingredients(_admin: dict = Depends(require_admin)):
    return recommendation_service.nutrition_meal_ingredients()


@router.post("/nutrition/meals", status_code=201)
def add_nutrition_meal(body: NewCatalogMeal, admin: dict = Depends(require_admin)):
    return recommendation_service.add_nutrition_meal(body, admin["account_id"])


@router.get("/nutrition/meals/{meal_id}")
def get_nutrition_meal(meal_id: int, _admin: dict = Depends(require_admin)):
    return recommendation_service.nutrition_meal_catalog(meal_id)


class MealAvailabilityUpdate(BaseModel):
    active: StrictBool


@router.put("/nutrition/meals/{meal_id}/availability")
def update_nutrition_meal_availability(meal_id: int, body: MealAvailabilityUpdate, _admin: dict = Depends(require_admin)):
    return recommendation_service.update_nutrition_meal_availability(meal_id, body.active)


@router.post("/exercises", status_code=201)
def create_exercise(item: ExerciseInput, _admin: dict = Depends(require_admin)):
    return exercise_service.save_exercise(item)


@router.put("/exercises/{exercise_id}")
def update_exercise(exercise_id: str, item: ExerciseUpdate, _admin: dict = Depends(require_admin)):
    return exercise_service.save_exercise(item, exercise_id)


@router.post("/exercises/sync")
def sync_exercises(_admin: dict = Depends(require_admin)):
    return exercise_service.sync_catalog()


# --- Accounts ---
@router.get("/accounts")
def list_accounts(
    search: Optional[str] = None,
    role: Optional[str] = None,
    locked: Optional[bool] = None,
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_accounts(search=search, role=role, locked=locked)


@router.post("/accounts", status_code=201)
def create_account(req: AdminAccountCreateRequest, _admin: dict = Depends(require_admin)):
    return admin_service.create_account_admin(req)


@router.put("/accounts/{account_id}")
def update_account(
    account_id: int, req: AdminAccountUpdateRequest, admin: dict = Depends(require_admin)
):
    return admin_service.update_account_admin(account_id, req, actor_id=admin["account_id"])


@router.delete("/accounts/{account_id}")
def delete_account(account_id: int, admin: dict = Depends(require_admin)):
    return admin_service.delete_account_admin(account_id, actor_id=admin["account_id"])


@router.patch("/accounts/{account_id}/lock")
def set_account_lock(
    account_id: int, req: LockAccountRequest, admin: dict = Depends(require_admin)
):
    return admin_service.set_account_lock(account_id, req, actor_id=admin["account_id"])


@router.patch("/accounts/{account_id}/role")
def set_account_role(
    account_id: int, req: UpdateAccountRoleRequest, admin: dict = Depends(require_admin)
):
    return admin_service.set_account_role(account_id, req, actor_id=admin["account_id"])


@router.post("/accounts/{account_id}/verify")
def verify_account_email(account_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.verify_account_email(account_id)


# --- Goals ---
@router.get("/goals")
def list_goals(
    domain: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_goals(domain=domain, status=status, search=search)


@router.post("/goals", status_code=201)
def create_goal(req: AdminGoalCreateRequest, _admin: dict = Depends(require_admin)):
    return admin_service.create_goal(req)


@router.put("/goals/{goal_id}")
def update_goal(goal_id: int, req: AdminGoalUpdateRequest, _admin: dict = Depends(require_admin)):
    return admin_service.update_goal(goal_id, req)


@router.delete("/goals/{goal_id}")
def delete_goal(goal_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.delete_goal(goal_id)


# --- Body Measurements ---
@router.get("/measurements")
def list_measurements(
    confirmed: Optional[bool] = None,
    search: Optional[str] = None,
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_measurements(confirmed=confirmed, search=search)


@router.post("/measurements", status_code=201)
def create_measurement(req: AdminMeasurementCreateRequest, _admin: dict = Depends(require_admin)):
    return admin_service.create_measurement(req)


@router.put("/measurements/{measurement_id}")
def update_measurement(
    measurement_id: int, req: AdminMeasurementUpdateRequest, _admin: dict = Depends(require_admin)
):
    return admin_service.update_measurement(measurement_id, req)


@router.delete("/measurements/{measurement_id}")
def delete_measurement(measurement_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.delete_measurement(measurement_id)


# --- Plans ---
@router.get("/plans")
def list_plans(
    domain: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_plans(domain=domain, status=status, search=search)


@router.get("/plans/{plan_id}")
def get_plan_detail(plan_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.get_plan_detail_admin(plan_id)


@router.put("/plans/{plan_id}")
def update_plan(plan_id: int, req: AdminPlanUpdateRequest, _admin: dict = Depends(require_admin)):
    return admin_service.update_plan_admin(plan_id, req)


@router.post("/plans/{plan_id}/stop")
def stop_plan(plan_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.stop_plan_admin(plan_id)


@router.delete("/plans/{plan_id}")
def delete_plan(plan_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.delete_plan_admin(plan_id)


# --- Feedbacks ---
@router.get("/feedbacks")
def list_feedbacks(
    kind: Optional[str] = None,
    sentiment: Optional[str] = None,
    search: Optional[str] = None,
    rating: Optional[int] = Query(default=None, ge=1, le=5),
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_feedbacks(kind=kind, sentiment=sentiment, search=search, rating=rating)


@router.post("/feedbacks", status_code=201)
def create_feedback(req: AdminFeedbackCreateRequest, _admin: dict = Depends(require_admin)):
    return admin_service.create_feedback_admin(req)


@router.put("/feedbacks/meal/{feedback_id}/moderation")
def moderate_meal_feedback(feedback_id: int, req: AdminMealFeedbackModerationRequest, _admin: dict = Depends(require_admin)):
    return admin_service.moderate_meal_feedback(feedback_id, req.flag, req.value)


@router.put("/feedbacks/{kind}/{feedback_id}")
def update_feedback(
    kind: str,
    feedback_id: int,
    req: AdminFeedbackUpdateRequest,
    _admin: dict = Depends(require_admin),
):
    return admin_service.update_feedback(kind, feedback_id, req)


@router.delete("/feedbacks/{kind}/{feedback_id}")
def delete_feedback(kind: str, feedback_id: int, _admin: dict = Depends(require_admin)):
    return admin_service.delete_feedback(kind, feedback_id)


# --- Recommendation Requests ---
@router.get("/requests")
def list_recommendation_requests(
    domain: Optional[str] = None,
    execution_status: Optional[str] = None,
    search: Optional[str] = None,
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_recommendation_requests(domain, execution_status, search)


@router.get("/ai/nutrition/status")
def get_nutrition_ai_status(_admin: dict = Depends(require_admin)):
    return admin_service.get_nutrition_ai_status()


@router.get("/requests/nutrition/{request_id}/snapshot")
def nutrition_request_snapshot(request_id: str, _admin: dict = Depends(require_admin)):
    return admin_service.nutrition_request_snapshot(request_id)


@router.delete("/requests/{request_id}")
def delete_recommendation_request(request_id: str, _admin: dict = Depends(require_admin)):
    return admin_service.delete_recommendation_request(request_id)


# --- AI Ops ---
@router.get("/ai/status")
def get_workout_ai_status(_admin: dict = Depends(require_admin)):
    return admin_service.get_workout_ai_status()


@router.post("/ai/retrain")
def retrain_workout_ai(req: WorkoutRetrainRequest, _admin: dict = Depends(require_admin)):
    return admin_service.retrain_workout_ai(req)


@router.post("/ai/reload")
def reload_workout_catalog(_admin: dict = Depends(require_admin)):
    return admin_service.reload_workout_catalog()


@router.post("/ai/rollback")
def rollback_workout_ai(req: WorkoutRollbackRequest, _admin: dict = Depends(require_admin)):
    return admin_service.rollback_workout_ai(req)
