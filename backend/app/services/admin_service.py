from datetime import datetime
import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
from app.core.security import hash_password, normalize_email
from app.intelligence.feedback_nlp import classify_feedback, classify_meal_review
from app.repositories import account_repo, health_repo, plan_repo, profile_repo
from app.schemas.admin import (
    AdminAccountCreateRequest,
    AdminAccountUpdateRequest,
    AdminFeedbackCreateRequest,
    AdminFeedbackUpdateRequest,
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


def _probe_ai_service(base_url: str, name: str) -> dict:
    if not base_url:
        return {"name": name, "status": "not_configured", "url": ""}
    try:
        with httpx.Client(timeout=3.0) as client:
            resp = client.get(f"{base_url}/health")
            resp.raise_for_status()
            return {"name": name, "status": "online", "url": base_url, "detail": resp.json()}
    except httpx.HTTPError as exc:
        return {"name": name, "status": "offline", "url": base_url, "error": str(exc)[:180]}


def get_overview() -> dict:
    settings = get_settings()
    with db_connection() as cur:
        counts = plan_repo.get_admin_overview_counts(cur)
        consent_summary = health_repo.feedback_consent_summary(cur)
    nutrition = _probe_ai_service(settings.nutrition_ai_base_url, "AI Dinh dưỡng")
    workout = _probe_ai_service(settings.workout_ai_base_url, "AI Tập luyện")
    return {
        "counts": counts,
        "workout_consent": consent_summary,
        "services": {
            "mysql": {"name": "MySQL 8.0", "status": "online", "database": settings.MYSQL_DATABASE},
            "nutrition_ai": nutrition,
            "workout_ai": workout,
            "intelligence_engine": {"name": "Hệ thống thông minh bổ trợ", "status": "online", "modules": 4},
            "smtp": {
                "name": "Gmail SMTP (Email xác minh)",
                "status": "online" if settings.smtp_configured else "not_configured",
                "url": f"{settings.SMTP_HOST}:{settings.SMTP_PORT}" if settings.smtp_configured else "",
            },
        },
    }


def list_accounts(
    search: str | None = None,
    role: str | None = None,
    locked: bool | None = None,
) -> list[dict]:
    with db_connection() as cur:
        return account_repo.list_accounts_admin(cur, search=search, role=role, locked=locked)


def create_account_admin(req: AdminAccountCreateRequest) -> dict:
    email = normalize_email(req.email)
    pw_hash = hash_password(req.password)
    with db_transaction() as cur:
        if account_repo.get_account_by_email(cur, email):
            raise HTTPException(status_code=409, detail="Email này đã tồn tại trong hệ thống.")
        created = account_repo.create_account_admin(
            cur,
            display_name=req.display_name.strip(),
            email=email,
            password_hash=pw_hash,
            role=req.role,
            email_verified=req.email_verified,
        )
    return {
        "account_id": created["account_id"],
        "display_name": created["display_name"],
        "email": created["email"],
        "role": created["role"],
        "email_verified": created["email_verified_at"] is not None,
    }


def update_account_admin(account_id: int, req: AdminAccountUpdateRequest, actor_id: int) -> dict:
    if account_id == actor_id and req.role != "admin":
        raise HTTPException(status_code=400, detail="Không thể tự hạ quyền quản trị của chính mình.")
    with db_transaction() as cur:
        target = account_repo.get_account_by_id(cur, account_id)
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        new_email = normalize_email(req.email) if req.email else target["email"]
        if new_email != target["email"]:
            dup = account_repo.get_account_by_email(cur, new_email)
            if dup and dup["account_id"] != account_id:
                raise HTTPException(status_code=409, detail="Email này đã được sử dụng bởi tài khoản khác.")
        if (
            target["role"] == "admin"
            and req.role != "admin"
            and target["locked_at"] is None
            and account_repo.count_active_admins(cur) <= 1
        ):
            raise HTTPException(status_code=400, detail="Phải giữ lại ít nhất 1 quản trị viên đang hoạt động.")
        new_pw_hash = hash_password(req.new_password) if req.new_password else None
        updated = account_repo.update_account_admin(
            cur,
            account_id=account_id,
            display_name=req.display_name.strip(),
            email=new_email,
            role=req.role,
            email_verified=req.email_verified,
            new_password_hash=new_pw_hash,
        )
        if new_pw_hash is not None and account_id != actor_id:
            account_repo.revoke_all_sessions_for_account(cur, account_id)
    return {
        "account_id": updated["account_id"],
        "display_name": updated["display_name"],
        "email": updated["email"],
        "role": updated["role"],
        "email_verified": updated["email_verified_at"] is not None,
    }


def delete_account_admin(account_id: int, actor_id: int) -> dict:
    if account_id == actor_id:
        raise HTTPException(status_code=400, detail="Không thể tự xóa tài khoản quản trị đang đăng nhập.")
    with db_transaction() as cur:
        target = account_repo.get_account_by_id(cur, account_id)
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if (
            target["role"] == "admin"
            and target["locked_at"] is None
            and account_repo.count_active_admins(cur) <= 1
        ):
            raise HTTPException(status_code=400, detail="Phải giữ lại ít nhất 1 quản trị viên đang hoạt động.")
        account_repo.delete_account_admin(cur, account_id)
    return {"deleted": True, "account_id": account_id}


def set_account_lock(account_id: int, req: LockAccountRequest, actor_id: int) -> dict:
    if req.locked and account_id == actor_id:
        raise HTTPException(status_code=400, detail="Không thể tự khóa tài khoản quản trị đang đăng nhập.")
    with db_transaction() as cur:
        target = account_repo.get_account_by_id(cur, account_id)
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if (
            req.locked
            and target["role"] == "admin"
            and target["locked_at"] is None
            and account_repo.count_active_admins(cur) <= 1
        ):
            raise HTTPException(status_code=400, detail="Phải giữ lại ít nhất 1 quản trị viên đang hoạt động.")
        updated = account_repo.set_account_lock(cur, account_id, req.locked, req.lock_reason)
        if req.locked:
            account_repo.revoke_all_sessions_for_account(cur, account_id)
    return {
        "account_id": updated["account_id"],
        "email": updated["email"],
        "locked": updated["locked_at"] is not None,
        "lock_reason": updated["lock_reason"],
    }


def set_account_role(account_id: int, req: UpdateAccountRoleRequest, actor_id: int) -> dict:
    if account_id == actor_id and req.role != "admin":
        raise HTTPException(status_code=400, detail="Không thể tự hạ quyền quản trị của chính mình.")
    with db_transaction() as cur:
        target = account_repo.get_account_by_id(cur, account_id)
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if (
            target["role"] == "admin"
            and req.role != "admin"
            and target["locked_at"] is None
            and account_repo.count_active_admins(cur) <= 1
        ):
            raise HTTPException(status_code=400, detail="Phải giữ lại ít nhất 1 quản trị viên đang hoạt động.")
        updated = account_repo.update_account_role(cur, account_id, req.role)
    return {
        "account_id": updated["account_id"],
        "email": updated["email"],
        "role": updated["role"],
    }


def verify_account_email(account_id: int) -> dict:
    with db_transaction() as cur:
        target = account_repo.get_account_by_id(cur, account_id)
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        account_repo.mark_email_verified(cur, account_id)
        updated = account_repo.get_account_by_id(cur, account_id)
    return {
        "account_id": updated["account_id"],
        "email": updated["email"],
        "email_verified": updated["email_verified_at"] is not None,
    }


# --- Goals CRUD ---
def list_goals(domain: str | None = None, status: str | None = None, search: str | None = None) -> list[dict]:
    with db_connection() as cur:
        return profile_repo.list_goals_admin(cur, domain=domain, status=status, search=search)


def create_goal(req: AdminGoalCreateRequest) -> dict:
    with db_transaction() as cur:
        if not account_repo.get_account_by_id(cur, req.account_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if req.status == "active":
            profile_repo.stop_active_goals_in_domain(cur, req.account_id, req.domain)
        return profile_repo.create_goal_admin(
            cur,
            account_id=req.account_id,
            domain=req.domain,
            goal_type=req.goal_type.strip(),
            status=req.status,
            starting_weight_kg=req.starting_weight_kg,
            target_weight_kg=req.target_weight_kg,
            target_date=req.target_date,
            note=req.note.strip() if req.note else None,
        )


def update_goal(goal_id: int, req: AdminGoalUpdateRequest) -> dict:
    with db_transaction() as cur:
        existing = profile_repo.get_goal_by_id_admin(cur, goal_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Không tìm thấy mục tiêu.")
        if req.status == "active" and (existing["status"] != "active" or existing["domain"] != req.domain):
            profile_repo.stop_active_goals_in_domain(cur, existing["account_id"], req.domain)
        return profile_repo.update_goal_admin(
            cur,
            goal_id=goal_id,
            domain=req.domain,
            goal_type=req.goal_type.strip(),
            status=req.status,
            starting_weight_kg=req.starting_weight_kg,
            target_weight_kg=req.target_weight_kg,
            target_date=req.target_date,
            note=req.note.strip() if req.note else None,
        )


def delete_goal(goal_id: int) -> dict:
    with db_transaction() as cur:
        if not profile_repo.delete_goal_admin(cur, goal_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy mục tiêu.")
    return {"deleted": True, "goal_id": goal_id}


# --- Body Measurements CRUD ---
def list_measurements(confirmed: bool | None = None, search: str | None = None) -> list[dict]:
    with db_connection() as cur:
        return profile_repo.list_measurements_admin(cur, confirmed=confirmed, search=search)


def create_measurement(req: AdminMeasurementCreateRequest) -> dict:
    with db_transaction() as cur:
        if not account_repo.get_account_by_id(cur, req.account_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        mid = profile_repo.create_measurement(
            cur,
            account_id=req.account_id,
            weight_kg=req.weight_kg,
            height_cm=req.height_cm,
            measured_at=req.measured_at or datetime.now(),
            measurements_confirmed=req.measurements_confirmed,
        )
        return profile_repo.get_measurement_by_id_admin(cur, mid)


def update_measurement(measurement_id: int, req: AdminMeasurementUpdateRequest) -> dict:
    with db_transaction() as cur:
        if not profile_repo.get_measurement_by_id_admin(cur, measurement_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy bản đo.")
        return profile_repo.update_measurement_admin(
            cur,
            measurement_id=measurement_id,
            weight_kg=req.weight_kg,
            height_cm=req.height_cm,
            measured_at=req.measured_at,
            measurements_confirmed=req.measurements_confirmed,
        )


def delete_measurement(measurement_id: int) -> dict:
    with db_transaction() as cur:
        if not profile_repo.delete_measurement_admin(cur, measurement_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy bản đo.")
    return {"deleted": True, "measurement_id": measurement_id}


# --- Plans CRUD ---
def list_plans(
    domain: str | None = None,
    status: str | None = None,
    search: str | None = None,
) -> list[dict]:
    with db_connection() as cur:
        return plan_repo.list_plans_admin(cur, domain=domain, status=status, search=search)


def get_plan_detail_admin(plan_id: int) -> dict:
    with db_connection() as cur:
        detail = plan_repo.get_plan_detail_admin(cur, plan_id)
        if not detail:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        return detail


def _protect_logged_nutrition_plan(cur, plan_id, message, *, dates=None):
    plan = plan_repo.get_plan_by_id_admin(cur, plan_id)
    if not plan or plan["domain"] != "nutrition":
        return
    health_repo.lock_owner(cur, plan["account_id"])
    cur.execute("SELECT * FROM plans WHERE plan_id = %s FOR UPDATE", (plan_id,))
    plan = cur.fetchone()
    if plan is None:
        return
    changing_dates = dates is None or any(value is not None and value != plan[key] for key, value in dates.items())
    if changing_dates and plan_repo.nutrition_plan_has_food_logs(cur, plan):
        raise HTTPException(409, message)


def update_plan_admin(plan_id: int, req: AdminPlanUpdateRequest) -> dict:
    with db_transaction() as cur:
        _protect_logged_nutrition_plan(
            cur, plan_id, "Không thể đổi ngày thực đơn đã có nhật ký ăn uống.",
            dates={"period_start": req.period_start, "period_end": req.period_end},
        )
        updated = plan_repo.update_plan_admin(
            cur,
            plan_id=plan_id,
            status=req.status,
            period_start=req.period_start,
            period_end=req.period_end,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
    return {
        "plan_id": updated["plan_id"],
        "status": updated["status"],
        "is_current": bool(updated["is_current"]),
        "period_start": str(updated["period_start"]) if updated.get("period_start") else None,
        "period_end": str(updated["period_end"]) if updated.get("period_end") else None,
    }


def stop_plan_admin(plan_id: int) -> dict:
    with db_transaction() as cur:
        plan = plan_repo.get_plan_by_id_admin(cur, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        if plan["status"] not in ("applied", "preview"):
            raise HTTPException(status_code=400, detail="Chỉ có thể dừng kế hoạch đang áp dụng hoặc bản xem trước.")
        plan_repo.mark_plan_stopped(cur, plan_id)
        updated = plan_repo.get_plan_by_id_admin(cur, plan_id)
    return {
        "plan_id": updated["plan_id"],
        "status": updated["status"],
        "is_current": bool(updated["is_current"]),
    }


def delete_plan_admin(plan_id: int) -> dict:
    with db_transaction() as cur:
        _protect_logged_nutrition_plan(
            cur, plan_id, "Thực đơn đã có nhật ký ăn uống. Hãy dùng Dừng để giữ lịch sử.",
        )
        if not plan_repo.delete_plan_admin(cur, plan_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
    return {"deleted": True, "plan_id": plan_id}


# --- Feedbacks CRUD ---
def list_feedbacks(
    kind: str | None = None,
    sentiment: str | None = None,
    search: str | None = None,
    rating: int | None = None,
) -> dict:
    with db_connection() as cur:
        raw_items = plan_repo.list_feedbacks_admin(cur, kind=kind, search=search, rating=rating)

    enriched = []
    sent_counts = {"positive": 0, "neutral": 0, "negative": 0}
    rated = []
    for row in raw_items:
        analysis = (
            classify_meal_review(row) if row["kind"] == "meal"
            else classify_feedback(row.get("comment"), row.get("rating"))
        )
        sent = analysis["sentiment"]
        sent_counts[sent] = sent_counts.get(sent, 0) + 1
        if row.get("rating") is not None:
            rated.append(float(row["rating"]))
        if sentiment and sentiment in ("positive", "neutral", "negative") and sent != sentiment:
            continue
        enriched.append({**row, "analysis": analysis})

    return {
        "summary": {
            "total": len(raw_items),
            "positive": sent_counts["positive"],
            "neutral": sent_counts["neutral"],
            "negative": sent_counts["negative"],
            "avg_rating": round(sum(rated) / len(rated), 2) if rated else None,
        },
        "items": enriched,
    }


def create_feedback_admin(req: AdminFeedbackCreateRequest) -> dict:
    with db_transaction() as cur:
        if not account_repo.get_account_by_id(cur, req.account_id):
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        plan = plan_repo.get_plan_by_id_admin(cur, req.plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Không tìm thấy kế hoạch.")
        return plan_repo.upsert_plan_feedback(
            cur,
            account_id=req.account_id,
            plan_id=req.plan_id,
            rating=req.rating,
            comment=req.comment.strip() if req.comment else None,
        )


def moderate_meal_feedback(feedback_id: int, flag: str, value: bool) -> dict:
    with db_transaction() as cur:
        if not plan_repo.moderate_meal_feedback(cur, feedback_id, flag, value):
            raise HTTPException(404, "Không tìm thấy đánh giá bữa ăn.")
    return {"updated": True}


def update_feedback(kind: str, feedback_id: int, req: AdminFeedbackUpdateRequest) -> dict:
    if kind == "meal":
        raise HTTPException(409, "Đánh giá bữa ăn gốc do người dùng quản lý.")
    if kind not in ("plan", "exercise", "meal"):
        raise HTTPException(status_code=400, detail="Loại phản hồi không hợp lệ.")
    with db_transaction() as cur:
        ok = plan_repo.update_feedback_admin(
            cur,
            kind=kind,
            feedback_id=feedback_id,
            rating=req.rating,
            comment=req.comment.strip() if req.comment else None,
            outcome=req.outcome,
        )
        if not ok:
            raise HTTPException(status_code=404, detail="Không tìm thấy phản hồi.")
    return {"updated": True, "kind": kind, "feedback_id": feedback_id}


def delete_feedback(kind: str, feedback_id: int) -> dict:
    if kind == "meal":
        raise HTTPException(409, "Hãy dùng kiểm duyệt để giữ lại đánh giá bữa ăn gốc.")
    if kind not in ("plan", "exercise", "meal"):
        raise HTTPException(status_code=400, detail="Loại phản hồi không hợp lệ.")
    with db_transaction() as cur:
        deleted = plan_repo.delete_feedback_admin(cur, kind, feedback_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Không tìm thấy phản hồi.")
    return {"deleted": True, "kind": kind, "feedback_id": feedback_id}


# --- Requests ---
def list_recommendation_requests(
    domain: str | None = None,
    execution_status: str | None = None,
    search: str | None = None,
) -> list[dict]:
    with db_connection() as cur:
        return plan_repo.list_requests_admin(cur, domain, execution_status, search)


def get_nutrition_ai_status() -> dict:
    service = _probe_ai_service(get_settings().nutrition_ai_base_url, "AI Dinh dưỡng")
    processor_version = service.get("detail", {}).get("processor_version") or "offline514-r10"
    with db_connection() as cur:
        requests = plan_repo.nutrition_request_counts(cur, processor_version)
    return {"service": service, "requests": requests, "stats_processor_version": processor_version}


def nutrition_request_snapshot(request_id: str) -> dict:
    with db_connection() as cur:
        row = plan_repo.nutrition_request_snapshot_admin(cur, request_id)
    if row is None:
        raise HTTPException(404, "Không tìm thấy yêu cầu đề xuất dinh dưỡng.")
    return row


def delete_recommendation_request(request_id: str) -> dict:
    with db_transaction() as cur:
        deleted, linked_plans = plan_repo.delete_request_admin(cur, request_id)
        if linked_plans > 0:
            raise HTTPException(
                status_code=409,
                detail=f"Yêu cầu này đang liên kết với {linked_plans} kế hoạch. Hãy xóa kế hoạch trước.",
            )
        if not deleted:
            raise HTTPException(status_code=404, detail="Không tìm thấy yêu cầu đề xuất.")
    return {"deleted": True, "request_id": request_id}


# --- Workout AI V3 Ops ---
def _workout_ai_base() -> str:
    base = get_settings().workout_ai_base_url
    if not base:
        raise HTTPException(status_code=503, detail="Chưa cấu hình WORKOUT_AI_URL.")
    return base


def get_workout_ai_status() -> dict:
    base = _workout_ai_base()
    with db_connection() as cur:
        db_summary = health_repo.feedback_consent_summary(cur)
    try:
        with httpx.Client(timeout=get_settings().AI_TIMEOUT_SECONDS) as client:
            resp = client.get(f"{base}/metrics")
            resp.raise_for_status()
            service_data = resp.json()
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Không kết nối được dịch vụ Workout AI V3 tại {base}: {exc}",
        ) from exc
    return {
        "service_base_url": base,
        "operational_feedback": db_summary,
        **service_data,
    }


def retrain_workout_ai(req: WorkoutRetrainRequest) -> dict:
    base = _workout_ai_base()
    with db_connection() as cur:
        operational_logs = health_repo.consented_retrain_feedback(cur)
    try:
        with httpx.Client(timeout=get_settings().WORKOUT_RETRAIN_TIMEOUT_SECONDS) as client:
            resp = client.post(
                f"{base}/retrain",
                json={
                    "operational_logs": operational_logs,
                    "decay_rate": req.decay_rate,
                    "sample_decay": req.sample_decay,
                    "activate": req.activate,
                },
            )
            resp.raise_for_status()
            return resp.json()
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail="Hết thời gian chờ khi huấn luyện lại mô hình Workout AI V3.",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Lỗi gọi endpoint huấn luyện lại Workout AI V3: {exc}",
        ) from exc


def reload_workout_catalog() -> dict:
    base = _workout_ai_base()
    try:
        with httpx.Client(timeout=get_settings().AI_TIMEOUT_SECONDS) as client:
            resp = client.post(f"{base}/reload")
            resp.raise_for_status()
            return resp.json()
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Không tải lại được danh mục bài tập từ Workout AI V3: {exc}",
        ) from exc


def rollback_workout_ai(req: WorkoutRollbackRequest) -> dict:
    base = _workout_ai_base()
    try:
        with httpx.Client(timeout=get_settings().AI_TIMEOUT_SECONDS) as client:
            resp = client.post(f"{base}/rollback", json={"model_dir": req.model_dir})
            resp.raise_for_status()
            return resp.json()
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Không khôi phục được phiên bản model Workout AI V3: {exc}",
        ) from exc
