from datetime import datetime
from decimal import Decimal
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


def latest_weight_before(cur: DictCursor, account_id: int, until: datetime) -> Optional[Decimal]:
    cur.execute("""
        SELECT weight_kg FROM body_measurements
        WHERE account_id = %s AND deleted_at IS NULL AND weight_kg IS NOT NULL AND measured_at < %s
        ORDER BY measured_at DESC, measurement_id DESC LIMIT 1 FOR UPDATE
    """, (account_id, until))
    row = cur.fetchone()
    return row["weight_kg"] if row else None


def update_target_weight(cur: DictCursor, account_id: int, goal_id: int,
                         version: int, target: Optional[Decimal]) -> bool:
    cur.execute("""
        UPDATE user_goals SET target_weight_kg = %s, row_version = row_version + 1
        WHERE account_id = %s AND goal_id = %s AND row_version = %s
          AND domain = 'nutrition' AND status = 'active'
    """, (target, account_id, goal_id, version))
    return cur.rowcount == 1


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


def list_goals_admin(
    cur: DictCursor,
    domain: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
) -> list[dict]:
    clauses = ["1=1"]
    params: list = []
    if domain in ("nutrition", "workout"):
        clauses.append("g.domain = %s")
        params.append(domain)
    if status in ("active", "completed", "stopped"):
        clauses.append("g.status = %s")
        params.append(status)
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(a.email LIKE %s OR a.display_name LIKE %s OR g.goal_type LIKE %s OR COALESCE(g.note, '') LIKE %s)")
        params.extend([like, like, like, like])
    sql = f"""
        SELECT g.goal_id, g.account_id, a.email AS account_email, a.display_name AS account_name,
               g.domain, g.goal_type, g.status, g.starting_weight_kg, g.target_weight_kg,
               g.target_date, g.started_at, g.ended_at, g.note, g.created_at, g.updated_at
        FROM user_goals g
        JOIN accounts a ON a.account_id = g.account_id
        WHERE {' AND '.join(clauses)}
        ORDER BY g.goal_id DESC
        LIMIT 120
    """
    cur.execute(sql, tuple(params))
    rows = list(cur.fetchall())
    for row in rows:
        for k in ("starting_weight_kg", "target_weight_kg"):
            if row.get(k) is not None:
                row[k] = float(row[k])
    return rows


def get_goal_by_id_admin(cur: DictCursor, goal_id: int) -> Optional[dict]:
    cur.execute("SELECT * FROM user_goals WHERE goal_id = %s", (goal_id,))
    row = cur.fetchone()
    if row:
        for k in ("starting_weight_kg", "target_weight_kg"):
            if row.get(k) is not None:
                row[k] = float(row[k])
    return row


def create_goal_admin(
    cur: DictCursor,
    account_id: int,
    domain: str,
    goal_type: str,
    status: str,
    starting_weight_kg: Optional[float],
    target_weight_kg: Optional[float],
    target_date,
    note: Optional[str],
) -> Optional[dict]:
    cur.execute(
        """
        INSERT INTO user_goals (
          account_id, domain, goal_type, status,
          starting_weight_kg, target_weight_kg, target_date, note, ended_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, IF(%s = 'active', NULL, NOW()))
        """,
        (account_id, domain, goal_type, status, starting_weight_kg, target_weight_kg, target_date, note, status),
    )
    return get_goal_by_id_admin(cur, cur.lastrowid)


def update_goal_admin(
    cur: DictCursor,
    goal_id: int,
    domain: str,
    goal_type: str,
    status: str,
    starting_weight_kg: Optional[float],
    target_weight_kg: Optional[float],
    target_date,
    note: Optional[str],
) -> Optional[dict]:
    cur.execute(
        """
        UPDATE user_goals
        SET domain = %s,
            goal_type = %s,
            status = %s,
            starting_weight_kg = %s,
            target_weight_kg = %s,
            target_date = %s,
            note = %s,
            ended_at = IF(%s = 'active', NULL, COALESCE(ended_at, NOW())),
            row_version = row_version + 1
        WHERE goal_id = %s
        """,
        (domain, goal_type, status, starting_weight_kg, target_weight_kg, target_date, note, status, goal_id),
    )
    return get_goal_by_id_admin(cur, goal_id)


def delete_goal_admin(cur: DictCursor, goal_id: int) -> bool:
    cur.execute("DELETE FROM user_goals WHERE goal_id = %s", (goal_id,))
    return cur.rowcount > 0


def list_measurements_admin(
    cur: DictCursor,
    confirmed: Optional[bool] = None,
    search: Optional[str] = None,
) -> list[dict]:
    clauses = ["m.deleted_at IS NULL"]
    params: list = []
    if confirmed is True:
        clauses.append("m.measurements_confirmed = 1")
    elif confirmed is False:
        clauses.append("COALESCE(m.measurements_confirmed, 0) = 0")
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(a.email LIKE %s OR a.display_name LIKE %s)")
        params.extend([like, like])
    sql = f"""
        SELECT m.measurement_id, m.account_id, a.email AS account_email, a.display_name AS account_name,
               m.weight_kg, m.height_cm, m.measured_at, m.measurements_confirmed, m.created_at
        FROM body_measurements m
        JOIN accounts a ON a.account_id = m.account_id
        WHERE {' AND '.join(clauses)}
        ORDER BY m.measured_at DESC, m.measurement_id DESC
        LIMIT 120
    """
    cur.execute(sql, tuple(params))
    rows = list(cur.fetchall())
    for row in rows:
        for k in ("weight_kg", "height_cm"):
            if row.get(k) is not None:
                row[k] = float(row[k])
        if row.get("measurements_confirmed") is not None:
            row["measurements_confirmed"] = bool(row["measurements_confirmed"])
    return rows


def get_measurement_by_id_admin(cur: DictCursor, measurement_id: int) -> Optional[dict]:
    cur.execute(
        "SELECT * FROM body_measurements WHERE measurement_id = %s AND deleted_at IS NULL",
        (measurement_id,),
    )
    row = cur.fetchone()
    if row:
        for k in ("weight_kg", "height_cm"):
            if row.get(k) is not None:
                row[k] = float(row[k])
        if row.get("measurements_confirmed") is not None:
            row["measurements_confirmed"] = bool(row["measurements_confirmed"])
    return row


def update_measurement_admin(
    cur: DictCursor,
    measurement_id: int,
    weight_kg: Optional[float],
    height_cm: Optional[float],
    measured_at: Optional[datetime],
    measurements_confirmed: Optional[bool],
) -> Optional[dict]:
    sets = ["weight_kg = %s", "height_cm = %s"]
    params: list = [weight_kg, height_cm]
    if measured_at is not None:
        sets.append("measured_at = %s")
        params.append(measured_at)
    if measurements_confirmed is not None:
        sets.append("measurements_confirmed = %s")
        params.append(measurements_confirmed)
    params.append(measurement_id)
    cur.execute(
        f"UPDATE body_measurements SET {', '.join(sets)} WHERE measurement_id = %s AND deleted_at IS NULL",
        tuple(params),
    )
    return get_measurement_by_id_admin(cur, measurement_id)


def delete_measurement_admin(cur: DictCursor, measurement_id: int) -> bool:
    cur.execute(
        "UPDATE body_measurements SET deleted_at = NOW() WHERE measurement_id = %s AND deleted_at IS NULL",
        (measurement_id,),
    )
    return cur.rowcount > 0
