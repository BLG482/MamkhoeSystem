import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
from app.repositories import account_repo, health_repo, plan_repo
from app.schemas.admin import LockAccountRequest, WorkoutRetrainRequest, WorkoutRollbackRequest


def list_accounts(search: str | None = None) -> list[dict]:
    with db_connection() as cur:
        return account_repo.list_accounts_admin(cur, search)


def set_account_lock(account_id: int, req: LockAccountRequest) -> dict:
    with db_transaction() as cur:
        updated = account_repo.set_account_lock(cur, account_id, req.locked, req.lock_reason)
        if not updated:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if req.locked:
            account_repo.revoke_all_sessions_for_account(cur, account_id)
    return {
        "account_id": updated["account_id"],
        "email": updated["email"],
        "locked": updated["locked_at"] is not None,
        "lock_reason": updated["lock_reason"],
    }


def list_recommendation_requests(
    domain: str | None = None, execution_status: str | None = None
) -> list[dict]:
    with db_connection() as cur:
        return plan_repo.list_requests_admin(cur, domain, execution_status)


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
