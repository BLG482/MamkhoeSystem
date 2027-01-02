"""Descriptive statistics scoped to the signed-in user's journal."""
from collections import defaultdict
from datetime import timedelta
from statistics import mean, median

from app.core.calendar import VIETNAM, local_today
from app.core.database import db_transaction


def _series(rows):
    # A workout can have several sets or repeat the same exercise on the same date.
    series = defaultdict(lambda: defaultdict(float))
    names = {}
    for row in rows:
        ref = (row["source_exercise_ref"] or "").strip()
        name = " ".join(row["exercise_name"].split())
        reps = row["reps"] or 0
        kg = float(row["weight_kg"] or 0)
        if row["prescription_type"] == "duration":
            unit, value = "giây", row["duration_seconds"] or 0
        elif kg > 0:
            unit, value = "kg × lần", kg * reps
        else:
            unit, value = "lần", reps
        if value <= 0:
            continue
        key = (ref or None, None if ref else name.casefold(), unit)
        names[key] = name
        series[key][row["day"]] += value

    result = []
    for key, days in series.items():
        points = [{"day": d, "value": round(v, 2)} for d, v in sorted(days.items())]
        change = previous = recent = None
        if len(points) >= 6:
            values = [p["value"] for p in points[-6:]]
            previous, recent = mean(values[:3]), mean(values[3:])
            change = round(100 * (recent / previous - 1), 1)
        result.append(dict(name=names[key], unit=key[-1], points=points,
                           peak=max(points, key=lambda p: p["value"]),
                           previous=previous, recent=recent, change=change))
    return sorted(result, key=lambda r: (-len(r["points"]), r["name"], r["unit"]))


def _habit(rows, today):
    # Ignore backfills when estimating the likely time of a first entry.
    first = {}
    for r in rows:
        stamp = r["created_at"] + VIETNAM.utcoffset(None)
        day = r["day"]
        if stamp.date() == day and today - timedelta(days=28) <= day < today:
            minute = stamp.hour * 60 + stamp.minute
            first[day] = min(first.get(day, minute), minute)
    typical = None
    if len(first) >= 5:
        middle = int(median(first.values()))
        if sum(abs(m - middle) <= 90 for m in first.values()) >= 0.7 * len(first):
            typical = middle
    return dict(days=len(first), minute=typical, recorded_today=any(r["day"] == today for r in rows))


def diary_insights(uid):
    today = local_today()
    args = (uid, today - timedelta(days=89), today)
    with db_transaction() as cur:
        cur.execute("""
            SELECT eaten_date AS day, created_at FROM food_logs
            WHERE account_id=%s AND eaten_date BETWEEN %s AND %s
              AND deleted_at IS NULL AND result='logged'
        """, args)
        food = list(cur.fetchall())
        cur.execute("""
            SELECT workout_date AS day, created_at, recording_mode, actual_duration_seconds
            FROM workout_logs WHERE account_id=%s AND workout_date BETWEEN %s AND %s
              AND deleted_at IS NULL AND result IN ('completed', 'partial')
        """, args)
        workouts = list(cur.fetchall())
        cur.execute("""
            SELECT w.workout_date AS day, e.source_exercise_ref, e.exercise_name, e.prescription_type,
                   s.reps, s.duration_seconds, s.weight_kg
            FROM workout_logs w JOIN workout_exercises e ON e.workout_log_id=w.workout_log_id
            JOIN workout_sets s ON s.workout_exercise_id=e.workout_exercise_id
            WHERE w.account_id=%s AND w.workout_date BETWEEN %s AND %s AND w.deleted_at IS NULL
              AND w.recording_mode='detailed' AND w.result IN ('completed', 'partial')
              AND e.result IN ('completed', 'partial') AND s.outcome='completed' AND s.set_type='working'
            ORDER BY w.workout_date, w.workout_log_id, e.exercise_order, s.set_order
        """, args)
        exercises = _series(cur.fetchall())

    days = {r["day"] for r in food + workouts}
    week = [r for r in workouts if r["day"] >= today - timedelta(days=6)]
    durations = [r["actual_duration_seconds"] for r in week if (r["actual_duration_seconds"] or 0) > 0]
    return dict(today=today, days=len(days), last7=sum((today - d).days < 7 for d in days),
                prev7=sum(7 <= (today - d).days < 14 for d in days),
                food=_habit(food, today), workout=_habit(workouts, today),
                quick=sum(r["recording_mode"] == "quick" for r in week),
                detailed=sum(r["recording_mode"] == "detailed" for r in week),
                timed=len(durations), seconds=sum(durations), exercises=exercises)
