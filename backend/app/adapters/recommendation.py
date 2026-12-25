from datetime import date
import hmac
from math import isfinite

from fastapi import HTTPException
from pydantic import ValidationError

from app.schemas.health import Nutrition, Preferences, Workout

ACTIVITY = {"inactive": "sedentary", "low_active": "light", "active": "moderate", "very_active": "high"}
NUTRITION_GOALS = {"maintain": "maintain", "lose": "lose_weight", "lose_weight": "lose_weight",
                   "gain_muscle": "gain_muscle"}
WORKOUT_GOALS = {"maintain": "maintenance", "lose_weight": "fat_loss", "gain_muscle": "muscle_gain",
                 "hypertrophy": "muscle_gain", **{k: k for k in
                 ("fat_loss", "muscle_gain", "maintenance", "endurance", "flexibility")}}


def invalid(field, code="INVALID_PROFILE"):
    raise HTTPException(422, {"code": code, "field": field})


def measurements(profile, rows, day: date):
    if not profile:
        invalid("profile")
    dob = profile["date_of_birth"]
    age = day.year - dob.year - ((day.month, day.day) < (dob.month, dob.day))
    if age < 19:
        invalid("age", "OUT_OF_SCOPE_AGE")
    if profile["sex_for_equation"] not in ("female", "male"):
        invalid("sex_for_equation")
    if profile["activity_level"] not in ACTIVITY:
        invalid("activity_level")

    values = {"age": age}
    sources = {}
    confirmations = []
    # Rows are ordered by measured_at DESC, measurement_id DESC by profile_repo.
    for field, low, high in (("height_cm", 120, 220), ("weight_kg", 35, 160)):
        row = next((r for r in rows if r[field] is not None and r["measured_at"].date() <= day), None)
        if not row:
            invalid(field, "MISSING_MEASUREMENT")
        value = float(row[field])
        if not isfinite(value) or value <= 0:
            invalid(field)
        confirmed = row.get("measurements_confirmed")
        if not low <= value <= high and confirmed is not True:
            invalid(field, "MEASUREMENT_CONFIRMATION_REQUIRED")
        if confirmed is not None:
            confirmations.append(confirmed)
        values[field] = value
        sources[field] = row["measurement_id"]
    # A confirmation of an unusual reading belongs to that specific source row.
    unusual = not 120 <= values["height_cm"] <= 220 or not 35 <= values["weight_kg"] <= 160
    if unusual or len(confirmations) == 2:
        values["measurements_confirmed"] = unusual or all(confirmations)
    return values, sources


def nutrition(profile, values, goal, saved, preferences, req):
    flags = {key: getattr(req, key) for key in Nutrition.model_fields}
    if not saved or any(saved.get(k) is not v for k, v in flags.items()):
        invalid("nutrition/profile", "RECONFIRM_PROFILE")
    if not flags["healthy_adult_confirmed"] or flags["pregnant_or_breastfeeding"] or flags[
        "eating_disorder_or_unexplained_weight_change"
    ]:
        invalid("nutrition/profile", "OUT_OF_SCOPE_HEALTH")
    if type(profile.get("resistance_training")) is not bool:
        invalid("resistance_training")
    target = NUTRITION_GOALS.get((goal or {}).get("goal_type"))
    if not target:
        invalid("goal", "UNSUPPORTED_NUTRITION_GOAL")
    result = dict(values, **flags, goal=target, sex_for_equation=profile["sex_for_equation"],
                  activity_category=profile["activity_level"], resistance_training=profile["resistance_training"])
    if goal.get("target_weight_kg") is not None:
        weight = float(goal["target_weight_kg"])
        current = values["weight_kg"]
        if not isfinite(weight) or weight <= 0 or not {
            "maintain": weight == current, "lose_weight": weight < current, "gain_muscle": weight >= current
        }[target]:
            invalid("goal_weight_kg", "INCONSISTENT_TARGET")
        result["goal_weight_kg"] = weight
    if target == "lose_weight":
        height_m = values["height_cm"] / 100
        if min(values["weight_kg"], result.get("goal_weight_kg", values["weight_kg"])) / height_m**2 < 18.5:
            invalid("goal", "NEEDS_TARGET_REVIEW")
    try:
        prefs = Preferences.model_validate(preferences)
    except ValidationError:
        invalid("nutrition/preferences", "INVALID_PREFERENCES")
    return {"profile": result, **prefs.model_dump()}


def workout(
    profile,
    values,
    goal,
    saved,
    uid,
    secret,
    request_id,
    week_index,
    period_start,
    *,
    fatigue: int = 3,
    user_logs: list[dict] | None = None,
    current_session_idx: int = 0,
    decay_rate: float = 0.5,
):
    if not saved:
        invalid("workout/profile")
    target = WORKOUT_GOALS.get((goal or {}).get("goal_type"))
    if not target:
        invalid("goal", "UNSUPPORTED_WORKOUT_GOAL")
    fields = {key: saved.get(key) for key in Workout.model_fields}
    fields["experience_level"] = {"beginner": "Beginner", "intermediate": "Intermediate",
                                  "advanced": "Expert"}.get(fields["experience_level"], fields["experience_level"])
    try:
        settings = Workout.model_validate(fields).model_dump()
    except ValidationError as exc:
        invalid(str(exc.errors()[0]["loc"][0]))
    if not secret:
        raise HTTPException(503, "Thiếu cấu hình WORKOUT_USER_SECRET.")
    alias = hmac.digest(secret.encode(), f"workout:{uid}".encode(), "sha256").hex()
    result = {k: values[k] for k in ("age", "height_cm", "weight_kg")}
    result.update(settings, user_id=alias, goal=target, gender=profile["sex_for_equation"],
                  activity_level=ACTIVITY[profile["activity_level"]])
    context = dict(
        request_id=request_id,
        week_index=week_index,
        period_start=period_start.isoformat(),
        exclude_exercise_ids=[],
        require_description=False,
        fatigue=fatigue,
        decay_rate=decay_rate,
        current_session_idx=current_session_idx,
        user_logs=list(user_logs or []),
    )
    return {"profile": result, "context": context}
