from datetime import date
from typing import Optional
from pymysql.cursors import DictCursor


def resolve_meal_key(cur: DictCursor, account_id: int, day: date, meal_id: int) -> Optional[str]:
    cur.execute("""
        SELECT m.meal_key FROM planned_meals m JOIN plans p ON p.plan_id = m.plan_id
        WHERE m.planned_meal_id = %s AND p.account_id = %s AND p.period_start = %s
    """, (meal_id, account_id, day))
    row = cur.fetchone()
    return row["meal_key"] if row else None


def active_food_logs(cur: DictCursor, account_id: int, day: date) -> dict[int, Optional[str]]:
    # The account lock serializes first inserts even when the day is empty.
    cur.execute("""
        SELECT l.food_log_id, COALESCE(l.planned_meal_key, m.meal_key) AS meal_key
        FROM food_logs l LEFT JOIN planned_meals m ON m.planned_meal_id = l.planned_meal_id
        WHERE l.account_id = %s AND l.eaten_date = %s AND l.deleted_at IS NULL
    """, (account_id, day))
    return {row["food_log_id"]: row["meal_key"] for row in cur.fetchall()}


def insert_food_log(cur: DictCursor, account_id: int, data: dict) -> int:
    cur.execute(
        """
        INSERT INTO food_logs (
          account_id, planned_meal_id, planned_meal_key, eaten_date, eaten_at, result, note
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            account_id,
            data.get("planned_meal_id"),
            data.get("planned_meal_key"),
            data["eaten_date"],
            data["eaten_at"],
            data["result"],
            data.get("note"),
        ),
    )
    return cur.lastrowid


def insert_food_log_item(cur: DictCursor, food_log_id: int, item_order: int, item: dict) -> None:
    cur.execute(
        """
        INSERT INTO food_log_items (
          food_log_id, planned_meal_item_id, item_order, source_food_ref, food_name,
          quantity, unit_label, grams_per_unit, quantity_g,
          energy_kcal, protein_g, carbohydrate_g, fat_g, sodium_mg,
          fiber_total_g, fiber_verified_min_g, fruit_veg_verified_min_g, nutrition_source
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            food_log_id,
            item.get("planned_meal_item_id"),
            item_order,
            item.get("source_food_ref"),
            item["food_name"],
            item.get("quantity", 1),
            item.get("unit_label", "g"),
            item.get("grams_per_unit"),
            item["quantity_g"],
            item.get("energy_kcal"),
            item.get("protein_g"),
            item.get("carbohydrate_g"),
            item.get("fat_g"),
            item.get("sodium_mg"),
            item.get("fiber_total_g"),
            item.get("fiber_verified_min_g"),
            item.get("fruit_veg_verified_min_g"),
            item.get("nutrition_source", "user_custom"),
        ),
    )


def list_food_logs(cur: DictCursor, account_id: int, eaten_date: Optional[date] = None) -> list[dict]:
    date_filter = "AND l.eaten_date = %s" if eaten_date else ""
    limit = "" if eaten_date else "LIMIT 100"
    cur.execute(f"""
        SELECT l.*, pm.planned_meal_id AS review_meal_id, mf.rating AS review_rating,
               mf.portion_rating AS review_portion, mf.reject_reason AS review_reason,
               mf.comment AS review_comment
        FROM food_logs l
        LEFT JOIN planned_meals pm ON pm.planned_meal_id = (
            SELECT m.planned_meal_id
            FROM planned_meals m JOIN plans p ON p.plan_id = m.plan_id
            WHERE l.result = 'logged' AND p.account_id = l.account_id
              AND p.period_start = l.eaten_date AND p.domain = 'nutrition'
              AND p.applied_at IS NOT NULL
              AND (m.planned_meal_id = l.planned_meal_id
                   OR (l.planned_meal_id IS NULL AND m.meal_key = l.planned_meal_key))
            ORDER BY p.applied_at DESC, m.planned_meal_id DESC LIMIT 1
        )
        LEFT JOIN meal_feedback mf ON mf.planned_meal_id = pm.planned_meal_id
                                  AND mf.account_id = l.account_id
        WHERE l.account_id = %s AND l.deleted_at IS NULL {date_filter}

        ORDER BY l.eaten_date DESC, l.eaten_at DESC, l.food_log_id DESC
        {limit}
    """, (account_id, eaten_date) if eaten_date else (account_id,))
    logs = list(cur.fetchall())
    for log in logs:
        cur.execute(
            "SELECT * FROM food_log_items WHERE food_log_id = %s ORDER BY item_order ASC",
            (log["food_log_id"],),
        )
        log["items"] = list(cur.fetchall())
    return logs


def find_owned_food_logs_on_date(
    cur: DictCursor, account_id: int, eaten_date: date, food_log_ids: list[int]
) -> list[int]:
    if not food_log_ids:
        return []
    placeholders = ", ".join(["%s"] * len(food_log_ids))
    cur.execute(
        f"""
        SELECT food_log_id FROM food_logs
        WHERE account_id = %s AND eaten_date = %s AND deleted_at IS NULL
          AND food_log_id IN ({placeholders})
        """,
        (account_id, eaten_date, *food_log_ids),
    )
    return [int(r["food_log_id"]) for r in cur.fetchall()]


def find_food_logs_state_on_date(
    cur: DictCursor, account_id: int, eaten_date: date, food_log_ids: list[int]
) -> dict[int, Optional[object]]:
    if not food_log_ids:
        return {}
    placeholders = ", ".join(["%s"] * len(food_log_ids))
    cur.execute(
        f"""
        SELECT food_log_id, deleted_at FROM food_logs
        WHERE account_id = %s AND eaten_date = %s
          AND food_log_id IN ({placeholders})
        """,
        (account_id, eaten_date, *food_log_ids),
    )
    return {int(r["food_log_id"]): r["deleted_at"] for r in cur.fetchall()}


def soft_delete_food_logs_by_ids(
    cur: DictCursor, account_id: int, eaten_date: date, food_log_ids: list[int]
) -> int:
    if not food_log_ids:
        return 0
    placeholders = ", ".join(["%s"] * len(food_log_ids))
    cur.execute(
        f"""
        UPDATE food_logs
        SET deleted_at = NOW(), row_version = row_version + 1
        WHERE account_id = %s AND eaten_date = %s AND deleted_at IS NULL
          AND food_log_id IN ({placeholders})
        """,
        (account_id, eaten_date, *food_log_ids),
    )
    return cur.rowcount


def withdraw_food_log(cur: DictCursor, account_id: int, food_log_id: int, eaten_date: date) -> int:
    cur.execute(
        """
        UPDATE food_logs
        SET deleted_at = NOW(), row_version = row_version + 1
        WHERE food_log_id = %s AND account_id = %s AND eaten_date = %s AND deleted_at IS NULL
        """,
        (food_log_id, account_id, eaten_date),
    )
    return cur.rowcount


def find_existing_planned_workout_log(
    cur: DictCursor, account_id: int, workout_date: date, planned_session_key: str
) -> Optional[dict]:
    cur.execute(
        """
        SELECT wl.*,
               (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_log_id = wl.workout_log_id) AS exercise_count
        FROM workout_logs wl
        WHERE wl.account_id = %s AND wl.workout_date = %s
          AND wl.planned_session_key = %s AND wl.deleted_at IS NULL
        ORDER BY (wl.recording_mode = 'detailed') DESC, wl.workout_log_id DESC
        LIMIT 1
        """,
        (account_id, workout_date, planned_session_key),
    )
    return cur.fetchone()


def update_workout_log_result(
    cur: DictCursor,
    account_id: int,
    workout_log_id: int,
    result: str,
    workout_date: Optional[date] = None,
    planned_session_key: Optional[str] = None,
    expected_row_version: Optional[int] = None,
) -> int:
    clauses = ["workout_log_id = %s", "account_id = %s", "deleted_at IS NULL"]
    params: list[object] = [result, workout_log_id, account_id]
    if workout_date is not None:
        clauses.append("workout_date = %s")
        params.append(workout_date)
    if planned_session_key is not None:
        clauses.append("planned_session_key = %s")
        params.append(planned_session_key)
    if expected_row_version is not None:
        clauses.append("row_version = %s")
        params.append(expected_row_version)
    where_sql = " AND ".join(clauses)
    cur.execute(
        f"""
        UPDATE workout_logs
        SET result = %s, row_version = row_version + 1
        WHERE {where_sql}
        """,
        tuple(params),
    )
    return cur.rowcount


def soft_delete_planned_workout_log_exact(
    cur: DictCursor,
    account_id: int,
    workout_date: date,
    planned_session_key: str,
    workout_log_id: int,
    expected_row_version: int,
) -> int:
    cur.execute(
        """
        UPDATE workout_logs
        SET deleted_at = NOW(), row_version = row_version + 1
        WHERE workout_log_id = %s
          AND account_id = %s
          AND workout_date = %s
          AND planned_session_key = %s
          AND row_version = %s
          AND deleted_at IS NULL
        """,
        (workout_log_id, account_id, workout_date, planned_session_key, expected_row_version),
    )
    return cur.rowcount


def soft_delete_existing_planned_workout_log(
    cur: DictCursor, account_id: int, workout_date: date, planned_session_key: str
) -> None:
    cur.execute(
        """
        UPDATE workout_logs
        SET deleted_at = NOW(), row_version = row_version + 1
        WHERE account_id = %s AND workout_date = %s AND planned_session_key = %s AND deleted_at IS NULL
        """,
        (account_id, workout_date, planned_session_key),
    )


def insert_workout_log(cur: DictCursor, account_id: int, data: dict) -> int:
    cur.execute(
        """
        INSERT INTO workout_logs (
          account_id, planned_session_id, planned_session_key, workout_date,
          result, recording_mode, actual_duration_seconds, note
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            account_id,
            data.get("planned_session_id"),
            data.get("planned_session_key"),
            data["workout_date"],
            data["result"],
            data["recording_mode"],
            data.get("actual_duration_seconds"),
            data.get("note"),
        ),
    )
    return cur.lastrowid


def insert_workout_exercise(cur: DictCursor, workout_log_id: int, order_idx: int, ex: dict) -> int:
    cur.execute(
        """
        INSERT INTO workout_exercises (
          workout_log_id, planned_exercise_id, exercise_order, source_exercise_ref,
          exercise_name, prescription_type, result, note
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            workout_log_id,
            ex.get("planned_exercise_id"),
            order_idx,
            ex.get("source_exercise_ref"),
            ex["exercise_name"],
            ex["prescription_type"],
            ex["result"],
            ex.get("note"),
        ),
    )
    return cur.lastrowid


def insert_workout_set(cur: DictCursor, workout_exercise_id: int, s: dict) -> None:
    cur.execute(
        """
        INSERT INTO workout_sets (
          workout_exercise_id, set_order, set_type, outcome, reps, duration_seconds, weight_kg
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            workout_exercise_id,
            s["set_order"],
            s.get("set_type", "working"),
            s.get("outcome", "completed"),
            s.get("reps"),
            s.get("duration_seconds"),
            s.get("weight_kg"),
        ),
    )


def list_workout_logs(
    cur: DictCursor,
    account_id: int,
    workout_date: Optional[date] = None,
    planned_session_key: Optional[str] = None,
) -> list[dict]:
    if workout_date is not None or planned_session_key is not None:
        clauses = ["account_id = %s", "deleted_at IS NULL"]
        params: list[object] = [account_id]
        if workout_date is not None:
            clauses.append("workout_date = %s")
            params.append(workout_date)
        if planned_session_key is not None:
            clauses.append("planned_session_key = %s")
            params.append(planned_session_key)
        where_sql = " AND ".join(clauses)
        cur.execute(
            f"""
            SELECT * FROM workout_logs
            WHERE {where_sql}
            ORDER BY workout_date DESC, workout_log_id DESC
            """,
            tuple(params),
        )
    else:
        cur.execute(
            """
            SELECT * FROM workout_logs
            WHERE account_id = %s AND deleted_at IS NULL
            ORDER BY workout_date DESC, workout_log_id DESC
            LIMIT 100
            """,
            (account_id,),
        )
    logs = list(cur.fetchall())
    for log in logs:
        cur.execute(
            "SELECT * FROM workout_exercises WHERE workout_log_id = %s ORDER BY exercise_order ASC",
            (log["workout_log_id"],),
        )
        exercises = list(cur.fetchall())
        for ex in exercises:
            cur.execute(
                "SELECT * FROM workout_sets WHERE workout_exercise_id = %s ORDER BY set_order ASC",
                (ex["workout_exercise_id"],),
            )
            ex["sets"] = list(cur.fetchall())
        log["exercises"] = exercises
    return logs


def withdraw_workout_log(cur: DictCursor, account_id: int, workout_log_id: int) -> int:
    cur.execute(
        """
        UPDATE workout_logs
        SET deleted_at = NOW(), row_version = row_version + 1
        WHERE workout_log_id = %s AND account_id = %s AND deleted_at IS NULL
        """,
        (workout_log_id, account_id),
    )
    return cur.rowcount
