from collections import Counter
from datetime import timedelta
from math import ceil
from uuid import uuid4

from app.processors.base import ProcessorOutput

OFFSETS = {2: (0, 3), 3: (0, 2, 4), 4: (0, 1, 3, 5), 5: (0, 1, 3, 4, 5)}
UPPER = ("Chest", "Back", "Shoulders", "Biceps", "Triceps")
LOWER = ("Quadriceps", "Hamstrings", "Glutes", "Abdominals")
LABELS = {"Chest": "Ngực", "Back": "Lưng", "Shoulders": "Vai", "Biceps": "Tay trước",
          "Triceps": "Tay sau", "Quadriceps": "Đùi trước", "Hamstrings": "Đùi sau",
          "Glutes": "Mông", "Abdominals": "Bụng"}


def exercise_row(ex, order):
    rx = ex["prescription"]
    timed = rx["mode"] == "seconds"
    return dict(
        exercise_key=str(uuid4()), exercise_order=order, source_exercise_ref=ex["exercise_id"],
        exercise_name=ex["name"], prescription_type="duration" if timed else "reps",
        sets=rx["sets"], reps_min=None if timed else rx["reps"], reps_max=None if timed else rx["reps"],
        duration_seconds=rx["work_seconds_per_set"] if timed else None, rest_seconds=rx["rest_seconds"],
        detail_snapshot={k: ex.get(k) for k in ("body_part", "body_group", "equipment", "level",
                         "exercise_type", "ranking_score", "prescription", "description_display")},
    )


def plan_week(engine, request):
    p = request.profile.model_dump()
    ctx = request.context
    offsets = OFFSETS[p["days_per_week"]]
    versions = dict(processor_version="weekly-v1", model_version=engine.version, data_version=engine.data_version)
    base = dict(exclude_exercise_ids=ctx.exclude_exercise_ids, require_description=ctx.require_description)
    eligible = engine.candidates(p, dict(base, target_body_groups=list(LABELS)))
    available = {engine.groups[e["body_part"]] for e in eligible}
    preferred = set(p["preferred_body_groups"])
    counts = Counter()
    used = set()
    previous = set()
    sessions, audit = [], []
    for index, offset in enumerate(offsets):
        # Prefer alternating upper/lower days. Never repeat a primary group on adjacent days.
        pool = available - previous if index and offset == offsets[index-1] + 1 else available
        primary = UPPER if index % 2 == 0 else LOWER
        priority = list(primary) + [g for g in LABELS if g not in primary]
        if p["goal"] in ("endurance", "fat_loss", "maintenance", "flexibility") and len(offsets) <= 3:
            priority = ["Chest", "Quadriceps", "Abdominals", "Back", "Glutes", "Shoulders",
                        "Hamstrings", "Biceps", "Triceps"]
        groups = sorted(pool, key=lambda g: (counts[g], g not in preferred, priority.index(g)))
        limit = 2 if p["minutes_per_session"] < 30 else 3
        targets = groups[:limit]
        result = None
        # Try new exercises first. Relax only weekly repetition, never explicit exclusions.
        for excluded in (used, set()) if used else (set(),):
            if not targets:
                break
            context = dict(base, request_id=f"{ctx.request_id}-{index+1}", target_body_groups=targets,
                           exclude_exercise_ids=sorted(set(ctx.exclude_exercise_ids) | excluded))
            attempt = engine.rank(p, context)
            if attempt["status"] == "assembled":
                result = attempt
                break
        if result is None:
            return ProcessorOutput(**versions, execution_status="infeasible", result_code="NO_FEASIBLE_WEEK",
                                   error_message=f"Không ghép đủ buổi {index+1} theo điều kiện đã chọn.")
        exercises = result["exercises"]
        seconds = result["estimated_total_seconds"]
        ids = {e["exercise_id"] for e in exercises}
        if not ids or len(ids) != len(exercises) or seconds > p["minutes_per_session"] * 60:
            return ProcessorOutput(**versions, execution_status="error", result_code="INVALID_SESSION")
        previous = set(targets)
        counts.update(targets)
        audit.append(dict(groups=targets, repeated_ids=sorted(used & ids), seconds=seconds,
                          warmup_seconds=result["reserved_warmup_seconds"],
                          cooldown_seconds=result["reserved_cooldown_seconds"]))
        used.update(ids)
        sessions.append(dict(session_key=str(uuid4()), session_order=index+1,
                             scheduled_date=(ctx.period_start + timedelta(days=offset)).isoformat(),
                             session_name=" · ".join(LABELS[g] for g in targets),
                             estimated_duration_minutes=ceil(seconds / 60),
                             exercises=[exercise_row(e, n) for n, e in enumerate(exercises, 1)]))
    rest = [(ctx.period_start + timedelta(days=d)).isoformat() for d in range(7) if d not in offsets]
    return ProcessorOutput(**versions, execution_status="passed", result_code="WEEK_ASSEMBLED",
                           target_snapshot=dict(goal=p["goal"], days_per_week=len(offsets),
                                                minutes_per_session=p["minutes_per_session"]),
                           validation_snapshot=dict(sessions=audit, rest_dates=rest,
                                                    unavailable_preferences=sorted(preferred - available),
                                                    limitations=result["limitations"]),
                           payload=dict(week_index=ctx.week_index, sessions=sessions, rest_dates=rest))
