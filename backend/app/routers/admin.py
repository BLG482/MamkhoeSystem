from typing import Optional
from fastapi import APIRouter, Depends

from app.core.deps import require_admin
from app.schemas.admin import LockAccountRequest, WorkoutRetrainRequest, WorkoutRollbackRequest
from app.services import admin_service

router = APIRouter(prefix="/api/admin", tags=["5. Admin"])


@router.get("/accounts")
def list_accounts(search: Optional[str] = None, _admin: dict = Depends(require_admin)):
    return admin_service.list_accounts(search)


@router.patch("/accounts/{account_id}/lock")
def set_account_lock(
    account_id: int, req: LockAccountRequest, _admin: dict = Depends(require_admin)
):
    return admin_service.set_account_lock(account_id, req)


@router.get("/requests")
def list_recommendation_requests(
    domain: Optional[str] = None,
    execution_status: Optional[str] = None,
    _admin: dict = Depends(require_admin),
):
    return admin_service.list_recommendation_requests(domain, execution_status)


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
