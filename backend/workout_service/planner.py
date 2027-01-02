from collections import Counter
from datetime import timedelta
from math import ceil
from uuid import uuid4

import pandas as pd

from app.intelligence.workout_feedback import disliked_exercises
from app.processors.base import ProcessorOutput

OFFSETS = {2: (0, 3), 3: (0, 2, 4), 4: (0, 1, 3, 5), 5: (0, 1, 3, 4, 5)}
UPPER = ("Chest", "Back", "Shoulders", "Biceps", "Triceps")
LOWER = ("Quadriceps", "Hamstrings", "Glutes", "Abdominals")
LABELS = {
    "Chest": "Ngực",
    "Back": "Lưng",
    "Shoulders": "Vai",
    "Biceps": "Tay trước",
    "Triceps": "Tay sau",
    "Quadriceps": "Đùi trước",
    "Hamstrings": "Đùi sau",
    "Glutes": "Mông",
    "Abdominals": "Bụng",
}


def exercise_row(ex, order, vi, display_names):
    rx = ex["prescription"]
    timed = rx["mode"] == "seconds"
    body_group = ex.get("body_group")
    body_part = ex.get("body_part")
    equipment = ex.get("equipment")
    ex_type = ex.get("exercise_type")
    pattern = ex.get("movement_pattern")
    snapshot = {
        k: ex.get(k)
        for k in (
            "body_part",
            "body_group",
            "equipment",
            "level",
            "exercise_type",
            "ranking_score",
            "prescription",
            "description_display",
            "movement_pattern",
        )
    }
    snapshot.update({
        "body_group_vi": vi["group"].get(body_group, body_group),
        "body_part_vi": vi["part"].get(body_part, body_part),
        "equipment_vi": vi["equipment"].get(equipment, equipment),
        "exercise_type_vi": vi["type"].get(ex_type, ex_type),
        "movement_pattern_vi": vi["pattern"].get(pattern, pattern),
    })
    return dict(
        exercise_key=str(uuid4()),
        exercise_order=order,
        source_exercise_ref=ex["exercise_id"],
        exercise_name=display_names.get(ex["exercise_id"], ex["name"]),
        prescription_type="duration" if timed else "reps",
        sets=rx["sets"],
        reps_min=None if timed else rx["reps"],
        reps_max=None if timed else rx["reps"],
        duration_seconds=rx["work_seconds_per_set"] if timed else None,
        rest_seconds=rx["rest_seconds"],
        detail_snapshot=snapshot,
    )


def replaceable_dislikes(engine, profile, context, disliked):
    """Preserve the builder's target coverage and preference for on-goal exercises."""
    if not disliked:
        return set()
    config = engine.load_templates()
    weights = engine.goal_types[profile["goal"]]
    alternatives = {}
    rejected = {}
    for ex in engine.candidates(profile, context):
        if engine.prescription_for(ex, profile["goal"], config) is None:
            continue
        part = ex["body_part"]
        target = engine.groups[part] if context.get("target_body_groups") else part
        on_goal = weights.get(ex["exercise_type"], 0) > 0
        eid = ex["exercise_id"]
        if eid in disliked:
            rejected[eid] = (target, on_goal)
        else:
            alternatives[target] = alternatives.get(target, False) or on_goal
    return {
        eid for eid, (target, on_goal) in rejected.items()
        if target in alternatives and (not on_goal or alternatives[target])
    }


def plan_week(engine, request):
    p = request.profile.model_dump()
    if isinstance(p.get("preferred_equipment"), list):
        p["preferred_equipment"] = p["preferred_equipment"][0] if p["preferred_equipment"] else None
    ctx = request.context
    offsets = OFFSETS[p["days_per_week"]]
    versions = dict(
        processor_version="weekly-v3-feedback",
        model_version=engine.version,
        data_version=engine.data_version,
    )
    user_logs = [item.model_dump() for item in ctx.user_logs]
    current_session_idx = ctx.current_session_idx
    disliked = disliked_exercises(user_logs, p["user_id"], current_session_idx)
    decay_rate = ctx.decay_rate if ctx.decay_rate is not None else engine.default_decay_rate
    base = dict(
        exclude_exercise_ids=ctx.exclude_exercise_ids,
        require_description=ctx.require_description,
        fatigue=ctx.fatigue,
    )
    eligible = engine.candidates(p, dict(base, target_body_groups=list(LABELS)))
    available = {engine.groups[e["body_part"]] for e in eligible}
    preferred = set(p["preferred_body_groups"])
    counts = Counter()
    used = set()
    previous = set()
    sessions, audit = [], []

    for index, offset in enumerate(offsets):
        # Prefer alternating upper/lower days. Never repeat a primary group on adjacent days.
        pool = available - previous if index and offset == offsets[index - 1] + 1 else available
        primary = UPPER if index % 2 == 0 else LOWER
        priority = list(primary) + [g for g in LABELS if g not in primary]
        if p["goal"] in ("endurance", "fat_loss", "maintenance", "flexibility") and len(offsets) <= 3:
            priority = [
                "Chest",
                "Quadriceps",
                "Abdominals",
                "Back",
                "Glutes",
                "Shoulders",
                "Hamstrings",
                "Biceps",
                "Triceps",
            ]
        groups = sorted(pool, key=lambda g: (counts[g], g not in preferred, priority.index(g)))
        limit = 2 if p["minutes_per_session"] < 30 else 3
        targets = groups[:limit]
        result = None
        best_dislike_count = None
        # Try new exercises first. Relax only weekly repetition, never explicit exclusions.
        for excluded in (used, set()) if used else (set(),):
            if not targets:
                break
            context = dict(
                base,
                request_id=f"{ctx.request_id}-{index + 1}",
                target_body_groups=targets,
                exclude_exercise_ids=sorted(set(ctx.exclude_exercise_ids) | excluded),
            )
            attempt = engine.rank(
                p,
                context,
                user_logs=user_logs,
                current_session_idx=current_session_idx,
                decay_rate=decay_rate,
            )
            if attempt["status"] == "assembled":
                # Prefer a repeat over forcing a disliked exercise to keep the week unique.
                count = sum(e["exercise_id"] in disliked for e in attempt["exercises"])
                if best_dislike_count is None or count < best_dislike_count:
                    result, best_dislike_count = attempt, count
                if count == 0:
                    break
        if result is None:
            return ProcessorOutput(
                **versions,
                execution_status="infeasible",
                result_code="NO_FEASIBLE_WEEK",
                error_message=f"Không ghép đủ buổi {index + 1} theo điều kiện đã chọn.",
            )
        exercises = result["exercises"]
        seconds = result["estimated_total_seconds"]
        ids = {e["exercise_id"] for e in exercises}
        if not ids or len(ids) != len(exercises) or seconds > p["minutes_per_session"] * 60:
            return ProcessorOutput(**versions, execution_status="error", result_code="INVALID_SESSION")
        previous = set(targets)
        counts.update(targets)
        audit.append(
            dict(
                groups=targets,
                repeated_ids=sorted(used & ids),
                seconds=seconds,
                warmup_seconds=result["reserved_warmup_seconds"],
                cooldown_seconds=result["reserved_cooldown_seconds"],
            )
        )
        used.update(ids)
        sessions.append(
            dict(
                session_key=str(uuid4()),
                session_order=index + 1,
                scheduled_date=(ctx.period_start + timedelta(days=offset)).isoformat(),
                session_name=" · ".join(LABELS[g] for g in targets),
                estimated_duration_minutes=ceil(seconds / 60),
                exercises=[exercise_row(e, n, engine.vi, engine.display_names) for n, e in enumerate(exercises, 1)],
            )
        )

    rest = [(ctx.period_start + timedelta(days=d)).isoformat() for d in range(7) if d not in offsets]
    prior_sessions = len({item["session_idx"] for item in user_logs}) if user_logs else 0
    return ProcessorOutput(
        **versions,
        execution_status="passed",
        result_code="WEEK_ASSEMBLED",
        target_snapshot=dict(
            goal=p["goal"],
            days_per_week=len(offsets),
            minutes_per_session=p["minutes_per_session"],
            fatigue=ctx.fatigue,
        ),
        validation_snapshot=dict(
            model_version=engine.version,
            uses_feedback_history=engine.uses_history,
            adaptation_mode="personalized_with_feedback" if user_logs else "cold_start",
            feedback_history_sessions=prior_sessions,
            feedback_history_rows=len(user_logs),
            decay_rate=decay_rate,
            sessions=audit,
            rest_dates=rest,
            unavailable_preferences=sorted(preferred - available),
            limitations=result["limitations"],
        ),
        payload=dict(week_index=ctx.week_index, sessions=sessions, rest_dates=rest),
    )


def swap_exercise(engine, request):
    """Rank safe, goal-compatible replacement exercises for one workout slot using live V3 model."""
    p = request.profile.model_dump()
    if isinstance(p.get("preferred_equipment"), list):
        p["preferred_equipment"] = p["preferred_equipment"][0] if p["preferred_equipment"] else None
    ctx = request.context
    config = engine.load_templates()

    target_group = ctx.target_body_group
    target_part = ctx.target_body_part
    if target_group not in LABELS:
        if target_part and target_part in engine.groups:
            target_group = engine.groups[target_part]
        else:
            orig = next((c for c in engine.catalog if c["exercise_id"] == ctx.replace_exercise_id), None)
            if orig:
                target_part = target_part or orig["body_part"]
                target_group = engine.groups.get(orig["body_part"], target_group)

    hard_exclude = {ctx.replace_exercise_id, *ctx.session_exercise_ids}
    soft_exclude = hard_exclude | set(ctx.exclude_exercise_ids)

    def _eligible(excluded_ids: set[str]):
        filter_ctx = {
            "request_id": ctx.request_id,
            "target_body_groups": [target_group],
            "exclude_exercise_ids": sorted(excluded_ids),
            "require_description": ctx.require_description,
            "fatigue": ctx.fatigue,
        }
        raw_candidates = engine.candidates(p, filter_ctx)
        pool = []
        seen_ids = set()
        for cand in raw_candidates:
            eid = cand["exercise_id"]
            if eid in seen_ids:
                continue
            seen_ids.add(eid)
            rx = engine.prescription_for(cand, p["goal"], config)
            if rx is not None:
                pool.append((cand, rx))
        return pool, filter_ctx

    cycled_reset = False
    pool, filter_ctx = _eligible(soft_exclude)
    if not pool and soft_exclude != hard_exclude:
        pool, filter_ctx = _eligible(hard_exclude)
        cycled_reset = True

    if not pool:
        return {
            "status": "no_alternative",
            "model_version": engine.version,
            "data_version": engine.data_version,
            "body_group": target_group,
            "body_group_vi": engine.vi["group"].get(target_group, target_group),
            "replacement": None,
            "alternatives": [],
            "cycled_reset": cycled_reset,
            "total_eligible": 0,
            "error_message": "Không còn bài tập thay thế phù hợp với dụng cụ, trình độ và vùng chấn thương hiện tại.",
        }

    user_logs = [item.model_dump() for item in ctx.user_logs]
    disliked = disliked_exercises(user_logs, p["user_id"], ctx.current_session_idx)
    decay_rate = ctx.decay_rate if ctx.decay_rate is not None else engine.default_decay_rate
    feature_names = engine.meta["features"]
    if engine.uses_history:
        prior_logs = engine.build_user_history_index(user_logs, p["user_id"], ctx.current_session_idx)
        feat_rows = [
            engine.features_with_history(
                p,
                filter_ctx,
                cand,
                config=config,
                prior_logs=prior_logs,
                current_session_idx=ctx.current_session_idx,
                decay_rate=decay_rate,
            )
            for cand, _ in pool
        ]
    else:
        feat_rows = [engine.features_for(p, filter_ctx, cand, config) for cand, _ in pool]

    frame = pd.DataFrame(feat_rows)
    encoded = engine.encode_model_features(frame, feature_names, engine.meta["categories"])
    raw_scores = [float(s) for s in engine.model.predict(encoded, num_threads=2)]
    lo, hi = min(raw_scores), max(raw_scores)
    spread = hi - lo

    goal_weights = engine.goal_types.get(p["goal"], {})
    week_set = set(ctx.week_exercise_ids) - hard_exclude
    session_patterns = set(ctx.session_movement_patterns)

    scored = []
    for (cand, rx), raw_score in zip(pool, raw_scores):
        eid = cand["exercise_id"]
        part = cand["body_part"]
        group = engine.groups.get(part, target_group)
        pattern = engine.movement_pattern_of(cand)
        is_on_goal = 1 if goal_weights.get(cand["exercise_type"], 0) > 0 else 0
        norm_lgb = (raw_score - lo) / spread if spread > 1e-9 else 1.0
        composite = norm_lgb
        if eid not in week_set:
            composite += 0.25
        if pattern not in session_patterns:
            composite += 0.20
        if target_part and part == target_part:
            composite += 0.10
        if cand["level"] == p["experience_level"]:
            composite += 0.03
        scored.append((is_on_goal, composite, raw_score, cand, rx, group, pattern))

    # Keep valid explicit choices available, but suggest a suitable alternative first.
    scored.sort(key=lambda item: (-item[0], item[3]["exercise_id"] in disliked,
                                  -item[1], -item[2], item[3]["exercise_id"]))

    def _to_row(item, rank_num: int):
        _, _, raw_score, cand, rx, group, pattern = item
        ex_dict = {
            "exercise_id": cand["exercise_id"],
            "name": cand["name"],
            "body_part": cand["body_part"],
            "body_group": group,
            "equipment": cand["equipment"],
            "exercise_type": cand["exercise_type"],
            "level": cand["level"],
            "movement_pattern": pattern,
            "description_display": engine.display_description(cand),
            "ranking_score": round(raw_score, 6),
            "prescription": rx,
        }
        row = exercise_row(ex_dict, ctx.exercise_order, engine.vi, engine.display_names)
        row["detail_snapshot"]["swapped_from"] = ctx.replace_exercise_id
        row["detail_snapshot"]["in_other_week_day"] = cand["exercise_id"] in week_set
        row["detail_snapshot"]["swap_rank"] = rank_num
        return row

    ranked_rows = [_to_row(item, idx + 1) for idx, item in enumerate(scored)]
    alternatives = ranked_rows[: ctx.max_alternatives]

    if ctx.preferred_exercise_id:
        chosen = next(
            (row for row in ranked_rows if row["source_exercise_ref"] == ctx.preferred_exercise_id),
            None,
        )
        if chosen is None:
            return {
                "status": "invalid_choice",
                "model_version": engine.version,
                "data_version": engine.data_version,
                "body_group": target_group,
                "body_group_vi": engine.vi["group"].get(target_group, target_group),
                "replacement": None,
                "alternatives": alternatives,
                "cycled_reset": cycled_reset,
                "total_eligible": len(ranked_rows),
                "error_message": "Bài tập được chọn không hợp lệ hoặc không đáp ứng điều kiện an toàn hiện tại.",
            }
        replacement = chosen
    else:
        replacement = alternatives[0]

    return {
        "status": "swapped",
        "model_version": engine.version,
        "data_version": engine.data_version,
        "body_group": target_group,
        "body_group_vi": engine.vi["group"].get(target_group, target_group),
        "replacement": replacement,
        "alternatives": alternatives,
        "cycled_reset": cycled_reset,
        "total_eligible": len(ranked_rows),
        "error_message": None,
    }
