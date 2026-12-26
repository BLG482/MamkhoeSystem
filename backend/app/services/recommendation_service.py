from datetime import timedelta
import json
import uuid
import httpx

from fastapi import HTTPException, status

from app.adapters import recommendation as adapter
from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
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
    if food and not req.blind_evaluation:
        body.pop("blind_evaluation",None)  # Preserve pre-evaluation retry keys.
    if food and not req.preference_shift:
        body.pop("preference_shift",None)
    if food and req.preference_shift and not req.blind_evaluation:
        raise HTTPException(422,"Chỉ đánh dấu thay đổi khẩu vị trong chế độ đánh giá.")
    if food and req.blind_evaluation and req.use_learned:
        raise HTTPException(422,"Tắt áp dụng ML trước khi đánh giá.")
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
            recent = plan_repo.recent_nutrition_days(cur, uid, start)
            if recent:
                payload["recent_days"] = recent
            if (req.use_learned or req.blind_evaluation) and not profile.get("training_consent"):
                raise HTTPException(403,"Cần đồng ý dùng phản hồi để bật đề xuất học sở thích.")
            if profile.get("training_consent"):
                payload["context"] = {"account_id": str(uid), "request_id": request_id, "training_consent": True,
                                      "use_learned": req.use_learned, "blind_evaluation": req.blind_evaluation,
                                      "preference_shift":req.preference_shift}
        else:
            payload = adapter.workout(profile, values, goal, saved, uid, get_settings().WORKOUT_USER_SECRET,
                                      request_id, req.week_index, start)

    processor = nutrition_processor if food else workout_processor
    output = processor.recommend(payload)
    if output.execution_status == "passed" and not output.payload.get("meals" if food else "sessions"):
        output.execution_status = "error"
        output.result_code = "EMPTY_PLAN"
        output.error_message = "AI trả về kế hoạch trống."
    swaps = output.payload.pop("meal_swaps", []) if food else []
    if swaps:
        output.validation_snapshot["meal_swaps"] = [
            dict(a=x["a"],b=x["b"],feedback=x["feedback"],meal=next(
                m for m in x["view"]["meals"] if m["meal_id"]==x["b"])) for x in swaps
        ]
    common = dict(request_id=request_id, account_id=uid, domain=domain, goal_id=goal["goal_id"],
                  period_start=start, period_end=end)
    response = dict(request_id=request_id, execution_status=output.execution_status,
                    result_code=output.result_code, error_message=output.error_message,
                    target_snapshot=output.target_snapshot, validation_snapshot=output.validation_snapshot,
                    plan=None)

    input_snapshot = {"request": body, "ai": payload, "measurement_ids": sources}
    if swaps:
        input_snapshot["meal_swaps"] = swaps
    with db_transaction() as cur:
        health_repo.lock_owner(cur, uid)
        cached = _cached(cur, uid, key, domain, body)
        if cached is not None:
            return cached
        plan_repo.insert_recommendation_request(cur, {
            **common, "client_request_key": key,
            "input_snapshot": input_snapshot,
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
        # MySQL's binary JSON can normalize floating-point representation.
        # Return the persisted representation on the initial call and replay.
        return _cached(cur, uid, key, domain, body)


def swap_nutrition(account_id, plan_id, req):
    """Create a preview revision using a verified alternative saved with the original request."""
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        plan = plan_repo.get_plan_by_id(cur, account_id, plan_id)
        if not plan or plan["domain"] != "nutrition":
            raise HTTPException(404, "Không tìm thấy thực đơn.")
        if plan["status"] != "preview" or plan["row_version"] != req.expected_row_version:
            raise HTTPException(409, "Thực đơn đã thay đổi. Hãy tạo bản xem trước mới.")
        cur.execute("SELECT input_snapshot FROM recommendation_requests WHERE request_id=%s AND account_id=%s",
                    (plan["request_id"], account_id))
        snapshot = json.loads(cur.fetchone()["input_snapshot"])
        swap = next((x for x in snapshot.get("meal_swaps", ()) if (x["a"], x["b"]) == (req.a, req.b)), None)
        original = json.loads(plan["validation_snapshot"])
        allowed = original["validation"].get("meal_swaps", ())
        if not swap or not any((x["a"],x["b"]) == (req.a,req.b) for x in allowed):
            raise HTTPException(409, "Bữa thay thế này không thuộc thực đơn đang xem.")
        mark = [req.a, req.b]
        cur.execute("SELECT plan_id, validation_snapshot FROM plans WHERE previous_plan_id=%s AND account_id=%s",
                    (plan_id, account_id))
        for row in cur.fetchall():
            if json.loads(row["validation_snapshot"]).get("swap") == mark:
                detail = plan_repo.get_plan_detail(cur, account_id, row["plan_id"])
                return dict(plan=detail, validation_snapshot=json.loads(detail["validation_snapshot"])["validation"])
        validation = dict(swap["checks"], totals=swap["totals"], display_vi=swap["view"],
                          preferences=swap["preferences"], observations=swap["observations"])
        # A fresh recommendation is needed for another change because the day has changed.
        new_id = plan_repo.insert_plan(cur, {
            **plan, "plan_key": str(uuid.uuid4()), "previous_plan_id": plan_id,
            "revision": plan_repo.get_next_revision(cur, account_id, "nutrition"),
            "validation_snapshot": dict(targets=original["targets"], validation=validation, swap=mark),
        })
        for meal in swap["meals"]:
            mid = plan_repo.insert_planned_meal(cur, new_id, meal)
            for item in meal["items"]:
                plan_repo.insert_planned_meal_item(cur, mid, item)
        return dict(plan=plan_repo.get_plan_detail(cur, account_id, new_id), validation_snapshot=validation)


def nutrition_choice(account_id, req):
    """Relay a choice for a server-held offer owned by the authenticated account."""
    with db_connection() as cur:
        profile = profile_repo.get_profile(cur, account_id)
        if not profile or not profile.get("training_consent"):
            raise HTTPException(403, "Cần đồng ý dùng dữ liệu phản hồi.")
    settings = get_settings()
    if not settings.NUTRITION_AI_URL:
        raise HTTPException(503, "Chưa cấu hình AI dinh dưỡng.")
    payload = req.model_dump(mode="json")
    payload.update(account_id=str(account_id), training_consent=True)
    url = settings.NUTRITION_AI_URL.rstrip("/").rsplit("/", 1)[0] + "/feedback"
    try:
        with httpx.Client(timeout=settings.NUTRITION_AI_TIMEOUT_SECONDS) as client:
            response = client.post(url, json=payload)
        if response.status_code in (403,404,409,422):
            raise HTTPException(response.status_code,response.json().get("detail"))
        response.raise_for_status()
        return response.json()
    except httpx.HTTPError as exc:
        raise HTTPException(503,"Chưa nhận được kết quả ghi phản hồi từ AI.") from exc


def nutrition_catalog():
    settings = get_settings()
    if not settings.NUTRITION_AI_URL:
        raise HTTPException(503, "Chưa cấu hình AI dinh dưỡng.")
    url = settings.NUTRITION_AI_URL.rstrip("/").rsplit("/", 1)[0] + "/catalog"
    try:
        with httpx.Client(timeout=settings.NUTRITION_AI_TIMEOUT_SECONDS) as client:
            response = client.get(url)
            response.raise_for_status()
        return response.json()
    except httpx.HTTPError as exc:
        raise HTTPException(503,"Chưa lấy được danh mục dinh dưỡng.") from exc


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
    return feedback
