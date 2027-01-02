import json
from fastapi.encoders import jsonable_encoder
from typing import Optional
from pymysql.cursors import DictCursor


def find_request_by_client_key(
    cur: DictCursor, account_id: int, client_request_key: str
) -> Optional[dict]:
    cur.execute(
        """
        SELECT * FROM recommendation_requests
        WHERE account_id = %s AND client_request_key = %s
        """,
        (account_id, client_request_key),
    )
    return cur.fetchone()


def insert_recommendation_request(cur: DictCursor, data: dict) -> None:
    cur.execute(
        """
        INSERT INTO recommendation_requests (
          request_id, account_id, client_request_key, domain, request_type,
          goal_id, base_plan_id, period_start, period_end,
          input_snapshot, goal_snapshot, target_snapshot,
          processor_version, model_version, data_version,
          execution_status, result_code, error_message, response_snapshot, finished_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW())
        """,
        (
            data["request_id"],
            data["account_id"],
            data["client_request_key"],
            data["domain"],
            data.get("request_type", "initial"),
            data.get("goal_id"),
            data.get("base_plan_id"),
            data.get("period_start"),
            data.get("period_end"),
            json.dumps(data["input_snapshot"], ensure_ascii=False, default=str),
            json.dumps(data.get("goal_snapshot"), ensure_ascii=False, default=str)
            if data.get("goal_snapshot") is not None
            else None,
            json.dumps(data.get("target_snapshot"), ensure_ascii=False, default=str)
            if data.get("target_snapshot") is not None
            else None,
            data["processor_version"],
            data["model_version"],
            data["data_version"],
            data["execution_status"],
            data["result_code"],
            data.get("error_message"),
            json.dumps(data.get("response_snapshot"), ensure_ascii=False, default=str)
            if data.get("response_snapshot") is not None
            else None,
        ),
    )


def save_response(cur: DictCursor, request_id: str, response: dict) -> None:
    cur.execute("UPDATE recommendation_requests SET response_snapshot=%s WHERE request_id=%s",
                (json.dumps(jsonable_encoder(response), ensure_ascii=False), request_id))


def get_next_revision(cur: DictCursor, account_id: int, domain: str) -> int:
    cur.execute(
        "SELECT COALESCE(MAX(revision), 0) AS max_rev FROM plans WHERE account_id = %s AND domain = %s",
        (account_id, domain),
    )
    row = cur.fetchone()
    return int(row["max_rev"]) + 1


def insert_plan(cur: DictCursor, data: dict) -> int:
    cur.execute(
        """
        INSERT INTO plans (
          account_id, request_id, goal_id, plan_key, revision, previous_plan_id,
          domain, period_start, period_end, source_program_ref, program_week_index,
          status, is_current, validation_snapshot
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'preview', FALSE, %s)
        """,
        (
            data["account_id"],
            data["request_id"],
            data.get("goal_id"),
            data["plan_key"],
            data["revision"],
            data.get("previous_plan_id"),
            data["domain"],
            data.get("period_start"),
            data.get("period_end"),
            data.get("source_program_ref"),
            data.get("program_week_index"),
            json.dumps(data.get("validation_snapshot"), ensure_ascii=False, default=str)
            if data.get("validation_snapshot") is not None
            else None,
        ),
    )
    return cur.lastrowid


def insert_planned_meal(cur: DictCursor, plan_id: int, meal: dict) -> int:
    cur.execute(
        """
        INSERT INTO planned_meals (
          plan_id, meal_key, meal_role, meal_name, source_meal_ref, nutrition_snapshot
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            plan_id,
            meal["meal_key"],
            meal["meal_role"],
            meal["meal_name"],
            meal.get("source_meal_ref"),
            json.dumps(meal.get("nutrition_snapshot"), ensure_ascii=False, default=str)
            if meal.get("nutrition_snapshot") is not None
            else None,
        ),
    )
    return cur.lastrowid


def insert_planned_meal_item(cur: DictCursor, planned_meal_id: int, item: dict) -> None:
    cur.execute(
        """
        INSERT INTO planned_meal_items (
          planned_meal_id, item_order, source_food_ref, food_name, quantity_g,
          energy_kcal, protein_g, carbohydrate_g, fat_g, sodium_mg,
          fiber_total_g, fiber_verified_min_g, fruit_veg_verified_min_g, source_snapshot
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            planned_meal_id,
            item["item_order"],
            item.get("source_food_ref"),
            item["food_name"],
            item["quantity_g"],
            item.get("energy_kcal"),
            item.get("protein_g"),
            item.get("carbohydrate_g"),
            item.get("fat_g"),
            item.get("sodium_mg"),
            item.get("fiber_total_g"),
            item.get("fiber_verified_min_g"),
            item.get("fruit_veg_verified_min_g"),
            json.dumps(item, ensure_ascii=False, default=str),
        ),
    )


def insert_planned_session(cur: DictCursor, plan_id: int, session: dict) -> int:
    cur.execute(
        """
        INSERT INTO planned_sessions (
          plan_id, session_key, session_name, scheduled_date, session_order, estimated_duration_minutes
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            plan_id,
            session["session_key"],
            session["session_name"],
            session.get("scheduled_date"),
            session["session_order"],
            session.get("estimated_duration_minutes"),
        ),
    )
    return cur.lastrowid


def insert_planned_exercise(cur: DictCursor, planned_session_id: int, ex: dict) -> None:
    cur.execute(
        """
        INSERT INTO planned_exercises (
          planned_session_id, exercise_key, exercise_order, source_exercise_ref,
          exercise_name, prescription_type, sets, reps_min, reps_max,
          duration_seconds, rest_seconds, weight_kg, detail_snapshot
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            planned_session_id,
            ex["exercise_key"],
            ex["exercise_order"],
            ex.get("source_exercise_ref"),
            ex["exercise_name"],
            ex["prescription_type"],
            ex["sets"],
            ex.get("reps_min"),
            ex.get("reps_max"),
            ex.get("duration_seconds"),
            ex.get("rest_seconds"),
            ex.get("weight_kg"),
            json.dumps(ex["detail_snapshot"], ensure_ascii=False) if ex.get("detail_snapshot") else None,
        ),
    )


def get_plan_by_id(cur: DictCursor, account_id: int, plan_id: int) -> Optional[dict]:
    cur.execute(
        "SELECT * FROM plans WHERE plan_id = %s AND account_id = %s",
        (plan_id, account_id),
    )
    return cur.fetchone()


def get_planned_exercise_context(
    cur: DictCursor, account_id: int, plan_id: int, planned_exercise_id: int
) -> Optional[dict]:
    cur.execute(
        """
        SELECT e.*, s.planned_session_id, s.session_key, s.session_order, s.session_name,
               s.scheduled_date, s.estimated_duration_minutes,
               p.plan_id, p.request_id, p.domain, p.status AS plan_status,
               p.period_start, p.program_week_index, p.row_version, p.validation_snapshot,
               r.input_snapshot AS request_input_snapshot
        FROM planned_exercises e
        JOIN planned_sessions s ON s.planned_session_id = e.planned_session_id
        JOIN plans p ON p.plan_id = s.plan_id
        LEFT JOIN recommendation_requests r ON r.request_id = p.request_id AND r.account_id = p.account_id
        WHERE p.account_id = %s AND p.plan_id = %s AND e.planned_exercise_id = %s
        """,
        (account_id, plan_id, planned_exercise_id),
    )
    target = cur.fetchone()
    if not target:
        return None
    for json_col in ("detail_snapshot", "validation_snapshot", "request_input_snapshot"):
        if isinstance(target.get(json_col), str):
            try:
                target[json_col] = json.loads(target[json_col])
            except ValueError:
                target[json_col] = {}

    cur.execute(
        """
        SELECT planned_exercise_id, exercise_key, exercise_order, source_exercise_ref,
               exercise_name, prescription_type, sets, reps_min, reps_max,
               duration_seconds, rest_seconds, detail_snapshot
        FROM planned_exercises
        WHERE planned_session_id = %s
        ORDER BY exercise_order ASC
        """,
        (target["planned_session_id"],),
    )
    session_exercises = list(cur.fetchall())
    for row in session_exercises:
        if isinstance(row.get("detail_snapshot"), str):
            try:
                row["detail_snapshot"] = json.loads(row["detail_snapshot"])
            except ValueError:
                row["detail_snapshot"] = {}

    cur.execute(
        """
        SELECT e.source_exercise_ref
        FROM planned_exercises e
        JOIN planned_sessions s ON s.planned_session_id = e.planned_session_id
        WHERE s.plan_id = %s AND e.source_exercise_ref IS NOT NULL
        """,
        (plan_id,),
    )
    week_refs = [r["source_exercise_ref"] for r in cur.fetchall() if r.get("source_exercise_ref")]
    return {
        "target": target,
        "session_exercises": session_exercises,
        "week_exercise_refs": week_refs,
    }


def replace_planned_exercise(
    cur: DictCursor,
    plan_id: int,
    planned_session_id: int,
    planned_exercise_id: int,
    new_ex: dict,
    estimated_duration_minutes: int,
) -> None:
    cur.execute(
        "DELETE FROM exercise_feedback WHERE planned_exercise_id = %s",
        (planned_exercise_id,),
    )
    cur.execute(
        """
        UPDATE planned_exercises
        SET exercise_key = %s,
            source_exercise_ref = %s,
            exercise_name = %s,
            prescription_type = %s,
            sets = %s,
            reps_min = %s,
            reps_max = %s,
            duration_seconds = %s,
            rest_seconds = %s,
            weight_kg = NULL,
            detail_snapshot = %s
        WHERE planned_exercise_id = %s
        """,
        (
            new_ex["exercise_key"],
            new_ex.get("source_exercise_ref"),
            new_ex["exercise_name"],
            new_ex["prescription_type"],
            new_ex["sets"],
            new_ex.get("reps_min"),
            new_ex.get("reps_max"),
            new_ex.get("duration_seconds"),
            new_ex.get("rest_seconds"),
            json.dumps(new_ex["detail_snapshot"], ensure_ascii=False)
            if new_ex.get("detail_snapshot") is not None
            else None,
            planned_exercise_id,
        ),
    )
    cur.execute(
        "UPDATE planned_sessions SET estimated_duration_minutes = %s WHERE planned_session_id = %s",
        (estimated_duration_minutes, planned_session_id),
    )
    cur.execute(
        "UPDATE plans SET row_version = row_version + 1 WHERE plan_id = %s",
        (plan_id,),
    )


def current_workout(cur: DictCursor, account_id: int) -> Optional[dict]:
    cur.execute(
        """SELECT * FROM plans WHERE account_id=%s AND domain='workout'
           AND status='applied' AND is_current=TRUE ORDER BY plan_id DESC LIMIT 1""",
        (account_id,),
    )
    return cur.fetchone()


def bind_workout_goal(cur: DictCursor, plan: dict, goal_id: int) -> None:
    cur.execute("UPDATE plans SET goal_id=%s WHERE plan_id=%s AND account_id=%s",
                (goal_id, plan["plan_id"], plan["account_id"]))
    cur.execute("UPDATE recommendation_requests SET goal_id=%s WHERE request_id=%s AND account_id=%s",
                (goal_id, plan["request_id"], plan["account_id"]))


def stop_workout_for_goal(cur: DictCursor, account_id: int, goal_id: int) -> None:
    cur.execute(
        """UPDATE plans SET status='stopped', is_current=FALSE, stopped_at=NOW(), row_version=row_version+1
           WHERE account_id=%s AND goal_id=%s AND domain='workout' AND status='applied'""",
        (account_id, goal_id),
    )


def workout_progress(cur: DictCursor, plan: dict) -> dict:
    # Count each scheduled session once, even for a make-up workout on another date.
    cur.execute(
        """SELECT (SELECT status FROM user_goals WHERE account_id=%s AND goal_id=%s) AS goal_status,
                  COUNT(DISTINCT s.planned_session_id) AS total,
                  COUNT(DISTINCT CASE WHEN l.result='completed' THEN s.planned_session_id END) AS completed,
                  COUNT(DISTINCT CASE WHEN p.plan_id=%s AND l.result='completed'
                                      THEN s.planned_session_id END) AS week_completed
           FROM plans p JOIN planned_sessions s ON s.plan_id=p.plan_id
           LEFT JOIN workout_logs l ON l.account_id=p.account_id AND l.deleted_at IS NULL
             AND (l.planned_session_key=s.session_key OR
                  (l.planned_session_key IS NULL AND l.planned_session_id=s.planned_session_id))
           WHERE p.account_id=%s AND p.domain='workout' AND p.applied_at IS NOT NULL
             AND p.source_program_ref=%s AND p.program_week_index<=%s""",
        (plan["account_id"], plan["goal_id"], plan["plan_id"], plan["account_id"],
         plan["source_program_ref"], plan["program_week_index"]),
    )
    return cur.fetchone()


def lock_workout_schedule(cur: DictCursor, account_id: int, plan_id: int) -> Optional[dict]:
    cur.execute(
        """SELECT period_start, period_end, status, row_version, validation_snapshot
           FROM plans WHERE account_id=%s AND plan_id=%s AND domain='workout' FOR UPDATE""",
        (account_id, plan_id),
    )
    plan = cur.fetchone()
    if not plan:
        return None
    if isinstance(plan["validation_snapshot"], str):
        plan["validation_snapshot"] = json.loads(plan["validation_snapshot"])
    cur.execute(
        """SELECT planned_session_id, session_key, scheduled_date, session_order
           FROM planned_sessions WHERE plan_id=%s ORDER BY session_order FOR UPDATE""",
        (plan_id,),
    )
    plan["sessions"] = list(cur.fetchall())
    return plan


def save_session_schedule(cur: DictCursor, plan_id: int, sessions: list[dict], snapshot: dict) -> None:
    # Keep session and exercise identities intact, including all feedback references.
    cur.executemany(
        """UPDATE planned_sessions SET scheduled_date=%s, session_order=%s
           WHERE planned_session_id=%s AND plan_id=%s""",
        [(s["scheduled_date"], order, s["planned_session_id"], plan_id)
         for order, s in enumerate(sessions, 1)],
    )
    cur.execute(
        "UPDATE plans SET validation_snapshot=%s, row_version=row_version+1 WHERE plan_id=%s",
        (json.dumps(snapshot, ensure_ascii=False), plan_id),
    )


def get_plan_detail(cur: DictCursor, account_id: int, plan_id: int) -> Optional[dict]:
    plan = get_plan_by_id(cur, account_id, plan_id)
    if not plan:
        return None
    if isinstance(plan.get("validation_snapshot"), str):
        plan["validation_snapshot"] = json.loads(plan["validation_snapshot"])
    if plan["domain"] == "nutrition":
        cur.execute(
            "SELECT * FROM planned_meals WHERE plan_id = %s ORDER BY planned_meal_id ASC",
            (plan_id,),
        )
        meals = list(cur.fetchall())
        for meal in meals:
            cur.execute(
                "SELECT * FROM planned_meal_items WHERE planned_meal_id = %s ORDER BY item_order ASC",
                (meal["planned_meal_id"],),
            )
            meal["items"] = list(cur.fetchall())
        plan["meals"] = meals
    else:
        cur.execute(
            "SELECT rating, comment FROM plan_feedback WHERE account_id=%s AND plan_id=%s AND withdrawn_at IS NULL",
            (account_id, plan_id),
        )
        plan["feedback"] = cur.fetchone()
        cur.execute(
            "SELECT * FROM planned_sessions WHERE plan_id = %s ORDER BY session_order ASC",
            (plan_id,),
        )
        sessions = list(cur.fetchall())
        for session in sessions:
            cur.execute(
                """SELECT e.*, f.feedback_id, f.rating, f.outcome, f.difficulty, f.fatigue,
                          f.would_repeat, f.skip_reason, f.comment
                   FROM planned_exercises e LEFT JOIN exercise_feedback f
                     ON f.planned_exercise_id=e.planned_exercise_id AND f.account_id=%s
                   WHERE e.planned_session_id=%s ORDER BY e.exercise_order""",
                (account_id, session["planned_session_id"]),
            )
            session["exercises"] = list(cur.fetchall())
            for exercise in session["exercises"]:
                fields = ("rating", "outcome", "difficulty", "fatigue", "would_repeat", "skip_reason", "comment")
                feedback = {key: exercise.pop(key) for key in fields}
                if feedback["would_repeat"] is not None:
                    feedback["would_repeat"] = bool(feedback["would_repeat"])
                exercise["feedback"] = feedback if exercise.pop("feedback_id") else None
                if isinstance(exercise.get("detail_snapshot"), str):
                    exercise["detail_snapshot"] = json.loads(exercise["detail_snapshot"])
        plan["sessions"] = sessions
        if plan.get("source_program_ref") and plan.get("applied_at"):
            plan["workout_progress"] = workout_progress(cur, plan)
    return plan


def list_plans(cur: DictCursor, account_id: int, domain: Optional[str] = None) -> list[dict]:
    if domain:
        cur.execute(
            "SELECT * FROM plans WHERE account_id = %s AND domain = %s ORDER BY created_at DESC, plan_id DESC",
            (account_id, domain),
        )
    else:
        cur.execute(
            "SELECT * FROM plans WHERE account_id = %s ORDER BY created_at DESC, plan_id DESC",
            (account_id,),
        )
    return list(cur.fetchall())


def recent_nutrition_days(cur: DictCursor, account_id: int, start) -> list[list[int]]:
    """Latest applied revision per date, newest first. A plan is not an eating log."""
    cur.execute("""
        WITH ranked AS (
            SELECT plan_id, period_start, ROW_NUMBER() OVER (
                PARTITION BY period_start ORDER BY applied_at DESC, plan_id DESC
            ) AS rn
            FROM plans
            WHERE account_id = %s AND domain = 'nutrition' AND applied_at IS NOT NULL
              AND period_start >= DATE_SUB(%s, INTERVAL 7 DAY) AND period_start < %s
        )
        SELECT r.plan_id, m.source_meal_ref FROM ranked r
        JOIN planned_meals m ON m.plan_id = r.plan_id
        WHERE r.rn = 1 ORDER BY r.period_start DESC, m.planned_meal_id
    """, (account_id, start, start))
    days = {}
    for row in cur.fetchall():
        ref = str(row["source_meal_ref"])
        if ref.isdecimal():
            days.setdefault(row["plan_id"], []).append(int(ref))
    return list(days.values())


def ensure_meal_feedback_moderation(cur: DictCursor) -> None:
    cur.execute("""
        CREATE TABLE IF NOT EXISTS meal_feedback_moderation (
            feedback_id BIGINT UNSIGNED PRIMARY KEY,
            comment_hidden BOOLEAN NOT NULL DEFAULT FALSE,
            excluded_from_learning BOOLEAN NOT NULL DEFAULT FALSE,
            FOREIGN KEY (feedback_id) REFERENCES meal_feedback(feedback_id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)


def moderate_meal_feedback(cur: DictCursor, feedback_id: int, flag: str, value: bool) -> bool:
    if flag not in ("comment_hidden", "excluded_from_learning"):
        raise ValueError("Unknown meal moderation flag")
    cur.execute("SELECT feedback_id FROM meal_feedback WHERE feedback_id = %s FOR UPDATE", (feedback_id,))
    if cur.fetchone() is None:
        return False
    cur.execute(f"""
        INSERT INTO meal_feedback_moderation (feedback_id, {flag}) VALUES (%s, %s)
        ON DUPLICATE KEY UPDATE {flag} = %s
    """, (feedback_id, value, value))
    return True


def rated_meal_scores(cur: DictCursor, account_id: int, start) -> dict[int, float]:
    """Read explicit taste ratings from meals logged as eaten by this account."""
    cur.execute("""
        SELECT pm.source_meal_ref, mf.rating, mf.reject_reason
        FROM meal_feedback mf
        JOIN planned_meals pm ON pm.planned_meal_id = mf.planned_meal_id
        JOIN plans p ON p.plan_id = pm.plan_id AND p.account_id = mf.account_id
        WHERE mf.account_id = %s AND p.domain = 'nutrition' AND p.applied_at IS NOT NULL
          AND p.period_start <= %s AND mf.rating IS NOT NULL
          AND mf.reject_reason IN ('taste_like', 'taste_dislike')
          AND NOT EXISTS (
              SELECT 1 FROM meal_feedback_moderation moderation
              WHERE moderation.feedback_id = mf.feedback_id AND moderation.excluded_from_learning
          )
          AND EXISTS (
              SELECT 1 FROM food_logs l
              WHERE l.account_id = mf.account_id AND l.eaten_date = p.period_start
                AND l.deleted_at IS NULL AND l.result = 'logged'
                AND (l.planned_meal_id = pm.planned_meal_id
                     OR (l.planned_meal_id IS NULL AND l.planned_meal_key = pm.meal_key))
          )
        ORDER BY mf.updated_at DESC, mf.feedback_id DESC
        LIMIT 100
    """, (account_id, start))
    scores = {}
    for row in cur.fetchall():
        ref = str(row["source_meal_ref"])
        if ref.isdecimal():
            direction = 1 if row["reject_reason"] == "taste_like" else -1
            intensity = max(0, direction * (row["rating"] - 3))
            scores.setdefault(int(ref), direction * (.12 + .04 * intensity))
    return scores


def lock_plan_for_application(cur: DictCursor, account_id: int, plan_id: int) -> Optional[dict]:
    # Serialize competing previews even when no plan exists for this date yet.
    cur.execute("SELECT account_id FROM accounts WHERE account_id = %s FOR UPDATE", (account_id,))
    if not cur.fetchone():
        return None
    cur.execute(
        "SELECT * FROM plans WHERE account_id = %s AND plan_id = %s FOR UPDATE",
        (account_id, plan_id),
    )
    return cur.fetchone()


def replace_current_plans_for_application(cur: DictCursor, plan: dict, period_start=None) -> None:
    # Nutrition plans cover one calendar day. Workout plans still replace the whole schedule.
    params = [plan["account_id"], plan["domain"]]
    day_filter = ""
    if plan["domain"] == "nutrition":
        day_filter = " AND period_start <=> %s AND plan_id <> %s"
        params.extend([period_start if period_start is not None else plan["period_start"], plan["plan_id"]])
    cur.execute(
        """
        UPDATE plans
        SET status = 'replaced', is_current = FALSE, row_version = row_version + 1
        WHERE account_id = %s AND domain = %s AND is_current = TRUE
        """ + day_filter,
        tuple(params),
    )


def mark_plan_applied(cur: DictCursor, plan_id: int) -> None:
    cur.execute(
        """
        UPDATE plans
        SET status = 'applied', is_current = TRUE, applied_at = NOW(), row_version = row_version + 1
        WHERE plan_id = %s
        """,
        (plan_id,),
    )


def mark_plan_stopped(cur: DictCursor, plan_id: int) -> None:
    cur.execute(
        """
        UPDATE plans
        SET status = 'stopped', is_current = FALSE, stopped_at = NOW(), row_version = row_version + 1
        WHERE plan_id = %s
        """,
        (plan_id,),
    )


def upsert_plan_feedback(
    cur: DictCursor, account_id: int, plan_id: int, rating: int, comment: Optional[str]
) -> dict:
    cur.execute(
        """
        INSERT INTO plan_feedback (account_id, plan_id, rating, comment)
        VALUES (%s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
          rating = VALUES(rating),
          comment = VALUES(comment),
          withdrawn_at = NULL,
          updated_at = NOW()
        """,
        (account_id, plan_id, rating, comment),
    )
    cur.execute(
        "SELECT * FROM plan_feedback WHERE account_id = %s AND plan_id = %s",
        (account_id, plan_id),
    )
    return cur.fetchone()


def list_requests_admin(
    cur: DictCursor,
    domain: Optional[str] = None,
    execution_status: Optional[str] = None,
    search: Optional[str] = None,
) -> list[dict]:
    clauses = ["1=1"]
    params: list = []
    if domain:
        clauses.append("r.domain = %s")
        params.append(domain)
    if execution_status:
        clauses.append("r.execution_status = %s")
        params.append(execution_status)
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(a.email LIKE %s OR r.request_id LIKE %s OR r.model_version LIKE %s)")
        params.extend([like, like, like])
    sql = f"""
        SELECT r.request_id, r.account_id, a.email AS account_email,
               r.domain, r.request_type, r.execution_status, r.result_code,
               r.processor_version, r.model_version, r.error_message,
               r.created_at, r.finished_at
        FROM recommendation_requests r
        JOIN accounts a ON a.account_id = r.account_id
        WHERE {' AND '.join(clauses)}
        ORDER BY r.created_at DESC
        LIMIT 100
    """
    cur.execute(sql, tuple(params))
    rows = list(cur.fetchall())
    workout_rows = {row["request_id"]: row for row in rows if row["domain"] == "workout"}
    if workout_rows:
        placeholders = ", ".join(["%s"] * len(workout_rows))
        cur.execute(f"""
            SELECT request_id, input_snapshot FROM recommendation_requests
            WHERE domain = 'workout' AND request_id IN ({placeholders})
        """, tuple(workout_rows))
        for snapshot in cur.fetchall():
            workout_rows[snapshot["request_id"]]["input_snapshot"] = snapshot["input_snapshot"]
    return rows


def nutrition_request_counts(cur: DictCursor, processor_version: str) -> dict:
    cur.execute("""
        SELECT r.execution_status, (a.email LIKE %s) AS test_account, COUNT(*) AS total
        FROM recommendation_requests r
        JOIN accounts a ON a.account_id = r.account_id
        WHERE r.domain = 'nutrition' AND r.processor_version = %s
        GROUP BY r.execution_status, test_account
    """, ("%@example.invalid", processor_version))
    counts = {"accounts": {}, "test_accounts": {}}
    for row in cur.fetchall():
        group = "test_accounts" if row["test_account"] else "accounts"
        counts[group][row["execution_status"]] = int(row["total"])
    return counts


def nutrition_request_snapshot_admin(cur: DictCursor, request_id: str) -> Optional[dict]:
    cur.execute("""
        SELECT input_snapshot FROM recommendation_requests
        WHERE request_id = %s AND domain = 'nutrition'
    """, (request_id,))
    return cur.fetchone()


def list_plans_admin(
    cur: DictCursor,
    domain: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
) -> list[dict]:
    clauses = ["1=1"]
    params: list = []
    if domain in ("nutrition", "workout"):
        clauses.append("p.domain = %s")
        params.append(domain)
    if status in ("preview", "applied", "stopped", "replaced"):
        clauses.append("p.status = %s")
        params.append(status)
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(a.email LIKE %s OR a.display_name LIKE %s OR CAST(p.plan_id AS CHAR) LIKE %s)")
        params.extend([like, like, like])
    sql = f"""
        SELECT p.plan_id, p.account_id, a.email AS account_email, a.display_name AS account_name,
               p.domain, p.status, p.is_current, p.revision, p.period_start, p.period_end,
               p.applied_at, p.stopped_at, p.created_at,
               (SELECT COUNT(*) FROM planned_meals pm WHERE pm.plan_id = p.plan_id) AS meal_count,
               (SELECT COUNT(*) FROM planned_sessions ps WHERE ps.plan_id = p.plan_id) AS session_count
        FROM plans p
        JOIN accounts a ON a.account_id = p.account_id
        WHERE {' AND '.join(clauses)}
        ORDER BY p.created_at DESC, p.plan_id DESC
        LIMIT 100
    """
    cur.execute(sql, tuple(params))
    rows = list(cur.fetchall())
    for row in rows:
        row["is_current"] = bool(row["is_current"])
        row["meal_count"] = int(row["meal_count"])
        row["session_count"] = int(row["session_count"])
    return rows


def get_plan_by_id_admin(cur: DictCursor, plan_id: int) -> Optional[dict]:
    cur.execute("SELECT * FROM plans WHERE plan_id = %s", (plan_id,))
    return cur.fetchone()


def get_plan_detail_admin(cur: DictCursor, plan_id: int) -> Optional[dict]:
    cur.execute(
        """
        SELECT p.account_id, a.email AS account_email, a.display_name AS account_name
        FROM plans p
        JOIN accounts a ON a.account_id = p.account_id
        WHERE p.plan_id = %s
        """,
        (plan_id,),
    )
    owner = cur.fetchone()
    if not owner:
        return None
    detail = get_plan_detail(cur, owner["account_id"], plan_id)
    if detail:
        detail["account_email"] = owner["account_email"]
        detail["account_name"] = owner["account_name"]
    return detail


def nutrition_plan_has_food_logs(cur: DictCursor, plan: dict) -> bool:
    cur.execute("""
        SELECT l.food_log_id
        FROM planned_meals pm
        JOIN food_logs l ON l.account_id = %s
          AND (l.planned_meal_id = pm.planned_meal_id
               OR (l.planned_meal_id IS NULL AND l.planned_meal_key = pm.meal_key))
        WHERE pm.plan_id = %s
        LIMIT 1 FOR UPDATE
    """, (plan["account_id"], plan["plan_id"]))
    return cur.fetchone() is not None


def update_plan_admin(
    cur: DictCursor,
    plan_id: int,
    status: str,
    period_start=None,
    period_end=None,
) -> Optional[dict]:
    plan = get_plan_by_id_admin(cur, plan_id)
    if not plan:
        return None
    if status == "applied":
        plan = lock_plan_for_application(cur, plan["account_id"], plan_id)
        if not plan:
            return None
        replace_current_plans_for_application(cur, plan, period_start)
        sets = [
            "status = 'applied'",
            "is_current = TRUE",
            "applied_at = COALESCE(applied_at, NOW())",
            "stopped_at = NULL",
            "row_version = row_version + 1",
        ]
        params: list = []
    elif status == "stopped":
        sets = [
            "status = 'stopped'",
            "is_current = FALSE",
            "stopped_at = COALESCE(stopped_at, NOW())",
            "row_version = row_version + 1",
        ]
        params = []
    else:
        sets = [
            "status = %s",
            "is_current = FALSE",
            "row_version = row_version + 1",
        ]
        params = [status]
    if period_start is not None:
        sets.append("period_start = %s")
        params.append(period_start)
    if period_end is not None:
        sets.append("period_end = %s")
        params.append(period_end)
    params.append(plan_id)
    cur.execute(f"UPDATE plans SET {', '.join(sets)} WHERE plan_id = %s", tuple(params))
    return get_plan_by_id_admin(cur, plan_id)


def delete_plan_admin(cur: DictCursor, plan_id: int) -> bool:
    cur.execute("UPDATE recommendation_requests SET base_plan_id = NULL WHERE base_plan_id = %s", (plan_id,))
    cur.execute("UPDATE plans SET previous_plan_id = NULL WHERE previous_plan_id = %s", (plan_id,))
    cur.execute("DELETE FROM plans WHERE plan_id = %s", (plan_id,))
    return cur.rowcount > 0


def delete_request_admin(cur: DictCursor, request_id: str) -> tuple[bool, int]:
    cur.execute("SELECT COUNT(*) AS cnt FROM plans WHERE request_id = %s", (request_id,))
    cnt = int((cur.fetchone() or {}).get("cnt") or 0)
    if cnt > 0:
        return False, cnt
    cur.execute("DELETE FROM recommendation_requests WHERE request_id = %s", (request_id,))
    return cur.rowcount > 0, 0


def list_feedbacks_admin(
    cur: DictCursor,
    kind: Optional[str] = None,
    search: Optional[str] = None,
    rating: Optional[int] = None,
) -> list[dict]:
    rows: list[dict] = []
    like = f"%{search.strip()}%" if search and search.strip() else None

    if kind in (None, "", "plan"):
        sql = """
            SELECT 'plan' AS kind, pf.feedback_id, pf.account_id,
                   a.email AS account_email, a.display_name AS account_name,
                   p.plan_id, p.domain,
                   p.period_start,
                   pf.rating, pf.comment, NULL AS outcome, pf.created_at
            FROM plan_feedback pf
            JOIN accounts a ON a.account_id = pf.account_id
            JOIN plans p ON p.plan_id = pf.plan_id
            WHERE pf.withdrawn_at IS NULL
        """
        params: list = []
        if like:
            sql += " AND (a.email LIKE %s OR a.display_name LIKE %s OR COALESCE(pf.comment, '') LIKE %s)"
            params.extend([like, like, like])
        sql += " ORDER BY pf.created_at DESC LIMIT 60"
        cur.execute(sql, tuple(params))
        for r in cur.fetchall():
            ps = str(r.pop("period_start", "") or "")
            dmy = "/".join(reversed(ps[:10].split("-"))) if "-" in ps else ps
            r["item_name"] = ("Thực đơn " if r["domain"] == "nutrition" else "Lịch tập ") + dmy
            rows.append(r)

    if kind in (None, "", "exercise"):
        sql = """
            SELECT 'exercise' AS kind, ef.feedback_id, ef.account_id,
                   a.email AS account_email, a.display_name AS account_name,
                   p.plan_id, 'workout' AS domain,
                   pe.exercise_name AS item_name,
                   ef.rating, ef.comment, ef.outcome, ef.created_at
            FROM exercise_feedback ef
            JOIN accounts a ON a.account_id = ef.account_id
            JOIN planned_exercises pe ON pe.planned_exercise_id = ef.planned_exercise_id
            JOIN planned_sessions ps ON ps.planned_session_id = pe.planned_session_id
            JOIN plans p ON p.plan_id = ps.plan_id
            WHERE 1=1
        """
        params = []
        if like:
            sql += " AND (a.email LIKE %s OR a.display_name LIKE %s OR pe.exercise_name LIKE %s OR COALESCE(ef.comment, '') LIKE %s)"
            params.extend([like, like, like, like])
        sql += " ORDER BY ef.created_at DESC LIMIT 60"
        cur.execute(sql, tuple(params))
        rows.extend(cur.fetchall())

    if kind in (None, "", "meal"):
        sql = """
            SELECT 'meal' AS kind, mf.feedback_id, mf.account_id,
                   a.email AS account_email, a.display_name AS account_name,
                   p.plan_id, 'nutrition' AS domain,
                   pm.meal_name AS item_name,
                   mf.rating, IF(moderation.comment_hidden, NULL, mf.comment) AS comment,
                   mf.portion_rating AS outcome, mf.reject_reason, mf.created_at,
                   IFNULL(moderation.comment_hidden, FALSE) AS comment_hidden,
                   IFNULL(moderation.excluded_from_learning, FALSE) AS excluded_from_learning,
                   (a.email LIKE '%%@example.invalid') AS test_account
            FROM meal_feedback mf
            LEFT JOIN meal_feedback_moderation moderation ON moderation.feedback_id = mf.feedback_id
            JOIN accounts a ON a.account_id = mf.account_id
            JOIN planned_meals pm ON pm.planned_meal_id = mf.planned_meal_id
            JOIN plans p ON p.plan_id = pm.plan_id
            WHERE 1=1
        """
        params = []
        if like:
            sql += " AND (a.email LIKE %s OR a.display_name LIKE %s OR pm.meal_name LIKE %s OR COALESCE(IF(moderation.comment_hidden, NULL, mf.comment), '') LIKE %s)"
            params.extend([like, like, like, like])
        if rating is not None:
            sql += " AND mf.rating = %s"
            params.append(rating)
        sql += " ORDER BY mf.created_at DESC LIMIT 60"
        cur.execute(sql, tuple(params))
        for row in cur.fetchall():
            for flag in ("comment_hidden", "excluded_from_learning", "test_account"):
                row[flag] = bool(row[flag])
            rows.append(row)

    rows.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
    return rows[:120]


_FEEDBACK_TABLE_MAP = {
    "plan": ("plan_feedback", "feedback_id"),
    "exercise": ("exercise_feedback", "feedback_id"),
    "meal": ("meal_feedback", "feedback_id"),
}


def delete_feedback_admin(cur: DictCursor, kind: str, feedback_id: int) -> bool:
    entry = _FEEDBACK_TABLE_MAP.get(kind)
    if not entry:
        return False
    table, pk = entry
    cur.execute(f"DELETE FROM {table} WHERE {pk} = %s", (feedback_id,))
    return cur.rowcount > 0


def update_feedback_admin(
    cur: DictCursor,
    kind: str,
    feedback_id: int,
    rating: Optional[int],
    comment: Optional[str],
    outcome: Optional[str] = None,
) -> bool:
    entry = _FEEDBACK_TABLE_MAP.get(kind)
    if not entry:
        return False
    table, pk = entry
    sets = ["updated_at = NOW()"]
    params: list = []
    if rating is not None:
        sets.append("rating = %s")
        params.append(rating)
    sets.append("comment = %s")
    params.append(comment)
    if kind == "exercise" and outcome in ("completed", "partial", "skipped"):
        sets.append("outcome = %s")
        params.append(outcome)
    elif kind == "meal" and outcome in ("small", "enough", "large"):
        sets.append("portion_rating = %s")
        params.append(outcome)
    params.append(feedback_id)
    cur.execute(f"UPDATE {table} SET {', '.join(sets)} WHERE {pk} = %s", tuple(params))
    return cur.rowcount > 0


def get_admin_overview_counts(cur: DictCursor) -> dict:
    cur.execute(
        """
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN locked_at IS NULL THEN 1 ELSE 0 END) AS active,
               SUM(CASE WHEN locked_at IS NOT NULL THEN 1 ELSE 0 END) AS locked,
               SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admins,
               SUM(CASE WHEN email_verified_at IS NOT NULL THEN 1 ELSE 0 END) AS verified
        FROM accounts
        """
    )
    acc = cur.fetchone() or {}

    cur.execute("SELECT SUM(CASE WHEN training_consent = 1 THEN 1 ELSE 0 END) AS consented FROM user_profiles")
    cons = cur.fetchone() or {}

    cur.execute(
        """
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN domain = 'nutrition' THEN 1 ELSE 0 END) AS nutrition,
               SUM(CASE WHEN domain = 'workout' THEN 1 ELSE 0 END) AS workout,
               SUM(CASE WHEN execution_status = 'passed' THEN 1 ELSE 0 END) AS passed,
               SUM(CASE WHEN execution_status = 'out_of_scope' THEN 1 ELSE 0 END) AS out_of_scope,
               SUM(CASE WHEN execution_status = 'infeasible' THEN 1 ELSE 0 END) AS infeasible,
               SUM(CASE WHEN execution_status = 'error' THEN 1 ELSE 0 END) AS failed
        FROM recommendation_requests
        """
    )
    reqs = cur.fetchone() or {}

    cur.execute(
        """
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN status = 'applied' THEN 1 ELSE 0 END) AS applied,
               SUM(CASE WHEN status = 'applied' AND domain = 'nutrition' THEN 1 ELSE 0 END) AS applied_nutrition,
               SUM(CASE WHEN status = 'applied' AND domain = 'workout' THEN 1 ELSE 0 END) AS applied_workout,
               SUM(CASE WHEN status = 'preview' THEN 1 ELSE 0 END) AS preview
        FROM plans
        """
    )
    plans = cur.fetchone() or {}

    cur.execute("SELECT COUNT(*) AS cnt FROM food_logs")
    food_logs = int((cur.fetchone() or {}).get("cnt") or 0)
    cur.execute("SELECT COUNT(*) AS cnt FROM workout_logs")
    workout_logs = int((cur.fetchone() or {}).get("cnt") or 0)
    cur.execute(
        """
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
        FROM user_goals
        """
    )
    goals = cur.fetchone() or {}
    cur.execute("SELECT COUNT(*) AS total FROM body_measurements WHERE deleted_at IS NULL")
    measurements = cur.fetchone() or {}

    cur.execute(
        """
        SELECT (SELECT COUNT(*) FROM plan_feedback WHERE withdrawn_at IS NULL) AS plan_fb,
               (SELECT COUNT(*) FROM exercise_feedback) AS exercise_fb,
               (SELECT COUNT(*) FROM meal_feedback) AS meal_fb
        """
    )
    fb_counts = cur.fetchone() or {}

    cur.execute(
        """
        SELECT AVG(rating) AS avg_rating FROM (
            SELECT rating FROM plan_feedback WHERE withdrawn_at IS NULL AND rating IS NOT NULL
            UNION ALL
            SELECT rating FROM exercise_feedback WHERE rating IS NOT NULL
            UNION ALL
            SELECT rating FROM meal_feedback WHERE rating IS NOT NULL
        ) t
        """
    )
    avg_rating_raw = (cur.fetchone() or {}).get("avg_rating")

    cur.execute(
        """
        SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
               domain,
               COUNT(*) AS cnt
        FROM recommendation_requests
        WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
        GROUP BY day, domain
        ORDER BY day ASC
        """
    )
    daily_rows = list(cur.fetchall())

    def _int(d: dict, key: str) -> int:
        return int(d.get(key) or 0)

    total_reqs = _int(reqs, "total")
    passed_reqs = _int(reqs, "passed")
    return {
        "accounts": {
            "total": _int(acc, "total"),
            "active": _int(acc, "active"),
            "locked": _int(acc, "locked"),
            "admins": _int(acc, "admins"),
            "verified": _int(acc, "verified"),
            "consented": _int(cons, "consented"),
        },
        "requests": {
            "total": total_reqs,
            "nutrition": _int(reqs, "nutrition"),
            "workout": _int(reqs, "workout"),
            "passed": passed_reqs,
            "out_of_scope": _int(reqs, "out_of_scope"),
            "infeasible": _int(reqs, "infeasible"),
            "failed": _int(reqs, "failed"),
            "pass_rate_pct": round((passed_reqs / total_reqs) * 100, 1) if total_reqs else 0.0,
        },
        "plans": {
            "total": _int(plans, "total"),
            "applied": _int(plans, "applied"),
            "applied_nutrition": _int(plans, "applied_nutrition"),
            "applied_workout": _int(plans, "applied_workout"),
            "preview": _int(plans, "preview"),
        },
        "logs": {
            "food_logs": food_logs,
            "workout_logs": workout_logs,
            "total": food_logs + workout_logs,
        },
        "goals": {
            "total": _int(goals, "total"),
            "active": _int(goals, "active"),
        },
        "measurements": {
            "total": _int(measurements, "total"),
        },
        "feedbacks": {
            "plan": _int(fb_counts, "plan_fb"),
            "exercise": _int(fb_counts, "exercise_fb"),
            "meal": _int(fb_counts, "meal_fb"),
            "total": _int(fb_counts, "plan_fb") + _int(fb_counts, "exercise_fb") + _int(fb_counts, "meal_fb"),
            "avg_rating": round(float(avg_rating_raw), 2) if avg_rating_raw is not None else None,
        },
        "daily_requests": [
            {"day": r["day"], "domain": r["domain"], "count": int(r["cnt"])}
            for r in daily_rows
        ],
    }
