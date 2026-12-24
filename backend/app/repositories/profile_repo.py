from datetime import datetime
from typing import Optional
from pymysql.cursors import DictCursor


def get_profile(cur: DictCursor, account_id: int) -> Optional[dict]:
    cur.execute("SELECT * FROM user_profiles WHERE account_id = %s", (account_id,))
    row = cur.fetchone()
    if row:
        for key in ("training_consent", "resistance_training"):
            if row.get(key) is not None:
                row[key] = bool(row[key])
    return row


def upsert_profile(
    cur: DictCursor,
    account_id: int,
    date_of_birth,
    sex_for_equation: str,
    activity_level: str,
    expected_row_version: Optional[int],
    resistance_training: Optional[bool] = None,
) -> tuple[dict, bool]:
    cur.execute("SELECT * FROM user_profiles WHERE account_id=%s FOR UPDATE", (account_id,))
    existing = cur.fetchone()
    if not existing:
        cur.execute(
            """
            INSERT INTO user_profiles (account_id, date_of_birth, sex_for_equation, activity_level, resistance_training)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (account_id, date_of_birth, sex_for_equation, activity_level, resistance_training),
        )
        return get_profile(cur, account_id), True

    if expected_row_version is not None and existing["row_version"] != expected_row_version:
        return existing, False

    cur.execute(
        """
        UPDATE user_profiles
        SET date_of_birth = %s,
            sex_for_equation = %s,
            activity_level = %s,
            resistance_training = COALESCE(%s, resistance_training),
            row_version = row_version + 1
        WHERE account_id = %s
        """,
        (date_of_birth, sex_for_equation, activity_level, resistance_training, account_id),
    )
    return get_profile(cur, account_id), True


def create_measurement(
    cur: DictCursor,
    account_id: int,
    weight_kg: Optional[float],
    height_cm: Optional[float],
    measured_at: datetime,
    measurements_confirmed: Optional[bool] = None,
) -> int:
    cur.execute(
        """
        INSERT INTO body_measurements (account_id, weight_kg, height_cm, measured_at, measurements_confirmed)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (account_id, weight_kg, height_cm, measured_at, measurements_confirmed),
    )
    return cur.lastrowid


def list_measurements(cur: DictCursor, account_id: int) -> list[dict]:
    cur.execute(
        """
        SELECT measurement_id, weight_kg, height_cm, measured_at, created_at, measurements_confirmed
        FROM body_measurements
        WHERE account_id = %s AND deleted_at IS NULL
        ORDER BY measured_at DESC, measurement_id DESC
        """,
        (account_id,),
    )
    rows = list(cur.fetchall())
    for row in rows:
        if row["measurements_confirmed"] is not None:
            row["measurements_confirmed"] = bool(row["measurements_confirmed"])
    return rows


def soft_delete_measurement(cur: DictCursor, account_id: int, measurement_id: int) -> int:
    cur.execute(
        """
        UPDATE body_measurements
        SET deleted_at = NOW()
        WHERE measurement_id = %s AND account_id = %s AND deleted_at IS NULL
        """,
        (measurement_id, account_id),
    )
    return cur.rowcount


def list_goals(cur: DictCursor, account_id: int) -> list[dict]:
    cur.execute(
        """
        SELECT * FROM user_goals
        WHERE account_id = %s
        ORDER BY (status = 'active') DESC, started_at DESC, goal_id DESC
        """,
        (account_id,),
    )
    return list(cur.fetchall())


def get_active_goal(cur: DictCursor, account_id: int, domain: str) -> Optional[dict]:
    cur.execute(
        """
        SELECT * FROM user_goals
        WHERE account_id = %s AND domain = %s AND status = 'active'
        ORDER BY goal_id DESC
        LIMIT 1
        """,
        (account_id, domain),
    )
    return cur.fetchone()


def stop_active_goals_in_domain(cur: DictCursor, account_id: int, domain: str) -> None:
    cur.execute(
        """
        UPDATE user_goals
        SET status = 'stopped', ended_at = NOW(), row_version = row_version + 1
        WHERE account_id = %s AND domain = %s AND status = 'active'
        """,
        (account_id, domain),
    )


def create_goal(
    cur: DictCursor,
    account_id: int,
    domain: str,
    goal_type: str,
    starting_weight_kg: Optional[float],
    target_weight_kg: Optional[float],
    target_date,
    note: Optional[str],
) -> dict:
    cur.execute(
        """
        INSERT INTO user_goals (
          account_id, domain, goal_type, status,
          starting_weight_kg, target_weight_kg, target_date, note
        )
        VALUES (%s, %s, %s, 'active', %s, %s, %s, %s)
        """,
        (account_id, domain, goal_type, starting_weight_kg, target_weight_kg, target_date, note),
    )
    cur.execute("SELECT * FROM user_goals WHERE goal_id = %s", (cur.lastrowid,))
    return cur.fetchone()


def update_goal_status(
    cur: DictCursor,
    account_id: int,
    goal_id: int,
    status: str,
    expected_row_version: Optional[int],
) -> tuple[Optional[dict], bool]:
    cur.execute(
        "SELECT * FROM user_goals WHERE goal_id = %s AND account_id = %s",
        (goal_id, account_id),
    )
    existing = cur.fetchone()
    if not existing:
        return None, True
    if expected_row_version is not None and existing["row_version"] != expected_row_version:
        return existing, False

    cur.execute(
        """
        UPDATE user_goals
        SET status = %s, ended_at = NOW(), row_version = row_version + 1
        WHERE goal_id = %s AND account_id = %s
        """,
        (status, goal_id, account_id),
    )
    cur.execute("SELECT * FROM user_goals WHERE goal_id = %s", (goal_id,))
    return cur.fetchone(), True
