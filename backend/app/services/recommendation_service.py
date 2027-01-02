from datetime import date, timedelta
import json
from math import ceil
import uuid
import httpx

from fastapi import HTTPException, status

from app.adapters import recommendation as adapter
from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
from app.intelligence.feedback_nlp import classify_feedback
from app.processors import NutritionProcessor, WorkoutProcessor
from app.repositories import health_repo, plan_repo, profile_repo
from app.services import workout_program
from app.schemas.health import Nutrition, Workout
from app.schemas.recommendation import (
    NutritionRecommendRequest,
    PlanActionRequest,
    PlanFeedbackRequest,
    RescheduleSessionRequest,
    SwapExerciseRequest,
    WorkoutRecommendRequest,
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
    program = None
    if not food:
        week_index = req.week_index
        for field in ("program", "continue_from_plan_id"):
            if body[field] is None:
                del body[field]
    trial = food and req.temporary_goal is not None
    if food and not trial:
        body.pop("temporary_goal")
        body.pop("temporary_resistance_training")
        body.pop("remember_trial_feedback")
        if req.temporary_resistance_training is not None or req.remember_trial_feedback:
            raise HTTPException(422, "Chọn mục tiêu cho lượt tùy chỉnh.")
    if trial and req.blind_evaluation:
        raise HTTPException(422, "Lượt tùy chỉnh không dùng chế độ đánh giá mù.")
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
            if trial:
                goal = {"goal_type": req.temporary_goal, "scope": "request"}
                if req.temporary_resistance_training is not None:
                    profile = {**profile, "resistance_training": req.temporary_resistance_training}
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
                if req.use_learned:
                    rated_meals = plan_repo.rated_meal_scores(cur, uid, start)
                    if rated_meals:
                        payload["context"]["rated_meals"] = rated_meals
                if trial and not req.remember_trial_feedback:
                    payload["context"]["record_feedback"] = False
        else:
            settings = get_settings()
            if req.program or req.continue_from_plan_id:
                goal, saved, week_index, program = workout_program.prepare(cur, uid, req, goal, saved)
            payload = adapter.workout(
                profile,
                values,
                goal,
                saved,
                uid,
                settings.WORKOUT_USER_SECRET,
                request_id,
                week_index,
                start,
                fatigue=req.fatigue,
                decay_rate=settings.WORKOUT_DECAY_RATE,
            )
            user_logs, next_session_idx = health_repo.workout_feedback_logs(
                cur, uid, payload["profile"]["user_id"], planning_profile=payload["profile"]
            )
            payload["context"]["user_logs"] = user_logs
            payload["context"]["current_session_idx"] = next_session_idx

    processor = nutrition_processor if food else workout_processor
    output = processor.recommend(payload)
    if program and output.execution_status == "passed":
        output.validation_snapshot["program"] = program
    if output.execution_status == "passed" and not output.payload.get("meals" if food else "sessions"):
        output.execution_status = "error"
        output.result_code = "EMPTY_PLAN"
        output.error_message = "AI trả về kế hoạch trống."
    swaps = output.payload.pop("meal_swaps", []) if food else []
    if swaps:
        output.validation_snapshot["meal_swaps"] = [
            dict(a=x["a"],b=x["b"],feedback=x["feedback"],reason_food_ids=x.get("reason_food_ids"),meal=next(
                m for m in x["view"]["meals"] if m["meal_id"]==x["b"])) for x in swaps
        ]
    common = dict(request_id=request_id, account_id=uid, domain=domain, goal_id=goal.get("goal_id"),
                  period_start=start, period_end=end)
    if program:
        common["base_plan_id"] = program["base_plan_id"]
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
                "source_program_ref": program["ref"] if program else output.payload.get("source_program_ref"),
                "previous_plan_id": program["base_plan_id"] if program and program["continuing"] else None,
                "program_week_index": None if food else week_index,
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
        cur.execute("SELECT input_snapshot, processor_version FROM recommendation_requests WHERE request_id=%s AND account_id=%s",
                    (plan["request_id"], account_id))
        request = cur.fetchone()
        snapshot = json.loads(request["input_snapshot"])
        swap = next((x for x in snapshot.get("meal_swaps", ()) if (x["a"], x["b"]) == (req.a, req.b)), None)
        original = json.loads(plan["validation_snapshot"])
        allowed = original["validation"].get("meal_swaps", ())
        if not swap or not any((x["a"],x["b"]) == (req.a,req.b) for x in allowed):
            raise HTTPException(409, "Bữa thay thế này không thuộc thực đơn đang xem.")
        if (request.get("processor_version") or "").startswith("offline514-"):
            unavailable = _nutrition_catalog("/meal-catalog/availability")
            if any(str(meal["source_meal_ref"]) in unavailable for meal in swap["meals"]):
                raise HTTPException(409, "Bữa trong phương án này đã tạm ngừng đề xuất. Hãy tạo thực đơn mới.")
        mark = [req.a, req.b]
        cur.execute("SELECT plan_id, validation_snapshot FROM plans WHERE previous_plan_id=%s AND account_id=%s",
                    (plan_id, account_id))
        for row in cur.fetchall():
            if json.loads(row["validation_snapshot"]).get("swap") == mark:
                detail = plan_repo.get_plan_detail(cur, account_id, row["plan_id"])
                return dict(plan=detail, validation_snapshot=detail["validation_snapshot"]["validation"])
        validation = dict(swap["checks"], totals=swap["totals"], total_kcal=swap["totals"]["kcal"], display_vi=swap["view"],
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
    payload = req.model_dump(mode="json", exclude_none=True)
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


def _nutrition_catalog(path, *, method="GET", payload=None):
    settings = get_settings()
    if not settings.NUTRITION_AI_URL:
        raise HTTPException(503, "Chưa cấu hình AI dinh dưỡng.")
    url = settings.nutrition_ai_base_url + path
    try:
        with httpx.Client(timeout=settings.NUTRITION_AI_TIMEOUT_SECONDS) as client:
            if method == "GET":
                response = client.get(url)
            else:
                response = client.request(method, url, json=payload,
                                          headers={"X-Nutrition-Catalog-Token": settings.NUTRITION_CATALOG_TOKEN})
        if response.status_code in (409, 422):
            raise HTTPException(response.status_code, response.json()["detail"])
        if response.status_code == 403 and method != "GET":
            raise HTTPException(503, "Kiểm tra cấu hình kết nối quản lý kho dinh dưỡng.")
        if response.status_code == 404 and path.startswith("/meal-catalog/"):
            raise HTTPException(404, "Không tìm thấy bữa ăn trong danh mục.")
        response.raise_for_status()
        return response.json()
    except httpx.HTTPError as exc:
        raise HTTPException(503,"Chưa lấy được danh mục dinh dưỡng.") from exc


def nutrition_catalog():
    return _nutrition_catalog("/catalog")


def nutrition_meal_catalog(meal_id=None):
    path = "/meal-catalog" if meal_id is None else f"/meal-catalog/{meal_id}"
    return _nutrition_catalog(path)


def update_nutrition_meal_availability(meal_id, active):
    return _nutrition_catalog(f"/meal-catalog/{meal_id}/availability", method="PUT", payload={"active": active})


def nutrition_meal_ingredients():
    return _nutrition_catalog("/meal-catalog/ingredients")


def add_nutrition_meal(body, admin_id):
    return _nutrition_catalog("/meal-catalog", method="POST",
                              payload={**body.model_dump(mode="json"), "admin_id": admin_id})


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
        plan = plan_repo.lock_plan_for_application(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        if req.expected_row_version is not None and plan["row_version"] != req.expected_row_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kế hoạch đã thay đổi ở phiên khác (xung đột row_version).",
            )
        if plan["status"] != "preview":
            raise HTTPException(status_code=400, detail="Chỉ có thể áp dụng bản xem trước (status='preview').")

        if plan["domain"] == "workout":
            workout_program.apply(cur, plan, req.confirm_goal_change)
        plan_repo.replace_current_plans_for_application(cur, plan)
        plan_repo.mark_plan_applied(cur, plan_id)
        updated = plan_repo.get_plan_detail(cur, account_id, plan_id)
    return updated


def stop_plan(account_id: int, plan_id: int, req: PlanActionRequest) -> dict:
    with db_transaction() as cur:
        plan = plan_repo.lock_plan_for_application(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        if req.expected_row_version is not None and plan["row_version"] != req.expected_row_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kế hoạch đã thay đổi ở phiên khác (xung đột row_version).",
            )
        if req.complete_program:
            if plan["domain"] != "workout":
                raise HTTPException(400, "Chỉ áp dụng cho chương trình tập luyện.")
            workout_program.finish(cur, plan)
        plan_repo.mark_plan_stopped(cur, plan_id)
        updated = plan_repo.get_plan_detail(cur, account_id, plan_id)
    return updated


def reschedule_session(
    account_id: int, plan_id: int, session_key: str, req: RescheduleSessionRequest
) -> dict:
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        plan = plan_repo.lock_workout_schedule(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(404, "Không tìm thấy lịch tập.")
        if plan["status"] not in ("preview", "applied"):
            raise HTTPException(400, "Không thể đổi ngày trên lịch tập đã dừng hoặc bị thay thế.")
        if plan["row_version"] != req.expected_row_version:
            raise HTTPException(409, "Lịch tập đã thay đổi. Hãy tải lại lịch trước khi đổi ngày.")

        start = date.fromisoformat(str(plan["period_start"]))
        week = [(start + timedelta(days=i)).isoformat() for i in range(7)]
        target = req.target_date.isoformat()
        if target not in week or (plan["period_end"] and target > str(plan["period_end"])):
            raise HTTPException(400, "Chỉ có thể đổi ngày trong cùng tuần của lịch tập.")

        sessions = plan["sessions"]
        source = next((s for s in sessions if s["session_key"] == session_key), None)
        if not source:
            raise HTTPException(404, "Không tìm thấy buổi tập trong lịch này.")
        by_date = {str(s["scheduled_date"]): s for s in sessions}
        if len(by_date) != len(sessions) or not by_date.keys() <= set(week):
            raise HTTPException(409, "Lịch có ngày tập trùng hoặc không hợp lệ.")
        original = str(source["scheduled_date"])
        if original == target:
            return plan_repo.get_plan_detail(cur, account_id, plan_id)
        del by_date[original]
        if target in by_date:
            other = by_date[target]
            other["scheduled_date"] = original
            by_date[original] = other
        source["scheduled_date"] = target
        by_date[target] = source

        ordered = [by_date[day] for day in week if day in by_date]
        snapshot = plan["validation_snapshot"] or {}
        snapshot["rest_dates"] = [day for day in week if day not in by_date]
        # Exercise swaps read warmup/cooldown data by session_order.
        audit = snapshot.get("sessions")
        if isinstance(audit, list) and len(audit) == len(sessions):
            audit_by_id = {s["planned_session_id"]: entry for s, entry in zip(sessions, audit)}
            snapshot["sessions"] = [audit_by_id[s["planned_session_id"]] for s in ordered]
        plan_repo.save_session_schedule(cur, plan_id, ordered, snapshot)
        return plan_repo.get_plan_detail(cur, account_id, plan_id)


def upsert_feedback(account_id: int, plan_id: int, req: PlanFeedbackRequest) -> dict:
    with db_transaction() as cur:
        plan = plan_repo.get_plan_by_id(cur, account_id, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch thuộc tài khoản của bạn.")
        feedback = plan_repo.upsert_plan_feedback(cur, account_id, plan_id, req.rating, req.comment)
    analysis = classify_feedback(req.comment, req.rating)
    return {**feedback, "analysis": analysis}


def _exercise_seconds(ex: dict) -> int:
    snap = ex.get("detail_snapshot") or {}
    rx = snap.get("prescription") if isinstance(snap, dict) else None
    if isinstance(rx, dict) and isinstance(rx.get("estimated_seconds"), (int, float)):
        return int(rx["estimated_seconds"])
    sets = int(ex.get("sets") or 3)
    rest = int(ex.get("rest_seconds") or 60)
    if ex.get("prescription_type") == "duration":
        work = int(ex.get("duration_seconds") or 30)
    else:
        work = int(ex.get("reps_max") or ex.get("reps_min") or 10) * 3
    return max(120, sets * work + max(0, sets - 1) * rest + 30)


def _session_duration_minutes(
    validation_snapshot: dict | None,
    session_order: int,
    session_exercises: list[dict],
    replaced_id: int,
    new_ex: dict,
) -> int:
    warmup_s, cooldown_s = 300, 300
    if isinstance(validation_snapshot, dict):
        audit_list = validation_snapshot.get("sessions")
        if isinstance(audit_list, list) and 0 < session_order <= len(audit_list):
            entry = audit_list[session_order - 1]
            if isinstance(entry, dict):
                warmup_s = int(entry.get("warmup_seconds", 300))
                cooldown_s = int(entry.get("cooldown_seconds", 300))
    total = warmup_s + cooldown_s + _exercise_seconds(new_ex)
    for ex in session_exercises:
        if ex["planned_exercise_id"] != replaced_id:
            total += _exercise_seconds(ex)
    return max(1, ceil(total / 60))


def _load_swap_ai_payload(
    cur,
    account_id: int,
    plan_id: int,
    planned_exercise_id: int,
    *,
    require_mutable: bool,
    expected_row_version: int | None = None,
    preferred_exercise_id: str | None = None,
    exclude_exercise_ids: list[str] | None = None,
) -> tuple[dict, dict]:
    ctx = plan_repo.get_planned_exercise_context(cur, account_id, plan_id, planned_exercise_id)
    if not ctx:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài tập trong kế hoạch của bạn.")
    target = ctx["target"]
    if target["domain"] != "workout":
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ đổi bài đối với kế hoạch tập luyện.")
    if require_mutable and target["plan_status"] not in ("preview", "applied"):
        raise HTTPException(
            status_code=400,
            detail="Chỉ có thể đổi bài trên bản xem trước hoặc lịch tập đang áp dụng.",
        )
    if expected_row_version is not None and target["row_version"] != expected_row_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kế hoạch đã thay đổi ở phiên khác (xung đột row_version).",
        )
    if not target.get("source_exercise_ref"):
        raise HTTPException(status_code=400, detail="Bài tập này không có mã nguồn để AI tìm bài thay thế.")

    settings = get_settings()
    req_snap = target.get("request_input_snapshot") or {}
    snap_ai = req_snap.get("ai") if isinstance(req_snap, dict) else {}
    snap_profile = snap_ai.get("profile") if isinstance(snap_ai, dict) else None
    snap_ctx = snap_ai.get("context") if isinstance(snap_ai, dict) else {}

    period_start = target.get("period_start") or date.today()
    if isinstance(period_start, str):
        period_start = date.fromisoformat(period_start)

    ai_profile = None
    try:
        profile = profile_repo.get_profile(cur, account_id)
        values, _ = adapter.measurements(profile, profile_repo.list_measurements(cur, account_id), period_start)
        goal = profile_repo.get_active_goal(cur, account_id, "workout")
        saved = health_repo.profile(cur, account_id, Workout)
        program = workout_program.program_of(target)
        if program and target["plan_status"] == "preview":
            goal = {"goal_type": program["goal"]}
            saved = program.get("settings", saved)
        built = adapter.workout(
            profile,
            values,
            goal,
            saved,
            account_id,
            settings.WORKOUT_USER_SECRET,
            str(uuid.uuid4()),
            int(target.get("program_week_index") or 1),
            period_start,
            fatigue=int(snap_ctx.get("fatigue", 3)),
            decay_rate=settings.WORKOUT_DECAY_RATE,
        )
        ai_profile = built["profile"]
    except HTTPException:
        if isinstance(snap_profile, dict) and snap_profile.get("user_id"):
            ai_profile = snap_profile
        else:
            raise

    user_logs, next_session_idx = health_repo.workout_feedback_logs(
        cur, account_id, str(ai_profile["user_id"]),
        # A saved request snapshot already contains the constraints from planning.
        planning_profile=None if ai_profile is snap_profile else ai_profile,
    )
    detail = target.get("detail_snapshot") or {}
    target_group = detail.get("body_group") or ""
    target_part = detail.get("body_part")
    session_exercises = ctx["session_exercises"]
    session_ids = [
        e["source_exercise_ref"]
        for e in session_exercises
        if e.get("source_exercise_ref")
    ]
    session_patterns = [
        e["detail_snapshot"].get("movement_pattern")
        for e in session_exercises
        if e["planned_exercise_id"] != planned_exercise_id
        and isinstance(e.get("detail_snapshot"), dict)
        and e["detail_snapshot"].get("movement_pattern")
    ]

    swap_payload = {
        "profile": ai_profile,
        "context": {
            "request_id": f"swap-{uuid.uuid4()}",
            "target_body_group": target_group or (target_part or "Chest"),
            "target_body_part": target_part,
            "replace_exercise_id": str(target["source_exercise_ref"]),
            "exercise_order": int(target["exercise_order"]),
            "session_exercise_ids": session_ids,
            "week_exercise_ids": ctx["week_exercise_refs"],
            "exclude_exercise_ids": list(exclude_exercise_ids or []),
            "session_movement_patterns": session_patterns,
            "preferred_exercise_id": preferred_exercise_id,
            "fatigue": int(snap_ctx.get("fatigue", 3)),
            "decay_rate": settings.WORKOUT_DECAY_RATE,
            "current_session_idx": next_session_idx,
            "user_logs": user_logs,
            "require_description": False,
            "max_alternatives": 5,
        },
    }
    return ctx, swap_payload


def _call_workout_swap(payload: dict) -> dict:
    settings = get_settings()
    base = settings.workout_ai_base_url
    if not base:
        raise HTTPException(503, "Chưa cấu hình WORKOUT_AI_URL.")
    try:
        with httpx.Client(timeout=settings.AI_TIMEOUT_SECONDS) as client:
            resp = client.post(f"{base}/swap", json=payload)
            resp.raise_for_status()
            return resp.json()
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "Hết thời gian chờ AI tìm bài tập thay thế.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Dịch vụ Workout AI V3 chưa sẵn sàng để đổi bài tập.") from exc


def get_swap_options(account_id: int, plan_id: int, planned_exercise_id: int) -> dict:
    with db_connection() as cur:
        ctx, payload = _load_swap_ai_payload(
            cur,
            account_id,
            plan_id,
            planned_exercise_id,
            require_mutable=True,
        )
    ai_res = _call_workout_swap(payload)
    target = ctx["target"]
    return {
        "planned_exercise_id": planned_exercise_id,
        "current_exercise_name": target["exercise_name"],
        "current_exercise_ref": target["source_exercise_ref"],
        "body_group": ai_res.get("body_group"),
        "body_group_vi": ai_res.get("body_group_vi"),
        "model_version": ai_res.get("model_version"),
        "status": ai_res.get("status"),
        "alternatives": ai_res.get("alternatives", []),
        "total_eligible": ai_res.get("total_eligible", 0),
        "error_message": ai_res.get("error_message"),
    }


def swap_planned_exercise(
    account_id: int,
    plan_id: int,
    planned_exercise_id: int,
    req: SwapExerciseRequest,
) -> dict:
    with db_connection() as cur:
        ctx, payload = _load_swap_ai_payload(
            cur,
            account_id,
            plan_id,
            planned_exercise_id,
            require_mutable=True,
            expected_row_version=req.expected_row_version,
            preferred_exercise_id=req.replacement_exercise_id,
            exclude_exercise_ids=req.exclude_exercise_ids,
        )

    ai_res = _call_workout_swap(payload)
    if ai_res.get("status") != "swapped" or not ai_res.get("replacement"):
        raise HTTPException(
            status_code=400,
            detail=ai_res.get("error_message")
            or "Không tìm được bài tập thay thế phù hợp với điều kiện hiện tại.",
        )
    replacement = ai_res["replacement"]

    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        fresh = plan_repo.get_planned_exercise_context(cur, account_id, plan_id, planned_exercise_id)
        if not fresh:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài tập trong kế hoạch.")
        target = fresh["target"]
        if target["plan_status"] not in ("preview", "applied"):
            raise HTTPException(
                status_code=400,
                detail="Chỉ có thể đổi bài trên bản xem trước hoặc lịch tập đang áp dụng.",
            )
        if req.expected_row_version is not None and target["row_version"] != req.expected_row_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kế hoạch đã thay đổi ở phiên khác (xung đột row_version).",
            )
        new_minutes = _session_duration_minutes(
            target.get("validation_snapshot"),
            int(target["session_order"]),
            fresh["session_exercises"],
            planned_exercise_id,
            replacement,
        )
        plan_repo.replace_planned_exercise(
            cur,
            plan_id,
            int(target["planned_session_id"]),
            planned_exercise_id,
            replacement,
            new_minutes,
        )
        if target.get("request_id"):
            health_repo.insert_event(
                cur,
                account_id,
                str(uuid.uuid4()),
                request_id=target["request_id"],
                plan_id=plan_id,
                event_type="regenerated",
                occurred_at=health_repo.utcnow(),
                event_data={
                    "action": "exercise_swapped",
                    "swapped_from": target.get("source_exercise_ref"),
                    "swapped_to": replacement.get("source_exercise_ref"),
                    "body_group": ai_res.get("body_group"),
                },
                item_code=target.get("exercise_key"),
            )
        updated_plan = plan_repo.get_plan_detail(cur, account_id, plan_id)

    return {
        "swapped_from": ctx["target"]["exercise_name"],
        "swapped_to": replacement["exercise_name"],
        "model_version": ai_res.get("model_version"),
        "cycled_reset": bool(ai_res.get("cycled_reset")),
        "plan": updated_plan,
    }
