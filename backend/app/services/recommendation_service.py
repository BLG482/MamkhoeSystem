from datetime import date
import json
import uuid
from fastapi import HTTPException, status

from app.core.database import db_connection, db_transaction
from app.intelligence.feedback_nlp import classify_feedback
from app.processors import NutritionProcessor, WorkoutProcessor
from app.repositories import plan_repo, profile_repo
from app.schemas.recommendation import (
    NutritionRecommendRequest,
    PlanActionRequest,
    PlanFeedbackRequest,
    WorkoutRecommendRequest,
)


nutrition_processor = NutritionProcessor()
workout_processor = WorkoutProcessor()


def _calculate_age(dob: date, ref_date: date) -> int:
    return ref_date.year - dob.year - ((ref_date.month, ref_date.day) < (dob.month, dob.day))


def request_nutrition_plan(account_id: int, req: NutritionRecommendRequest) -> dict:
    client_key = req.client_request_key or str(uuid.uuid4())

    with db_connection() as cur:
        existing_req = plan_repo.find_request_by_client_key(cur, account_id, client_key)
        if existing_req:
            resp = existing_req.get("response_snapshot")
            return json.loads(resp) if isinstance(resp, str) else (resp or existing_req)

        profile = profile_repo.get_profile(cur, account_id)
        if not profile:
            raise HTTPException(
                status_code=400,
                detail="Vui lòng cập nhật hồ sơ cá nhân (user_profiles) trước khi yêu cầu đề xuất dinh dưỡng.",
            )
        measurements = profile_repo.list_measurements(cur, account_id)
        latest_weight = next((float(m["weight_kg"]) for m in measurements if m["weight_kg"] is not None), None)
        latest_height = next((float(m["height_cm"]) for m in measurements if m["height_cm"] is not None), None)
        if latest_weight is None or latest_height is None:
            raise HTTPException(
                status_code=400,
                detail="Vui lòng ghi nhận chiều cao và cân nặng trong body_measurements trước khi yêu cầu đề xuất.",
            )
        active_goal = profile_repo.get_active_goal(cur, account_id, "nutrition")

    age = _calculate_age(profile["date_of_birth"], req.target_date)
    input_snapshot = {
        "age": age,
        "sex_for_equation": profile["sex_for_equation"],
        "height_cm": latest_height,
        "weight_kg": latest_weight,
        "activity_level": profile["activity_level"],
        "goal_type": active_goal["goal_type"] if active_goal else req.goal_type,
        "snack_count": req.snack_count,
        "resistance_training": req.resistance_training,
        "adult_healthy_confirmed": req.adult_healthy_confirmed,
        "special_condition_excluded": req.special_condition_excluded,
        "target_date": str(req.target_date),
    }

    proc_input = {
        **input_snapshot,
        "measurements": [
            {
                "measured_at": str(m.get("measured_at", ""))[:10],
                "weight_kg": float(m["weight_kg"]) if m.get("weight_kg") is not None else None,
            }
            for m in measurements
        ],
    }
    output = nutrition_processor.recommend(proc_input)
    request_id = str(uuid.uuid4())

    with db_transaction() as cur:
        plan_id = None
        if output.execution_status == "passed":
            revision = plan_repo.get_next_revision(cur, account_id, "nutrition")
            plan_repo.insert_recommendation_request(
                cur,
                {
                    "request_id": request_id,
                    "account_id": account_id,
                    "client_request_key": client_key,
                    "domain": "nutrition",
                    "goal_id": active_goal["goal_id"] if active_goal else None,
                    "period_start": req.target_date,
                    "period_end": req.target_date,
                    "input_snapshot": input_snapshot,
                    "goal_snapshot": active_goal,
                    "target_snapshot": output.target_snapshot,
                    "processor_version": output.processor_version,
                    "model_version": output.model_version,
                    "data_version": output.data_version,
                    "execution_status": output.execution_status,
                    "result_code": output.result_code,
                    "error_message": output.error_message,
                    "response_snapshot": output.model_dump(),
                },
            )
            plan_id = plan_repo.insert_plan(
                cur,
                {
                    "account_id": account_id,
                    "request_id": request_id,
                    "goal_id": active_goal["goal_id"] if active_goal else None,
                    "plan_key": str(uuid.uuid4()),
                    "revision": revision,
                    "domain": "nutrition",
                    "period_start": req.target_date,
                    "period_end": req.target_date,
                    "validation_snapshot": {
                        "targets": output.target_snapshot,
                        "validation": output.validation_snapshot,
                    },
                },
            )
            for meal in output.payload.get("meals", []):
                planned_meal_id = plan_repo.insert_planned_meal(cur, plan_id, meal)
                for item in meal.get("items", []):
                    plan_repo.insert_planned_meal_item(cur, planned_meal_id, item)
            plan_detail = plan_repo.get_plan_detail(cur, account_id, plan_id)
        else:
            plan_repo.insert_recommendation_request(
                cur,
                {
                    "request_id": request_id,
                    "account_id": account_id,
                    "client_request_key": client_key,
                    "domain": "nutrition",
                    "goal_id": active_goal["goal_id"] if active_goal else None,
                    "period_start": req.target_date,
                    "period_end": req.target_date,
                    "input_snapshot": input_snapshot,
                    "goal_snapshot": active_goal,
                    "target_snapshot": output.target_snapshot,
                    "processor_version": output.processor_version,
                    "model_version": output.model_version,
                    "data_version": output.data_version,
                    "execution_status": output.execution_status,
                    "result_code": output.result_code,
                    "error_message": output.error_message,
                    "response_snapshot": output.model_dump(),
                },
            )
            plan_detail = None

    return {
        "request_id": request_id,
        "execution_status": output.execution_status,
        "result_code": output.result_code,
        "error_message": output.error_message,
        "target_snapshot": output.target_snapshot,
        "validation_snapshot": output.validation_snapshot,
        "plan": plan_detail,
    }


def request_workout_plan(account_id: int, req: WorkoutRecommendRequest) -> dict:
    client_key = req.client_request_key or str(uuid.uuid4())

    with db_connection() as cur:
        existing_req = plan_repo.find_request_by_client_key(cur, account_id, client_key)
        if existing_req:
            resp = existing_req.get("response_snapshot")
            return json.loads(resp) if isinstance(resp, str) else (resp or existing_req)
        active_goal = profile_repo.get_active_goal(cur, account_id, "workout")

    input_snapshot = {
        "goal": active_goal["goal_type"] if active_goal else req.goal,
        "level": req.level,
        "days_per_week": req.days_per_week,
        "max_minutes": req.max_minutes,
        "equipment": req.equipment,
        "week_index": req.week_index,
    }

    output = workout_processor.recommend(input_snapshot)
    request_id = str(uuid.uuid4())

    with db_transaction() as cur:
        plan_repo.insert_recommendation_request(
            cur,
            {
                "request_id": request_id,
                "account_id": account_id,
                "client_request_key": client_key,
                "domain": "workout",
                "goal_id": active_goal["goal_id"] if active_goal else None,
                "period_start": req.period_start,
                "period_end": req.period_end,
                "input_snapshot": input_snapshot,
                "goal_snapshot": active_goal,
                "target_snapshot": output.target_snapshot,
                "processor_version": output.processor_version,
                "model_version": output.model_version,
                "data_version": output.data_version,
                "execution_status": output.execution_status,
                "result_code": output.result_code,
                "error_message": output.error_message,
                "response_snapshot": output.model_dump(),
            },
        )
        plan_detail = None
        if output.execution_status == "passed":
            revision = plan_repo.get_next_revision(cur, account_id, "workout")
            plan_id = plan_repo.insert_plan(
                cur,
                {
                    "account_id": account_id,
                    "request_id": request_id,
                    "goal_id": active_goal["goal_id"] if active_goal else None,
                    "plan_key": str(uuid.uuid4()),
                    "revision": revision,
                    "domain": "workout",
                    "period_start": req.period_start,
                    "period_end": req.period_end,
                    "source_program_ref": output.payload.get("source_program_ref"),
                    "program_week_index": req.week_index,
                    "validation_snapshot": output.validation_snapshot,
                },
            )
            for session in output.payload.get("sessions", []):
                planned_session_id = plan_repo.insert_planned_session(cur, plan_id, session)
                for ex in session.get("exercises", []):
                    plan_repo.insert_planned_exercise(cur, planned_session_id, ex)
            plan_detail = plan_repo.get_plan_detail(cur, account_id, plan_id)

    return {
        "request_id": request_id,
        "execution_status": output.execution_status,
        "result_code": output.result_code,
        "error_message": output.error_message,
        "validation_snapshot": output.validation_snapshot,
        "plan": plan_detail,
    }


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
