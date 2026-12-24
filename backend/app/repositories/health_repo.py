import json
from datetime import datetime, timezone

from app.schemas.health import Nutrition, Workout, MealFeedback, ExerciseFeedback

# SQL identifiers come only from these internal mappings and closed Pydantic schemas.
PROFILES = {Nutrition: "nutrition_profiles", Workout: "workout_profiles"}
ITEMS = {
    MealFeedback: ("meal", "planned_meals i", "i.plan_id"),
    ExerciseFeedback: ("exercise", "planned_exercises i JOIN planned_sessions s "
                       "ON s.planned_session_id=i.planned_session_id", "s.plan_id"),
}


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
