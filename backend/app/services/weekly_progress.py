"""Read-only personal reporting, independent of recommendation generation."""
from collections import Counter
from datetime import timedelta
import json

from app.core.calendar import local_today, VIETNAM
from app.core.database import db_transaction
from app.intelligence.clustering import predict_user_persona
from app.intelligence.feedback_nlp import classify_feedback
from app.intelligence.warnings_and_dss import generate_early_warnings
from app.repositories import profile_repo


def _week(cur, uid, start, today):
    # Fetch exactly seven calendar days, not the latest 100 rows. No diary notes.
    args = (uid, start, today)
    cur.execute("""
        SELECT f.food_log_id, f.eaten_date, f.result, f.planned_meal_id, f.planned_meal_key,
               i.food_log_item_id, i.energy_kcal, i.protein_g, i.sodium_mg
        FROM food_logs f LEFT JOIN food_log_items i ON i.food_log_id=f.food_log_id
        WHERE f.account_id=%s AND f.eaten_date BETWEEN %s AND %s AND f.deleted_at IS NULL
        ORDER BY f.food_log_id DESC
    """, args)
    foods = {}
    for row in cur.fetchall():
        item = {k: row.pop(k) for k in ("energy_kcal", "protein_g", "sodium_mg")}
        with_item = row.pop("food_log_item_id") is not None
        log = foods.setdefault(row["food_log_id"], dict(row, items=[]))
        if with_item:
            log["items"].append(item)
    cur.execute("""
        SELECT workout_date, result, planned_session_id, planned_session_key
        FROM workout_logs
        WHERE account_id=%s AND workout_date BETWEEN %s AND %s AND deleted_at IS NULL
        ORDER BY workout_log_id DESC
    """, args)
    workouts = list(cur.fetchall())
    cur.execute("""
        SELECT p.period_start AS day, m.planned_meal_id AS item_id, m.meal_key AS item_key
        FROM plans p JOIN planned_meals m ON m.plan_id=p.plan_id
        WHERE p.account_id=%s AND p.period_start BETWEEN %s AND %s
          AND p.domain='nutrition' AND p.status='applied' AND p.is_current=TRUE
    """, args)
    meals = list(cur.fetchall())
    cur.execute("""
        SELECT s.scheduled_date AS day, s.planned_session_id AS item_id, s.session_key AS item_key,
               l.result, l.workout_date
        FROM plans p JOIN planned_sessions s ON s.plan_id=p.plan_id
        LEFT JOIN workout_logs l ON l.account_id=p.account_id AND l.deleted_at IS NULL
          AND l.workout_date <= %s AND (
              l.planned_session_id=s.planned_session_id OR
              (l.planned_session_id IS NULL AND l.planned_session_key=s.session_key
               AND s.session_key <> '' AND NOT EXISTS (
                 SELECT 1 FROM planned_sessions other_s JOIN plans other_p ON other_p.plan_id=other_s.plan_id
                 WHERE other_p.account_id=p.account_id AND other_s.session_key=s.session_key
                   AND other_s.planned_session_id<>s.planned_session_id
               ))
          )
        WHERE p.account_id=%s AND s.scheduled_date BETWEEN %s AND %s
          AND p.domain='workout' AND p.status='applied' AND p.is_current=TRUE
        ORDER BY l.workout_date DESC, l.workout_log_id DESC
    """, (today, *args))
    # Keep the latest active entry unless an actual completion exists on
    # another date. A session counts once, even if repeated on several days.
    sessions = {}
    for row in cur.fetchall():
        current = sessions.get(row["item_id"])
        if current is None or (row["result"] == "completed" and current["result"] != "completed"):
            sessions[row["item_id"]] = row
    return list(foods.values()), workouts, meals, list(sessions.values())


def _counts(due, results, success):
    counts = Counter(results)
    return {"done": counts[success], "due": due, "skipped": counts["skipped"],
            "unlogged": due - sum(counts.values()), "partial": counts["partial"],
            "in_progress": counts["in_progress"]}


def _workout_completion(sessions):
    # The scheduled date determines which sessions are due. Keep actual activity
    # dates separate for streaks, including when an early log predates this week.
    return _counts(len(sessions), (s["result"] for s in sessions if s["result"]), "completed")


def _meal_completion(planned, logs):
    by_id = {(p["day"], p["item_id"]): p["item_id"] for p in planned}
    by_key = {(p["day"], p["item_key"]): p["item_id"] for p in planned}
    results = {}
    for log in logs:  # Most recent entry wins if the same item was logged twice.
        item_id = log["planned_meal_id"]
        if item_id is not None:
            match = by_id.get((log["eaten_date"], item_id))
        else:
            match = by_key.get((log["eaten_date"], log["planned_meal_key"]))
        if match is not None:
            results.setdefault(match, log["result"])
    return _counts(len(planned), results.values(), "logged")


def _protein_days(meals, foods):
    # Require a resolved daily plan, including explicit skips, and known macros.
    days = []
    for day in sorted({m["day"] for m in meals}):
        status = _meal_completion([m for m in meals if m["day"] == day], foods)
        eaten = [f for f in foods if f["eaten_date"] == day and f["result"] == "logged"]
        if not status["unlogged"] and eaten and all(
            f["items"] and all(i["protein_g"] is not None and i["energy_kcal"] is not None
                               for i in f["items"]) for f in eaten
        ):
            days.append(day)
    return days


def _feedback(cur, uid):
    # Keep free text on the server. Only the latest 20 nonempty ratings/comments
    # from this user's own plans are included, even when the plan has since ended.
    # Older databases mix collations across feedback tables. Cast to the
    # connection character set before UNION without altering stored comments.
    cur.execute("""
        SELECT rating, comment FROM (
            SELECT f.rating, CAST(f.comment AS CHAR) AS comment, f.updated_at, f.feedback_id, 'plan' AS kind
            FROM plan_feedback f JOIN plans p ON p.plan_id=f.plan_id AND p.account_id=f.account_id
            WHERE f.account_id=%s AND f.withdrawn_at IS NULL
            UNION ALL
            SELECT f.rating, CAST(f.comment AS CHAR), f.updated_at, f.feedback_id, 'meal'
            FROM meal_feedback f JOIN planned_meals m ON m.planned_meal_id=f.planned_meal_id
            JOIN plans p ON p.plan_id=m.plan_id AND p.account_id=f.account_id
            WHERE f.account_id=%s
            UNION ALL
            SELECT f.rating, CAST(f.comment AS CHAR), f.updated_at, f.feedback_id, 'exercise'
            FROM exercise_feedback f JOIN planned_exercises e ON e.planned_exercise_id=f.planned_exercise_id
            JOIN planned_sessions s ON s.planned_session_id=e.planned_session_id
            JOIN plans p ON p.plan_id=s.plan_id AND p.account_id=f.account_id
            WHERE f.account_id=%s
        ) AS history WHERE rating IS NOT NULL OR TRIM(comment) <> ''
        ORDER BY updated_at DESC, kind, feedback_id DESC LIMIT 20
    """, (uid, uid, uid))
    return list(cur.fetchall())


def _feedback_summary(rows):
    topics = Counter()
    sentiment = Counter()
    ratings = []
    for row in rows:
        if row["rating"] is not None:
            ratings.append(row["rating"])
        comment = (row["comment"] or "").strip()
        if comment:
            analysis = classify_feedback(comment, row["rating"])
            topics[analysis["topic_label"]] += 1
            sentiment[analysis["sentiment"]] += 1
    return {"count": len(rows), "rated": len(ratings),
            "average": round(sum(ratings) / len(ratings), 1) if ratings else None,
            "topics": topics.most_common(2),
            "sentiment": {k: sentiment[k] for k in ("positive", "neutral", "negative")}}


def _profile_input(profile, measurements, today):
    if not profile:
        return None, "Bạn cần hoàn thiện hồ sơ để phân tích thói quen."
    values = {}
    for field in ("weight_kg", "height_cm"):
        values[field] = next((float(m[field]) for m in measurements if m[field] is not None), None)
    weight, height = values["weight_kg"], values["height_cm"]
    missing = [name for name, value in [("cân nặng", weight), ("chiều cao", height)] if value is None]
    if missing:
        return None, "Hãy bổ sung " + " và ".join(missing) + " để phân tích thói quen."
    birth = profile["date_of_birth"]
    age = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
    if not 25 <= weight <= 250:
        return None, f"Số đo {weight:g} kg nằm ngoài phạm vi phân tích 25–250 kg. Số đo đã lưu vẫn được giữ nguyên."
    if not 120 <= height <= 230:
        # The shared clustering routine floors heights below 120 cm.
        return None, f"Chiều cao {height:g} cm nằm ngoài phạm vi phân nhóm 120–230 cm."
    if not 10 <= age <= 100:
        return None, "Độ tuổi nằm ngoài phạm vi phân tích 10–100 tuổi."
    return dict(values, age=age, activity_level=profile["activity_level"],
                sex_for_equation=profile["sex_for_equation"]), None


def _streak(cur, uid, today):
    # Keep long streaks when the detailed report is limited to seven days.
    args = (uid, today - timedelta(days=365), today)
    cur.execute("""
        SELECT eaten_date AS day FROM food_logs
        WHERE account_id=%s AND eaten_date BETWEEN %s AND %s AND deleted_at IS NULL AND result='logged'
        UNION
        SELECT workout_date AS day FROM workout_logs
        WHERE account_id=%s AND workout_date BETWEEN %s AND %s AND deleted_at IS NULL
          AND result IN ('completed', 'partial')
    """, args + args)
    active = {row["day"] for row in cur.fetchall()}
    day = today if today in active else today - timedelta(days=1)
    count = 0
    while day in active and count < 365:
        count += 1
        day -= timedelta(days=1)
    return count


def weekly_progress(uid):
    today = local_today()
    start = today - timedelta(days=6)
    with db_transaction() as cur:
        foods, workouts, meals, sessions = _week(cur, uid, start, today)
        streak = _streak(cur, uid, today)
        history = _feedback(cur, uid)
        profile = profile_repo.get_profile(cur, uid)
        measurements = profile_repo.list_measurements(cur, uid)
        goal = profile_repo.get_active_goal(cur, uid, "nutrition")
        cur.execute("""
            SELECT validation_snapshot FROM plans
            WHERE account_id=%s AND period_start=%s AND domain='nutrition'
              AND is_current=TRUE AND status='applied' ORDER BY plan_id DESC LIMIT 1
        """, (uid, today))
        plan = cur.fetchone()

    measurements = [m for m in measurements
                    if (m["measured_at"] + VIETNAM.utcoffset(None)).date() <= today]
    body, notice = _profile_input(profile, measurements, today)
    protein_days = _protein_days(meals, foods)
    nutrition = _meal_completion(meals, foods)
    today_meals = _meal_completion([m for m in meals if m["day"] == today], foods)
    workout = _workout_completion(sessions)
    early = {s["item_key"]: s["workout_date"] for s in sessions
             if s["day"] == today and s["result"] == "completed" and s["workout_date"] < today}
    rates = [r["done"] / r["due"] for r in (nutrition, workout) if r["due"]]
    persona = None
    prompt = None
    if not profile:
        prompt = {"label": "Hoàn thiện hồ sơ", "href": "/ho-so"}
    elif any(not any(m[field] is not None for m in measurements) for field in ("weight_kg", "height_cm")):
        prompt = {"label": "Bổ sung số đo", "href": "/tien-do#can-nang"}
    warnings = []
    if body:
        raw_goal = goal["goal_type"] if goal else None
        goal_type = {"lose_weight": "lose", "gain_muscle": "gain"}.get(raw_goal, raw_goal)
        snapshot = (plan or {}).get("validation_snapshot") or {}
        if isinstance(snapshot, str):
            snapshot = json.loads(snapshot)
        targets = snapshot.get("targets") or {}
        def alerts(entries):
            return generate_early_warnings(
                body, goal_type, measurements, entries, workouts,
                targets.get("protein_min") or targets.get("protein_min_g"),
                float(targets.get("sodium_max_mg") or 2000),
            )

        # Keep other signals (e.g. high sodium) even on partially logged days.
        warnings = [w for w in alerts(foods) if w["id"] != "warn-low-protein"]
        if len(protein_days) >= 3:
            complete = [f for f in foods if f["eaten_date"] in protein_days]
            warnings.extend(w for w in alerts(complete) if w["id"] == "warn-low-protein")
        if not rates or not any(r["due"] > r["unlogged"] for r in (nutrition, workout)):
            notice = "Cần ghi nhận ít nhất một bữa hoặc buổi tập trong kế hoạch để phân nhóm."
        elif goal_type not in ("maintain", "lose", "gain"):
            notice = "Cần có mục tiêu dinh dưỡng để phân nhóm thói quen."
        else:
            group = predict_user_persona(body, goal_type, sum(rates) / len(rates))
            persona = {"label": group["persona_label"], "summary": group["persona_summary"], "bmi": group["bmi"]}
    return {"today": today, "start": start, "nutrition": nutrition, "workout": workout,
            "protein_days": protein_days, "today_meals": today_meals,
            "today_workout": _workout_completion([s for s in sessions if s["day"] == today]), "early_workouts_today": early,
            "feedback": _feedback_summary(history), "notice": notice, "persona": persona,
            "warnings": warnings, "food_logs": foods, "workout_logs": workouts,
            "prompt": prompt, "streak": streak}
