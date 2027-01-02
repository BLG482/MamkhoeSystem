from datetime import datetime, time, timedelta, timezone
from fastapi import HTTPException, status

from app.core.calendar import VIETNAM, local_today
from app.core.database import db_connection, db_transaction
from app.repositories import health_repo, plan_repo, profile_repo
from app.schemas.profile import (
    GoalCreateRequest,
    GoalStatusUpdateRequest,
    MeasurementCreateRequest,
    ProfileUpsertRequest,
    TargetWeightUpdateRequest,
)


def get_profile_bundle(account_id: int) -> dict:
    with db_connection() as cur:
        profile = profile_repo.get_profile(cur, account_id)
        measurements = profile_repo.list_measurements(cur, account_id)
        goals = profile_repo.list_goals(cur, account_id)
    return {
        "profile": profile,
        "measurements": measurements,
        "goals": goals,
    }


def upsert_profile(account_id: int, req: ProfileUpsertRequest) -> dict:
    with db_transaction() as cur:
        profile, ok = profile_repo.upsert_profile(
            cur,
            account_id=account_id,
            date_of_birth=req.date_of_birth,
            sex_for_equation=req.sex_for_equation,
            activity_level=req.activity_level,
            resistance_training=req.resistance_training,
            expected_row_version=req.expected_row_version,
        )
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Hồ sơ đã bị thay đổi từ phiên làm việc khác (xung đột row_version).",
            )
    return profile


def create_measurement(account_id: int, req: MeasurementCreateRequest) -> dict:
    measured_at = req.measured_at or datetime.now(timezone.utc)
    if measured_at.tzinfo is not None:
        measured_at = measured_at.astimezone(timezone.utc).replace(tzinfo=None)
    with db_transaction() as cur:
        measurement_id = profile_repo.create_measurement(
            cur,
            account_id=account_id,
            weight_kg=req.weight_kg,
            height_cm=req.height_cm,
            measured_at=measured_at,
            measurements_confirmed=req.measurements_confirmed,
        )
        items = profile_repo.list_measurements(cur, account_id)
    created = next((m for m in items if m["measurement_id"] == measurement_id), None)
    return {"measurement": created, "measurements": items}


def delete_measurement(account_id: int, measurement_id: int) -> dict:
    with db_transaction() as cur:
        affected = profile_repo.soft_delete_measurement(cur, account_id, measurement_id)
        if affected == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi số đo.")
    return {"deleted": True, "measurement_id": measurement_id}


def set_goal(account_id: int, req: GoalCreateRequest) -> dict:
    with db_transaction() as cur:
        if req.domain == "workout":
            health_repo.lock_owner(cur, account_id)
            previous = profile_repo.get_active_goal(cur, account_id, "workout")
            if previous:
                plan_repo.stop_workout_for_goal(cur, account_id, previous["goal_id"])
        # Enforce max 1 active goal per domain while preserving historical goals
        profile_repo.stop_active_goals_in_domain(cur, account_id, req.domain)
        created = profile_repo.create_goal(
            cur,
            account_id=account_id,
            domain=req.domain,
            goal_type=req.goal_type,
            starting_weight_kg=req.starting_weight_kg,
            target_weight_kg=req.target_weight_kg,
            target_date=req.target_date,
            note=req.note,
        )
    return created


def update_goal_status(account_id: int, goal_id: int, req: GoalStatusUpdateRequest) -> dict:
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        updated, ok = profile_repo.update_goal_status(
            cur,
            account_id=account_id,
            goal_id=goal_id,
            status=req.status,
            expected_row_version=req.expected_row_version,
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy mục tiêu.")
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Mục tiêu đã được cập nhật ở phiên khác (xung đột row_version).",
            )
        if updated["domain"] == "workout":
            plan_repo.stop_workout_for_goal(cur, account_id, goal_id)
    return updated


def update_target_weight(account_id: int, goal_id: int, req: TargetWeightUpdateRequest) -> dict:
    conflict = "Mục tiêu đã thay đổi. Hãy tải lại hồ sơ trước khi lưu mốc."
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        goal = profile_repo.get_active_goal(cur, account_id, "nutrition")
        if not goal or goal["goal_id"] != goal_id or goal["row_version"] != req.expected_row_version:
            raise HTTPException(409, conflict)
        if not profile_repo.get_profile(cur, account_id):
            raise HTTPException(422, "Hãy hoàn thiện hồ sơ trước khi lưu mốc.")

        target = req.target_weight_kg
        if target is not None:
            tomorrow = datetime.combine(local_today() + timedelta(days=1), time.min, VIETNAM)
            weight = profile_repo.latest_weight_before(
                cur, account_id, tomorrow.astimezone(timezone.utc).replace(tzinfo=None)
            )
            if weight is None:
                raise HTTPException(422, "Hãy thêm cân nặng hiện tại trước khi lưu mốc.")
            kind = goal["goal_type"]
            if kind in ("lose", "lose_weight"):
                valid = target < weight
                rule = "thấp hơn"
            elif kind in ("gain", "gain_muscle"):
                valid = target >= weight
                rule = "bằng hoặc cao hơn"
            elif kind in ("maintain", "maintenance"):
                valid = target == weight
                rule = "bằng"
            else:
                raise HTTPException(422, "Hãy kiểm tra lại mục tiêu dinh dưỡng trong Hồ sơ.")
            if not valid:
                raise HTTPException(422, f"Cân nặng đích phải {rule} cân nặng hiện tại ({float(weight):g} kg).")

        if goal["target_weight_kg"] != target:
            if not profile_repo.update_target_weight(cur, account_id, goal_id, req.expected_row_version, target):
                raise HTTPException(409, conflict)
            goal["target_weight_kg"] = target
            goal["row_version"] += 1
    return goal
