"""Build weekly previews without changing the active workout plan or profile."""
import json
from uuid import uuid4

from fastapi import HTTPException

from app.adapters.recommendation import WORKOUT_GOALS
from app.repositories import health_repo, plan_repo, profile_repo
from app.schemas.health import Workout


def program_of(plan):
    snapshot = (plan or {}).get("validation_snapshot")
    if isinstance(snapshot, str):
        snapshot = json.loads(snapshot)
    return (snapshot or {}).get("program")


def _settings(row):
    return {k: row.get(k) for k in Workout.model_fields} if row else None


def prepare(cur, uid, req, goal, saved):
    current = plan_repo.current_workout(cur, uid)
    previous = program_of(current)
    active_type = WORKOUT_GOALS.get((goal or {}).get("goal_type"))
    base = {
        "base_plan_id": current["plan_id"] if current else None,
        "base_goal_id": goal["goal_id"] if goal else None,
        "base_goal": active_type,
        "base_settings": _settings(saved),
    }
    if req.program:
        proposed = req.program
        if active_type != proposed.goal:
            goal = {"goal_type": proposed.goal, "scope": "preview"}
        program = dict(base, ref=str(uuid4()), weeks=proposed.weeks, goal=proposed.goal,
                       settings=proposed.settings.model_dump(), continuing=False)
        return goal, program["settings"], 1, program

    if not current or current["plan_id"] != req.continue_from_plan_id:
        raise HTTPException(409, "Lịch tập đang áp dụng đã thay đổi. Hãy mở lại lịch hiện tại.")
    if not goal or not active_type or current["goal_id"] != goal["goal_id"] or not saved:
        raise HTTPException(409, "Mục tiêu hoặc hồ sơ tập đã thay đổi. Hãy thiết lập chương trình mới.")
    if req.period_start.isoformat() <= str(current["period_end"]):
        raise HTTPException(422, "Tuần tiếp theo phải bắt đầu sau ngày kết thúc tuần hiện tại.")
    index = int(current.get("program_week_index") or 1)
    weeks = previous["weeks"] if previous else max(8, index)
    if index >= weeks:
        raise HTTPException(409, "Đây là tuần cuối. Hãy tổng kết hoặc bắt đầu chương trình mới.")
    if previous and previous["goal"] != active_type:
        raise HTTPException(409, "Mục tiêu của chương trình đã thay đổi.")
    program = dict(base, ref=current.get("source_program_ref") or str(uuid4()),
                   weeks=weeks, goal=active_type, continuing=True)
    return goal, saved, index + 1, program


def apply(cur, plan, confirm_goal_change):
    """Called with the account and preview locked in the plan application transaction."""
    program = program_of(plan)
    if not program:
        return  # Existing single-week previews have no deferred profile edits.
    uid = plan["account_id"]
    current = plan_repo.current_workout(cur, uid)
    active = profile_repo.get_active_goal(cur, uid, "workout")
    saved = health_repo.profile(cur, uid, Workout)
    if ((current or {}).get("plan_id") != program["base_plan_id"]
            or (active or {}).get("goal_id") != program["base_goal_id"]
            or WORKOUT_GOALS.get((active or {}).get("goal_type")) != program["base_goal"]
            or _settings(saved) != program["base_settings"]):
        raise HTTPException(409, "Lịch hoặc hồ sơ đã thay đổi. Hãy tạo lại bản xem trước.")
    if program["continuing"]:
        if not current.get("source_program_ref"):
            # Attach a pre-program week to its first continuation for progress reporting.
            cur.execute("UPDATE plans SET source_program_ref=%s WHERE plan_id=%s AND account_id=%s",
                        (program["ref"], current["plan_id"], uid))
        return
    if not active or program["base_goal"] != program["goal"]:
        if active and not confirm_goal_change:
            raise HTTPException(409, "Hãy xác nhận đổi mục tiêu trước khi áp dụng chương trình mới.")
        profile_repo.stop_active_goals_in_domain(cur, uid, "workout")
        active = profile_repo.create_goal(cur, uid, "workout", program["goal"], None, None, None, None)
        plan_repo.bind_workout_goal(cur, plan, active["goal_id"])
    if program["settings"] != program["base_settings"]:
        health_repo.profile(cur, uid, Workout, Workout.model_validate(program["settings"]))


def finish(cur, plan):
    uid = plan["account_id"]
    active = profile_repo.get_active_goal(cur, uid, "workout")
    if (plan["status"] != "applied" or not plan["is_current"] or not active
            or active["goal_id"] != plan["goal_id"]):
        raise HTTPException(409, "Chương trình đã thay đổi. Hãy mở lại lịch đang tập.")
    program = program_of(plan)
    if (plan.get("program_week_index") or 1) < (program["weeks"] if program else 8):
        raise HTTPException(400, "Chương trình chưa đến tuần cuối.")
    _, changed = profile_repo.update_goal_status(cur, uid, active["goal_id"], "completed", active["row_version"])
    if not changed:
        raise HTTPException(409, "Mục tiêu đã thay đổi. Hãy tải lại lịch.")
