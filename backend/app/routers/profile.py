from fastapi import APIRouter, Depends

from app.core.deps import get_current_user
from app.schemas.profile import (
    GoalCreateRequest,
    GoalStatusUpdateRequest,
    MeasurementCreateRequest,
    ProfileUpsertRequest,
    TargetWeightUpdateRequest,
)
from app.services import profile_service

router = APIRouter(prefix="/api", tags=["2. Profile, Measurements & Goals"])


@router.get("/profile")
def get_profile(current_user: dict = Depends(get_current_user)):
    return profile_service.get_profile_bundle(current_user["account_id"])


@router.put("/profile")
def upsert_profile(req: ProfileUpsertRequest, current_user: dict = Depends(get_current_user)):
    return profile_service.upsert_profile(current_user["account_id"], req)


@router.post("/measurements")
def create_measurement(
    req: MeasurementCreateRequest, current_user: dict = Depends(get_current_user)
):
    return profile_service.create_measurement(current_user["account_id"], req)


@router.delete("/measurements/{measurement_id}")
def delete_measurement(measurement_id: int, current_user: dict = Depends(get_current_user)):
    return profile_service.delete_measurement(current_user["account_id"], measurement_id)


@router.post("/goals")
def set_goal(req: GoalCreateRequest, current_user: dict = Depends(get_current_user)):
    return profile_service.set_goal(current_user["account_id"], req)


@router.patch("/goals/{goal_id}")
def update_goal_status(
    goal_id: int, req: GoalStatusUpdateRequest, current_user: dict = Depends(get_current_user)
):
    return profile_service.update_goal_status(current_user["account_id"], goal_id, req)


@router.patch("/goals/{goal_id}/target-weight")
def update_target_weight(
    goal_id: int, req: TargetWeightUpdateRequest, current_user: dict = Depends(get_current_user)
):
    return profile_service.update_target_weight(current_user["account_id"], goal_id, req)
