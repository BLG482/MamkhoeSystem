from datetime import date, datetime, timezone
from fastapi import HTTPException

from app.core.calendar import local_today
from app.core.database import db_connection, db_transaction
from app.repositories import log_repo, plan_repo, profile_repo
from app.schemas.logging import FoodLogCreateRequest, WorkoutLogCreateRequest


def aggregate_daily_nutrition(items: list[dict]) -> dict:
    """
    Tổng hợp dinh dưỡng từ danh sách món thực tế.
    QUY TẮC BÁO CÁO (Mục 3.5.3b & 5.2.2):
    - Không bao giờ tự chuyển giá trị NULL (None) thành 0.
    - Nếu có ít nhất 1 món thiếu trường năng lượng/macro -> đánh dấu has_unknown_nutrition = True.
    - Nếu có ít nhất 1 món thiếu fiber_total_g -> đánh dấu all_fiber_known = False.
    """
    total_kcal = 0.0
    total_protein = 0.0
    total_carbs = 0.0
    total_fat = 0.0
    total_sodium = 0.0
    verified_fiber_min = 0.0
    has_unknown_nutrition = False
    all_fiber_known = True

    for item in items:
        kcal = item.get("energy_kcal")
        protein = item.get("protein_g")
        carbs = item.get("carbohydrate_g")
        fat = item.get("fat_g")
        sodium = item.get("sodium_mg")
        fiber_total = item.get("fiber_total_g")
        fiber_min = item.get("fiber_verified_min_g")

        if kcal is None or protein is None or carbs is None or fat is None:
            has_unknown_nutrition = True
        if kcal is not None:
            total_kcal += float(kcal)
        if protein is not None:
            total_protein += float(protein)
        if carbs is not None:
            total_carbs += float(carbs)
        if fat is not None:
            total_fat += float(fat)

        if sodium is not None:
            total_sodium += float(sodium)

        if fiber_total is None:
            all_fiber_known = False
        if fiber_min is not None:
            verified_fiber_min += float(fiber_min)
        elif fiber_total is not None:
            verified_fiber_min += float(fiber_total)

    return {
        "energy_kcal": round(total_kcal, 2),
        "protein_g": round(total_protein, 2),
        "carbohydrate_g": round(total_carbs, 2),
        "fat_g": round(total_fat, 2),
        "sodium_mg": round(total_sodium, 2),
        "fiber_verified_min_g": round(verified_fiber_min, 2),
        "has_unknown_nutrition": has_unknown_nutrition,
        "all_fiber_known": all_fiber_known,
    }


def create_food_log(account_id: int, req: FoodLogCreateRequest) -> dict:
    eaten_at = req.eaten_at or datetime.now(timezone.utc).replace(tzinfo=None)
    with db_transaction() as cur:
        if req.planned_meal_key:
            log_repo.soft_delete_existing_planned_food_log(
                cur, account_id, req.eaten_date, req.planned_meal_key
            )
        food_log_id = log_repo.insert_food_log(
            cur,
            account_id,
            {
                "planned_meal_id": req.planned_meal_id,
                "planned_meal_key": req.planned_meal_key,
                "eaten_date": req.eaten_date,
                "eaten_at": eaten_at,
                "result": req.result,
                "note": req.note,
            },
        )
        if req.result == "logged":
            for idx, item in enumerate(req.items, start=1):
                log_repo.insert_food_log_item(cur, food_log_id, idx, item.model_dump())

        logs = log_repo.list_food_logs(cur, account_id, req.eaten_date)
    all_items = [item for log in logs if log["result"] == "logged" for item in log["items"]]
    return {
        "food_log_id": food_log_id,
        "summary": aggregate_daily_nutrition(all_items),
        "logs": logs,
    }


def list_food_logs(account_id: int, eaten_date: date | None = None) -> dict:
    with db_connection() as cur:
        logs = log_repo.list_food_logs(cur, account_id, eaten_date)
    all_items = [item for log in logs if log["result"] == "logged" for item in log["items"]]
    return {
        "summary": aggregate_daily_nutrition(all_items),
        "logs": logs,
    }


def withdraw_food_log(account_id: int, food_log_id: int, eaten_date: date) -> dict:
    with db_transaction() as cur:
        affected = log_repo.withdraw_food_log(cur, account_id, food_log_id, eaten_date)
        if affected == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhật ký ăn uống.")
    return {"withdrawn": True, "food_log_id": food_log_id}


def create_workout_log(account_id: int, req: WorkoutLogCreateRequest) -> dict:
    with db_transaction() as cur:
        if req.planned_session_key:
            log_repo.soft_delete_existing_planned_workout_log(
                cur, account_id, req.workout_date, req.planned_session_key
            )
        workout_log_id = log_repo.insert_workout_log(
            cur,
            account_id,
            {
                "planned_session_id": req.planned_session_id,
                "planned_session_key": req.planned_session_key,
                "workout_date": req.workout_date,
                "result": req.result,
                "recording_mode": req.recording_mode,
                "actual_duration_seconds": req.actual_duration_seconds,
                "note": req.note,
            },
        )
        # Quick mode records only session outcome; never fabricates unverified set/rep rows
        if req.recording_mode == "detailed" and req.result != "skipped":
            for idx, ex in enumerate(req.exercises, start=1):
                ex_id = log_repo.insert_workout_exercise(
                    cur, workout_log_id, idx, ex.model_dump()
                )
                for s in ex.sets:
                    log_repo.insert_workout_set(cur, ex_id, s.model_dump())

        logs = log_repo.list_workout_logs(cur, account_id)
    return {"workout_log_id": workout_log_id, "logs": logs}


def list_workout_logs(account_id: int) -> list[dict]:
    with db_connection() as cur:
        return log_repo.list_workout_logs(cur, account_id)


def withdraw_workout_log(account_id: int, workout_log_id: int) -> dict:
    with db_transaction() as cur:
        affected = log_repo.withdraw_workout_log(cur, account_id, workout_log_id)
        if affected == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhật ký tập luyện.")
    return {"withdrawn": True, "workout_log_id": workout_log_id}


def get_progress_summary(account_id: int) -> dict:
    today = local_today()
    with db_connection() as cur:
        measurements = profile_repo.list_measurements(cur, account_id)
        goals = profile_repo.list_goals(cur, account_id)
        plans = plan_repo.list_plans(cur, account_id)
        food_logs = log_repo.list_food_logs(cur, account_id, today)
        workout_logs = log_repo.list_workout_logs(cur, account_id)

    all_food_items = [i for l in food_logs if l["result"] == "logged" for i in l["items"]]
    return {
        "today": str(today),
        "measurements": measurements,
        "active_goals": [g for g in goals if g["status"] == "active"],
        "current_plans": [p for p in plans if p["is_current"]],
        "today_nutrition_summary": aggregate_daily_nutrition(all_food_items),
        "recent_workout_logs_count": len(workout_logs),
    }
