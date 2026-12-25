from datetime import timedelta
import json
import uuid

from fastapi import HTTPException, status

from app.adapters import recommendation as adapter
from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
from app.intelligence.feedback_nlp import classify_feedback
from app.processors import NutritionProcessor, WorkoutProcessor
from app.repositories import health_repo, plan_repo, profile_repo
from app.schemas.health import Nutrition, Workout
from app.schemas.recommendation import (
    NutritionRecommendRequest, PlanActionRequest, PlanFeedbackRequest, WorkoutRecommendRequest,
)


nutrition_processor = NutritionProcessor()
workout_processor = WorkoutProcessor()


def request_nutrition_plan(account_id: int, req: NutritionRecommendRequest) -> dict:
    return _request(account_id, req, "nutrition")


def request_workout_plan(account_id: int, req: WorkoutRecommendRequest) -> dict:
    return _request(account_id, req, "workout")


def _cached(cur, uid, key, domain, body):
    row = plan_repo.find_request_by_client_key(cur, uid, key)
    if not row:
        return None
    snapshot = row["input_snapshot"]
    if isinstance(snapshot, str):
        snapshot = json.loads(snapshot)
    if row["domain"] != domain or snapshot.get("request") != body:
        raise HTTPException(409, "Khóa yêu cầu đã được dùng với dữ liệu khác.")
    response = row["response_snapshot"]
    return json.loads(response) if isinstance(response, str) else response


def _request(uid, req, domain):
    food = domain == "nutrition"
    start = req.target_date if food else req.period_start
    end = start if food else start + timedelta(days=6)
    key = str(req.client_request_key or uuid.uuid4())
    body = req.model_dump(mode="json", exclude={"client_request_key"})
    request_id = str(uuid.uuid4())

    # Read all profile fields from one consistent transaction before calling the AI.
    with db_transaction() as cur:
        cached = _cached(cur, uid, key, domain, body)
        if cached is not None:
            return cached
        profile = profile_repo.get_profile(cur, uid)
        values, sources = adapter.measurements(profile, profile_repo.list_measurements(cur, uid), start)
        goal = profile_repo.get_active_goal(cur, uid, domain)
        saved = health_repo.profile(cur, uid, Nutrition if food else Workout)
        if food:
            payload = adapter.nutrition(profile, values, goal, saved, health_repo.preferences(cur, uid), req)
        else:
            payload = adapter.workout(profile, values, goal, saved, uid, get_settings().WORKOUT_USER_SECRET,
                                      request_id, req.week_index, start)

    processor = nutrition_processor if food else workout_processor
    output = processor.recommend(payload)
    if output.execution_status == "passed" and not output.payload.get("meals" if food else "sessions"):
        output.execution_status = "error"
        output.result_code = "EMPTY_PLAN"
        output.error_message = "AI trả về kế hoạch trống."
    common = dict(request_id=request_id, account_id=uid, domain=domain, goal_id=goal["goal_id"],
                  period_start=start, period_end=end)
    response = dict(request_id=request_id, execution_status=output.execution_status,
                    result_code=output.result_code, error_message=output.error_message,
                    target_snapshot=output.target_snapshot, validation_snapshot=output.validation_snapshot,
                    plan=None)

    with db_transaction() as cur:
        health_repo.lock_owner(cur, uid)
        cached = _cached(cur, uid, key, domain, body)
        if cached is not None:
            return cached
        plan_repo.insert_recommendation_request(cur, {
            **common, "client_request_key": key,
            "input_snapshot": {"request": body, "ai": payload, "measurement_ids": sources},
            "goal_snapshot": goal, "target_snapshot": output.target_snapshot,
            "processor_version": output.processor_version, "model_version": output.model_version,
            "data_version": output.data_version, "execution_status": output.execution_status,
            "result_code": output.result_code, "error_message": output.error_message,
            "response_snapshot": response,
        })
        if output.execution_status == "passed":
            plan_id = plan_repo.insert_plan(cur, {
                **common, "plan_key": str(uuid.uuid4()),
                "revision": plan_repo.get_next_revision(cur, uid, domain),
                "source_program_ref": output.payload.get("source_program_ref"),
                "program_week_index": None if food else req.week_index,
                "validation_snapshot": {"targets": output.target_snapshot, "validation": output.validation_snapshot}
                if food else output.validation_snapshot,
            })
            if food:
                for meal in output.payload["meals"]:
                    meal_id = plan_repo.insert_planned_meal(cur, plan_id, meal)
                    for item in meal.get("items", []):
                        plan_repo.insert_planned_meal_item(cur, meal_id, item)
            else:
                for session in output.payload["sessions"]:
                    session_id = plan_repo.insert_planned_session(cur, plan_id, session)
                    for exercise in session.get("exercises", []):
                        plan_repo.insert_planned_exercise(cur, session_id, exercise)
            response["plan"] = plan_repo.get_plan_detail(cur, uid, plan_id)
            plan_repo.save_response(cur, request_id, response)
    return response


def list_plans(account_id: int, domain: str | None = None) -> list[dict]:
    with db_connection() as cur:
        return plan_repo.list_plans(cur, account_id, domain)


def get_plan_detail(account_id: int, plan_id: int) -> dict:
    with db_connection() as cur:
        plan = plan_repo.get_plan_detail(cur, account_id, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
    return plan


def apply_plan(account_id: int, plan_id: int, req: PlanActionRequest) -> dict:
    # Applying a preview plan creates an active snapshot and NEVER auto-creates food/workout logs.
    with db_transaction() as cur:
        plan = plan_repo.get_plan_by_id(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        if req.expected_row_version is not None and plan["row_version"] != req.expected_row_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kế hoạch đã thay đổi ở phiên khác (xung đột row_version).",
            )
        if plan["status"] != "preview":
            raise HTTPException(status_code=400, detail="Chỉ có thể áp dụng bản xem trước (status='preview').")

        plan_repo.replace_current_plans_in_domain(cur, account_id, plan["domain"])
        plan_repo.mark_plan_applied(cur, plan_id)
        updated = plan_repo.get_plan_detail(cur, account_id, plan_id)
    return updated


def stop_plan(account_id: int, plan_id: int, req: PlanActionRequest) -> dict:
    with db_transaction() as cur:
        plan = plan_repo.get_plan_by_id(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        if req.expected_row_version is not None and plan["row_version"] != req.expected_row_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kế hoạch đã thay đổi ở phiên khác (xung đột row_version).",
            )
        plan_repo.mark_plan_stopped(cur, plan_id)
        updated = plan_repo.get_plan_detail(cur, account_id, plan_id)
    return updated


def upsert_feedback(account_id: int, plan_id: int, req: PlanFeedbackRequest) -> dict:
    with db_transaction() as cur:
        plan = plan_repo.get_plan_by_id(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch thuộc tài khoản của bạn.")
        feedback = plan_repo.upsert_plan_feedback(cur, account_id, plan_id, req.rating, req.comment)
    analysis = classify_feedback(req.comment, req.rating)
    return {**feedback, "analysis": analysis}
