import json
from datetime import datetime, timedelta, timezone

from app.intelligence.workout_feedback import has_preference_signal
from app.schemas.health import Nutrition, Workout, MealFeedback, ExerciseFeedback

# SQL identifiers come only from these internal mappings and closed Pydantic schemas.
PROFILES = {Nutrition: "nutrition_profiles", Workout: "workout_profiles"}
ITEMS = {
    MealFeedback: ("meal", "planned_meals i", "i.plan_id"),
    ExerciseFeedback: ("exercise", "planned_exercises i JOIN planned_sessions s "
                       "ON s.planned_session_id=i.planned_session_id", "s.plan_id"),
}
NEGATIVE_SKIP_REASONS = {
    "Không thích bài này",
    "Quá khó",
    "Không thoải mái khi tập",
}
TIME_CONSTRAINT = "Không đủ thời gian"
EQUIPMENT_CONSTRAINT = "Thiếu dụng cụ"


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def lock_owner(cur, uid):
    cur.execute("SELECT account_id FROM accounts WHERE account_id=%s FOR UPDATE", (uid,))
    return cur.fetchone()


def upsert(cur, table, keys, fields):
    columns = [*keys, *fields]
    updates = ", ".join(f"{k}=%s" for k in fields)
    cur.execute(
        f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join(['%s'] * len(columns))}) "
        f"ON DUPLICATE KEY UPDATE {updates}",
        (*keys.values(), *fields.values(), *fields.values()),
    )


def profile(cur, uid, schema, req=None):
    table = PROFILES[schema]
    if req is not None:
        fields = req.model_dump()
        if schema is Nutrition:
            fields["confirmed_at"] = utcnow()
        else:
            fields = {k: json.dumps(v) if isinstance(v, list) else v for k, v in fields.items()}
        upsert(cur, table, {"account_id": uid}, fields)
    cur.execute(f"SELECT * FROM {table} WHERE account_id=%s", (uid,))
    row = cur.fetchone()
    if row:
        for k in schema.model_fields:
            if schema is Nutrition:
                row[k] = bool(row[k])
            elif isinstance(row[k], str) and k != "experience_level":
                row[k] = json.loads(row[k])
    return row


def preferences(cur, uid, req=None):
    if req is not None:
        cur.execute("DELETE FROM nutrition_preferences WHERE account_id=%s", (uid,))
        rows = [(uid, code, kind) for kind in ("liked", "excluded")
                for code in getattr(req, kind + "_items")]
        if rows:
            cur.executemany("INSERT INTO nutrition_preferences (account_id,item_code,preference_type) "
                            "VALUES (%s,%s,%s)", rows)
    cur.execute("SELECT preference_type,item_code FROM nutrition_preferences "
                "WHERE account_id=%s ORDER BY item_code", (uid,))
    result = {"liked_items": [], "excluded_items": []}
    for row in cur.fetchall():
        result[row["preference_type"] + "_items"].append(row["item_code"])
    return result


def consent(cur, uid, value):
    cur.execute("UPDATE user_profiles SET consent_updated_at=UTC_TIMESTAMP(6), "
                "training_consent=%s, row_version=row_version+1 "
                "WHERE account_id=%s AND training_consent<>%s", (value, uid, value))
    cur.execute("SELECT training_consent,consent_updated_at,row_version FROM user_profiles "
                "WHERE account_id=%s", (uid,))
    row = cur.fetchone()
    if row:
        row["training_consent"] = bool(row["training_consent"])
    return row


def feedback_target(cur, uid, item_id, schema):
    kind, source, plan = ITEMS[schema]
    cur.execute(f"SELECT p.plan_id,p.request_id,i.{kind}_key AS item_code FROM {source} "
                f"JOIN plans p ON p.plan_id={plan} WHERE p.account_id=%s "
                f"AND i.planned_{kind}_id=%s FOR UPDATE", (uid, item_id))
    return cur.fetchone()


def save_feedback(cur, uid, item_id, req):
    kind = ITEMS[type(req)][0]
    table = kind + "_feedback"
    key = "planned_" + kind + "_id"
    query = f"SELECT * FROM {table} WHERE account_id=%s AND {key}=%s"
    cur.execute(query, (uid, item_id))
    previous = cur.fetchone()
    fields = req.model_dump()
    changed = not previous or any(previous[k] != v for k, v in fields.items())
    if changed:
        upsert(cur, table, {"account_id": uid, key: item_id}, fields)
        cur.execute(query, (uid, item_id))
        previous = cur.fetchone()
    if previous["would_repeat"] is not None:
        previous["would_repeat"] = bool(previous["would_repeat"])
    return previous, changed


def owns_plan(cur, uid, request_id, plan_id):
    cur.execute("SELECT plan_id FROM plans WHERE account_id=%s AND request_id=%s AND plan_id=%s",
                (uid, request_id, plan_id))
    return cur.fetchone()


def find_event(cur, uid, key):
    cur.execute("SELECT * FROM recommendation_events WHERE account_id=%s AND client_event_key=%s",
                (uid, key))
    row = cur.fetchone()
    if row:
        row["event_data"] = json.loads(row["event_data"])
    return row


def insert_event(cur, uid, key, request_id, plan_id, event_type, occurred_at, event_data, item_code=None):
    cur.execute("INSERT INTO recommendation_events "
                "(account_id,client_event_key,request_id,plan_id,event_type,occurred_at,event_data,item_code) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                (uid, key, request_id, plan_id, event_type, occurred_at, json.dumps(event_data), item_code))
    return cur.lastrowid


def _parse_json(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def _feedback_row_to_v3_log(row: dict, user_id: str, session_idx: int) -> dict | None:
    snap = _parse_json(row.get("detail_snapshot"))
    body_group = snap.get("body_group")
    body_part = snap.get("body_part")
    equipment = snap.get("equipment")
    exercise_type = snap.get("exercise_type")
    ex_id = row.get("source_exercise_ref")
    if not all((ex_id, body_group, body_part, equipment, exercise_type)):
        return None

    outcome = row.get("outcome")
    rating = row.get("rating")
    fatigue = row.get("fatigue")
    skip_reason = row.get("skip_reason")
    would_repeat = row.get("would_repeat")
    if would_repeat is not None:
        would_repeat = bool(would_repeat)

    completed = 1 if outcome == "completed" else 0
    skipped = 1 if outcome == "skipped" else 0

    if outcome == "skipped":
        # V3 interprets every skip as negative. Only export explicit negative feedback.
        if would_repeat is not False and skip_reason not in NEGATIVE_SKIP_REASONS:
            return None
        satisfaction = 1.0
        post_fatigue = 4.0
    else:
        if rating is not None and rating != 3:
            satisfaction = float(rating)
        elif would_repeat is True:
            satisfaction = 4.0
        elif would_repeat is False:
            satisfaction = 2.0
        elif rating == 3:
            satisfaction = 3.0
        elif outcome == "partial":
            if skip_reason not in NEGATIVE_SKIP_REASONS:
                return None
            satisfaction = 1.0
        else:
            satisfaction = 3.5
        post_fatigue = float(fatigue) if fatigue is not None else 3.0

    return {
        "user_id": user_id,
        "session_idx": session_idx,
        "exercise_id": str(ex_id),
        "body_group": str(body_group),
        "body_part": str(body_part),
        "equipment": str(equipment),
        "exercise_type": str(exercise_type),
        "completed": completed,
        "skipped": skipped,
        "post_fatigue": max(1.0, min(5.0, post_fatigue)),
        "satisfaction": max(1.0, min(5.0, satisfaction)),
    }


def workout_feedback_logs(cur, uid: int, user_alias: str, *, planning_profile=None) -> tuple[list[dict], int]:
    """Build V3 history and apply temporary constraints only to the outgoing planning profile."""
    if cur is None:
        return [], 0
    cur.execute(
        """
        SELECT f.feedback_id, f.outcome, f.rating, f.fatigue, f.skip_reason, f.would_repeat, f.updated_at,
               s.session_key, e.source_exercise_ref, e.detail_snapshot
        FROM exercise_feedback f
        JOIN planned_exercises e ON e.planned_exercise_id = f.planned_exercise_id
        JOIN planned_sessions s ON s.planned_session_id = e.planned_session_id
        JOIN plans p ON p.plan_id = s.plan_id AND p.account_id = f.account_id
        WHERE f.account_id = %s
          AND p.domain = 'workout'
          AND e.source_exercise_ref IS NOT NULL
          AND f.outcome IS NOT NULL
        ORDER BY s.scheduled_date ASC, p.plan_id ASC, s.session_order ASC,
                 f.updated_at ASC, f.feedback_id ASC
        """,
        (uid,),
    )
    rows = cur.fetchall()
    if planning_profile is not None and rows:
        _apply_session_constraints(planning_profile, rows)
    session_order: dict[str, int] = {}
    logs: list[dict] = []
    for row in rows:
        skey = row["session_key"]
        if skey not in session_order:
            session_order[skey] = len(session_order)
        item = _feedback_row_to_v3_log(row, user_alias, session_order[skey])
        if item is not None and has_preference_signal(item):
            logs.append(item)
    return logs, len(session_order)


def _apply_session_constraints(profile: dict, rows: list[dict]) -> None:
    """Use the latest session with feedback for at most one week. Never edit saved settings."""
    latest_session = rows[-1]["session_key"]
    cutoff = utcnow() - timedelta(days=7)
    missing, used = set(), set()
    short = False
    for row in rows:
        if row["session_key"] != latest_session:
            continue
        updated = row["updated_at"]
        if isinstance(updated, str):
            updated = datetime.fromisoformat(updated)
        if not updated or updated <= cutoff:
            continue
        equipment = _parse_json(row["detail_snapshot"]).get("equipment")
        if row["outcome"] == "completed":
            used.add(equipment)
        elif row["skip_reason"] == TIME_CONSTRAINT:
            short = True
        elif row["skip_reason"] == EQUIPMENT_CONSTRAINT and equipment and equipment != "Body Only":
            missing.add(equipment)
    if short:
        profile["minutes_per_session"] = max(20, profile["minutes_per_session"] - 5)
    unavailable = missing - used
    if unavailable:
        for key in ("available_equipment", "preferred_equipment"):
            profile[key] = [item for item in profile[key] if item not in unavailable]


def consented_retrain_feedback(cur) -> list[dict]:
    """Extract anonymized, consented workout feedback rows for closed-loop retraining.

    Never reads email, display_name, or free-text comments.
    """
    cur.execute(
        """
        SELECT f.feedback_id, f.account_id, f.outcome, f.rating, f.fatigue, f.skip_reason,
               f.would_repeat, p.plan_id, s.session_key,
               e.source_exercise_ref, e.detail_snapshot, r.input_snapshot
        FROM exercise_feedback f
        JOIN user_profiles u ON u.account_id = f.account_id
        JOIN planned_exercises e ON e.planned_exercise_id = f.planned_exercise_id
        JOIN planned_sessions s ON s.planned_session_id = e.planned_session_id
        JOIN plans p ON p.plan_id = s.plan_id AND p.account_id = f.account_id
        JOIN recommendation_requests r ON r.request_id = p.request_id AND r.account_id = f.account_id
        WHERE u.training_consent = 1
          AND u.consent_updated_at IS NOT NULL
          AND f.updated_at >= u.consent_updated_at
          AND p.domain = 'workout'
          AND p.applied_at IS NOT NULL
          AND f.updated_at >= p.applied_at
          AND e.source_exercise_ref IS NOT NULL
          AND f.outcome IS NOT NULL
        ORDER BY f.account_id ASC, s.scheduled_date ASC, p.plan_id ASC,
                 s.session_order ASC, f.updated_at ASC, f.feedback_id ASC
        """
    )
    rows = cur.fetchall()
    user_sessions: dict[str, dict[str, int]] = {}
    items: list[dict] = []
    for row in rows:
        req_snap = _parse_json(row.get("input_snapshot"))
        ai_req = req_snap.get("ai") if isinstance(req_snap.get("ai"), dict) else {}
        ai_profile = ai_req.get("profile") if isinstance(ai_req.get("profile"), dict) else None
        ai_ctx = ai_req.get("context") if isinstance(ai_req.get("context"), dict) else {}
        if not ai_profile or not ai_profile.get("user_id"):
            continue
        # Only include rows whose snapshot matches V3 profile shape (age, gender, goal, etc.).
        if "age" not in ai_profile or "gender" not in ai_profile or "activity_level" not in ai_profile:
            continue
        user_id = str(ai_profile["user_id"])
        sessions_map = user_sessions.setdefault(user_id, {})
        skey = row["session_key"]
        if skey not in sessions_map:
            sessions_map[skey] = len(sessions_map)
        base = _feedback_row_to_v3_log(row, user_id, sessions_map[skey])
        if base is None:
            continue
        base["plan_id"] = int(row["plan_id"])
        base["context_fatigue"] = int(ai_ctx.get("fatigue", 3))
        base["profile"] = ai_profile
        items.append(base)
    return items


def feedback_consent_summary(cur) -> dict:
    """Summarize total and consent-eligible workout feedback rows for the Admin AI dashboard."""
    cur.execute(
        """
        SELECT COUNT(*) AS total_rows
        FROM exercise_feedback f
        JOIN planned_exercises e ON e.planned_exercise_id = f.planned_exercise_id
        JOIN planned_sessions s ON s.planned_session_id = e.planned_session_id
        JOIN plans p ON p.plan_id = s.plan_id AND p.account_id = f.account_id
        WHERE p.domain = 'workout' AND f.outcome IS NOT NULL
        """
    )
    total_rows = int((cur.fetchone() or {}).get("total_rows", 0))
    eligible = consented_retrain_feedback(cur)
    users = {item["user_id"] for item in eligible}
    sessions = {(item["user_id"], item["session_idx"]) for item in eligible}
    return {
        "total_workout_feedback_rows": total_rows,
        "consented_eligible_rows": len(eligible),
        "consented_users": len(users),
        "consented_sessions": len(sessions),
    }
