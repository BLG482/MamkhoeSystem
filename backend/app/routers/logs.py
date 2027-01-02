from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.schemas.logging import FoodLogBatchDeleteRequest, FoodLogCreateRequest, WorkoutLogCreateRequest, WorkoutDurationRequest
from app.services import logging_service
from app.services.diary_insights import diary_insights
from app.services.weekly_progress import weekly_progress
from app.services.behavior_service import behavior_report
from app.services.outlook_service import outlook_report

router = APIRouter(prefix="/api", tags=["4. Food Logs, Workout Logs & Progress"])


@router.post("/food-logs")
def create_food_log(req: FoodLogCreateRequest, current_user: dict = Depends(get_current_user)):
    return logging_service.create_food_log(current_user["account_id"], req)


@router.get("/food-logs")
def list_food_logs(
    eaten_date: Optional[date] = None, current_user: dict = Depends(get_current_user)
):
    return logging_service.list_food_logs(current_user["account_id"], eaten_date)


@router.post("/food-logs/batch-delete")
def delete_food_logs(req: FoodLogBatchDeleteRequest, current_user: dict = Depends(get_current_user)):
    return logging_service.delete_food_logs(current_user["account_id"], req)


@router.delete("/food-logs/{food_log_id}")
def withdraw_food_log(food_log_id: int, eaten_date: date, current_user: dict = Depends(get_current_user)):
    return logging_service.withdraw_food_log(current_user["account_id"], food_log_id, eaten_date)


@router.post("/workout-logs")
def create_workout_log(
    req: WorkoutLogCreateRequest, current_user: dict = Depends(get_current_user)
):
    return logging_service.create_workout_log(current_user["account_id"], req)


@router.get("/workout-logs")
def list_workout_logs(
    workout_date: Optional[date] = None,
    planned_session_key: Optional[str] = None,
    current_user: dict = Depends(get_current_user),
):
    return logging_service.list_workout_logs(
        current_user["account_id"],
        workout_date=workout_date,
        planned_session_key=planned_session_key,
    )


@router.put("/workout-logs/{workout_log_id}/duration")
def save_duration(workout_log_id: int, req: WorkoutDurationRequest, current_user: dict = Depends(get_current_user)):
    return logging_service.save_duration(current_user["account_id"], workout_log_id, req)


@router.get("/progress/diary")
def get_diary_insights(current_user: dict = Depends(get_current_user)):
    return diary_insights(current_user["account_id"])


@router.delete("/workout-logs/{workout_log_id}")
def withdraw_workout_log(workout_log_id: int, current_user: dict = Depends(get_current_user)):
    return logging_service.withdraw_workout_log(current_user["account_id"], workout_log_id)


@router.get("/progress")
def get_progress(current_user: dict = Depends(get_current_user)):
    return logging_service.get_progress_summary(current_user["account_id"])


@router.get("/progress/weekly")
def get_weekly_progress(current_user: dict = Depends(get_current_user)):
    return weekly_progress(current_user["account_id"])


@router.get("/progress/behavior")
def get_behavior_report(current_user: dict = Depends(get_current_user)):
    return behavior_report(current_user["account_id"])


@router.get("/progress/outlook")
def get_outlook(current_user: dict = Depends(get_current_user)):
    return outlook_report(current_user["account_id"])
