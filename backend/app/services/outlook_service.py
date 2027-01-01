"""Read-only, per-account outlook. Fit models after releasing the DB connection."""
from datetime import datetime, time, timedelta, timezone

from app.core.calendar import VIETNAM, daily_weights
from app.core.database import db_transaction
from app.intelligence.continuity import HISTORY_DAYS, continuity, priorities, weight_outlook
from app.services.weekly_progress import _meal_completion, _week, _workout_completion


def _utc_start(day):
    local = datetime.combine(day, time.min, VIETNAM)
    return local.astimezone(timezone.utc).replace(tzinfo=None).isoformat(" ")


def outlook_report(uid):
    now = datetime.now(timezone.utc)
    today = now.astimezone(VIETNAM).date()
    until = now.replace(tzinfo=None).isoformat(" ")
    window = (uid, _utc_start(today - timedelta(days=HISTORY_DAYS)), until)
    with db_transaction() as cur:
        cur.execute("""
            SELECT created_at FROM food_logs
            WHERE account_id=%s AND deleted_at IS NULL AND created_at BETWEEN %s AND %s
            UNION ALL
            SELECT created_at FROM workout_logs
            WHERE account_id=%s AND deleted_at IS NULL AND created_at BETWEEN %s AND %s
        """, window * 2)
        days = {datetime.fromisoformat(str(row["created_at"])).replace(tzinfo=timezone.utc)
                .astimezone(VIETNAM).date() for row in cur.fetchall()}
        cur.execute("""
            SELECT measurement_id, measured_at, weight_kg FROM body_measurements
            WHERE account_id=%s AND deleted_at IS NULL AND weight_kg IS NOT NULL
              AND measured_at BETWEEN %s AND %s
        """, (uid, _utc_start(today - timedelta(days=55)), until))
        points = daily_weights(cur.fetchall())
        foods, _, meals, sessions = _week(cur, uid, today - timedelta(days=6), today)

    rhythm = continuity(days, today)
    weight = weight_outlook([(day.date(), value) for day, value in points], today)
    actions = priorities(rhythm, weight, _meal_completion(meals, foods), _workout_completion(sessions))
    return {"today": today, "rhythm": rhythm, "weight": weight, "priorities": actions}
