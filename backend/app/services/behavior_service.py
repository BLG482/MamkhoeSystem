"""Read-only behavior report. All dates in the journal are Vietnamese calendar dates."""
from datetime import datetime, time, timedelta, timezone
from collections import defaultdict

from app.core.calendar import VIETNAM, daily_weights, local_today
from app.core.database import db_transaction
from app.intelligence.behavior import (
    MIN_DAYS, MIN_OBSERVATIONS, WEEKS, associations, cluster_profile, summarize_days, unusual_point,
)


def _cohort(cur, uid, since, until):
    cur.execute("""SELECT training_consent, consent_updated_at FROM user_profiles
                   WHERE account_id=%s""", (uid,))
    profile = cur.fetchone()
    if not profile or not profile["training_consent"] or not profile["consent_updated_at"]:
        return None
    cur.execute("""
        SELECT f.account_id, COUNT(*) AS samples, COUNT(DISTINCT s.planned_session_id) AS sessions,
               SUM(CASE WHEN f.outcome='completed' THEN 1 ELSE 0 END) AS completed,
               SUM(CASE WHEN f.outcome='partial' THEN 1 ELSE 0 END) AS partial,
               SUM(CASE WHEN f.outcome='skipped' THEN 1 ELSE 0 END) AS skipped
        FROM exercise_feedback f
        JOIN user_profiles u ON u.account_id=f.account_id
        JOIN planned_exercises e ON e.planned_exercise_id=f.planned_exercise_id
        JOIN planned_sessions s ON s.planned_session_id=e.planned_session_id
        JOIN plans p ON p.plan_id=s.plan_id AND p.account_id=f.account_id
        WHERE u.training_consent=1 AND f.updated_at >= u.consent_updated_at
          AND p.domain='workout' AND f.updated_at >= p.applied_at
          AND f.updated_at >= %s AND f.updated_at < %s
          AND f.outcome IN ('completed','partial','skipped')
        GROUP BY f.account_id ORDER BY f.account_id
    """, (since, until))
    return list(cur.fetchall())


def _loads(cur, uid, start, today):
    cur.execute("""
        SELECT l.workout_date, e.source_exercise_ref, e.exercise_name, MAX(s.weight_kg) AS peak
        FROM workout_logs l JOIN workout_exercises e ON e.workout_log_id=l.workout_log_id
        JOIN workout_sets s ON s.workout_exercise_id=e.workout_exercise_id
        WHERE l.account_id=%s AND l.deleted_at IS NULL AND l.workout_date BETWEEN %s AND %s
          AND l.result IN ('completed','partial') AND e.result IN ('completed','partial')
          AND s.outcome='completed' AND s.weight_kg>0 AND s.set_type='working'
        GROUP BY l.workout_date, e.source_exercise_ref, e.exercise_name
        ORDER BY l.workout_date, e.exercise_name
    """, (uid, start, today))
    series = defaultdict(dict)
    names = {}
    for r in cur.fetchall():
        key = ("ref", r["source_exercise_ref"]) if r["source_exercise_ref"] else ("name", r["exercise_name"])
        names[key] = r["exercise_name"]
        day = r["workout_date"]
        series[key][day] = max(series[key].get(day, 0), float(r["peak"]))
    # Bound the number of forests fitted per request.
    keys = sorted(series, key=lambda k: (len(series[k]), max(series[k])), reverse=True)[:3]
    return [(sorted(series[k].items()), "Tạ cao nhất · " + names[k], "kg") for k in keys]


def behavior_report(uid):
    today = local_today()
    start = today - timedelta(days=7 * WEEKS - 1)
    since = datetime.combine(start, time.min, VIETNAM).astimezone(timezone.utc).replace(tzinfo=None)
    until = since + timedelta(days=7 * WEEKS)
    with db_transaction() as cur:
        cur.execute("""
            SELECT eaten_date AS log_day, 'food' AS kind, result, NULL AS duration
            FROM food_logs WHERE account_id=%s AND deleted_at IS NULL AND eaten_date BETWEEN %s AND %s
            UNION ALL
            SELECT workout_date AS log_day, 'workout' AS kind, result, actual_duration_seconds AS duration
            FROM workout_logs WHERE account_id=%s AND deleted_at IS NULL AND workout_date BETWEEN %s AND %s
        """, (uid, start, today, uid, start, today))
        entries = list(cur.fetchall())
        cur.execute("""
            SELECT measurement_id, measured_at, weight_kg FROM body_measurements
            WHERE account_id=%s AND deleted_at IS NULL AND weight_kg IS NOT NULL
              AND measured_at >= %s AND measured_at < %s
        """, (uid, since, until))
        weights = [(d.date(), w) for d, w in daily_weights(cur.fetchall())]
        loads = _loads(cur, uid, start, today)
        cohort = _cohort(cur, uid, since, until)

    weeks, days = summarize_days(entries, today)
    minutes = {}
    for row in entries:
        if row["result"] in ("completed", "partial") and (row["duration"] or 0) > 0:
            day = row["log_day"]
            minutes[day] = minutes.get(day, 0) + row["duration"] / 60
    series = [(weights, "Cân nặng", "kg"), (sorted(minutes.items()), "Thời gian tập trong ngày", "phút"), *loads]
    checks = []
    for values, label, unit in series:
        anomaly = unusual_point(values, label, unit)
        if anomaly:
            anomaly["value"] = round(anomaly["value"], 2)
        checks.append({"label": label, "days": len(values), "anomaly": anomaly})
    return {
        "today": today, "start": start, "weeks": weeks, "observed": len(days),
        "rules": associations(days), "min_days": MIN_DAYS,
        "checks": checks, "min_observations": MIN_OBSERVATIONS,
        "cluster": cluster_profile(cohort, uid) if cohort is not None else {"status": "not_enabled"},
    }
