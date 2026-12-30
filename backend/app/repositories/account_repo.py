from datetime import datetime
from typing import Optional
from pymysql.cursors import DictCursor


def get_account_by_email(cur: DictCursor, email: str, *, for_update: bool = False) -> Optional[dict]:
    sql = "SELECT * FROM accounts WHERE email = %s"
    cur.execute(sql + (" FOR UPDATE" if for_update else ""), (email,))
    return cur.fetchone()


def get_account_by_id(cur: DictCursor, account_id: int) -> Optional[dict]:
    cur.execute("SELECT * FROM accounts WHERE account_id = %s", (account_id,))
    return cur.fetchone()


def create_account(
    cur: DictCursor,
    display_name: str,
    email: str,
    password_hash: str,
    verification_code_hash: str,
    verification_expires_at: datetime,
    role: str = "user",
) -> int:
    cur.execute(
        """
        INSERT INTO accounts (
          display_name, email, password_hash, role,
          verification_purpose, verification_code_hash,
          verification_expires_at, verification_sent_at
        )
        VALUES (%s, %s, %s, %s, 'register', %s, %s, NOW())
        """,
        (display_name, email, password_hash, role, verification_code_hash, verification_expires_at),
    )
    return cur.lastrowid


def mark_email_verified(cur: DictCursor, account_id: int) -> None:
    cur.execute(
        """
        UPDATE accounts
        SET email_verified_at = NOW(),
            verification_purpose = NULL,
            verification_code_hash = NULL,
            verification_expires_at = NULL,
            verification_failed_attempts = 0,
            row_version = row_version + 1
        WHERE account_id = %s
        """,
        (account_id,),
    )


def set_register_code(
    cur: DictCursor, account_id: int, code_hash: str, expires_at: datetime
) -> None:
    cur.execute(
        """
        UPDATE accounts
        SET verification_purpose = 'register',
            verification_code_hash = %s,
            verification_expires_at = %s,
            verification_failed_attempts = 0,
            verification_sent_at = NOW(),
            row_version = row_version + 1
        WHERE account_id = %s
        """,
        (code_hash, expires_at, account_id),
    )


def set_reset_code(
    cur: DictCursor, account_id: int, code_hash: str, expires_at: datetime
) -> None:
    cur.execute(
        """
        UPDATE accounts
        SET verification_purpose = 'reset_password',
            verification_code_hash = %s,
            verification_expires_at = %s,
            verification_failed_attempts = 0,
            verification_sent_at = NOW(),
            row_version = row_version + 1
        WHERE account_id = %s
        """,
        (code_hash, expires_at, account_id),
    )


def update_password(cur: DictCursor, account_id: int, new_password_hash: str) -> None:
    cur.execute(
        """
        UPDATE accounts
        SET password_hash = %s,
            verification_purpose = NULL,
            verification_code_hash = NULL,
            verification_expires_at = NULL,
            row_version = row_version + 1
        WHERE account_id = %s
        """,
        (new_password_hash, account_id),
    )


def create_session(
    cur: DictCursor,
    session_id: str,
    account_id: int,
    token_hash: str,
    expires_at: datetime,
) -> None:
    cur.execute(
        """
        INSERT INTO sessions (session_id, account_id, token_hash, expires_at)
        VALUES (%s, %s, %s, %s)
        """,
        (session_id, account_id, token_hash, expires_at),
    )


def get_active_session_user(cur: DictCursor, token_hash: str) -> Optional[dict]:
    cur.execute(
        """
        SELECT s.session_id, s.expires_at,
               a.account_id, a.display_name, a.email, a.role,
               a.email_verified_at, a.locked_at, a.lock_reason
        FROM sessions s
        JOIN accounts a ON a.account_id = s.account_id
        WHERE s.token_hash = %s
          AND s.revoked_at IS NULL
          AND s.expires_at > NOW()
        """,
        (token_hash,),
    )
    return cur.fetchone()


def revoke_session_by_token_hash(cur: DictCursor, token_hash: str) -> None:
    cur.execute(
        "UPDATE sessions SET revoked_at = NOW() WHERE token_hash = %s AND revoked_at IS NULL",
        (token_hash,),
    )


def revoke_all_sessions_for_account(cur: DictCursor, account_id: int) -> None:
    cur.execute(
        "UPDATE sessions SET revoked_at = NOW() WHERE account_id = %s AND revoked_at IS NULL",
        (account_id,),
    )


def list_accounts_admin(
    cur: DictCursor,
    search: Optional[str] = None,
    role: Optional[str] = None,
    locked: Optional[bool] = None,
) -> list[dict]:
    clauses = ["1=1"]
    params: list = []
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(a.email LIKE %s OR a.display_name LIKE %s)")
        params.extend([like, like])
    if role in ("user", "admin"):
        clauses.append("a.role = %s")
        params.append(role)
    if locked is True:
        clauses.append("a.locked_at IS NOT NULL")
    elif locked is False:
        clauses.append("a.locked_at IS NULL")
    sql = f"""
        SELECT a.account_id, a.display_name, a.email, a.role,
               a.email_verified_at, a.locked_at, a.lock_reason, a.created_at,
               COALESCE(up.training_consent, 0) AS training_consent,
               (SELECT COUNT(*) FROM plans p WHERE p.account_id = a.account_id) AS plans_count,
               (SELECT COUNT(*) FROM recommendation_requests r WHERE r.account_id = a.account_id) AS requests_count
        FROM accounts a
        LEFT JOIN user_profiles up ON up.account_id = a.account_id
        WHERE {' AND '.join(clauses)}
        ORDER BY a.created_at DESC, a.account_id DESC
    """
    cur.execute(sql, tuple(params))
    rows = list(cur.fetchall())
    for row in rows:
        row["training_consent"] = bool(row["training_consent"])
        row["plans_count"] = int(row["plans_count"])
        row["requests_count"] = int(row["requests_count"])
    return rows


def count_active_admins(cur: DictCursor) -> int:
    cur.execute("SELECT COUNT(*) AS cnt FROM accounts WHERE role = 'admin' AND locked_at IS NULL")
    row = cur.fetchone()
    return int(row["cnt"]) if row else 0


def update_account_role(cur: DictCursor, account_id: int, role: str) -> Optional[dict]:
    cur.execute(
        """
        UPDATE accounts
        SET role = %s, row_version = row_version + 1
        WHERE account_id = %s
        """,
        (role, account_id),
    )
    return get_account_by_id(cur, account_id)


def set_account_lock(
    cur: DictCursor, account_id: int, locked: bool, lock_reason: Optional[str]
) -> Optional[dict]:
    if locked:
        cur.execute(
            """
            UPDATE accounts
            SET locked_at = NOW(), lock_reason = %s, row_version = row_version + 1
            WHERE account_id = %s
            """,
            (lock_reason or "Khóa bởi quản trị viên", account_id),
        )
    else:
        cur.execute(
            """
            UPDATE accounts
            SET locked_at = NULL, lock_reason = NULL, row_version = row_version + 1
            WHERE account_id = %s
            """,
            (account_id,),
        )
    return get_account_by_id(cur, account_id)


def create_account_admin(
    cur: DictCursor,
    display_name: str,
    email: str,
    password_hash: str,
    role: str = "user",
    email_verified: bool = True,
) -> Optional[dict]:
    cur.execute(
        """
        INSERT INTO accounts (
          display_name, email, password_hash, role, email_verified_at
        )
        VALUES (%s, %s, %s, %s, IF(%s, NOW(), NULL))
        """,
        (display_name, email, password_hash, role, 1 if email_verified else 0),
    )
    return get_account_by_id(cur, cur.lastrowid)


def update_account_admin(
    cur: DictCursor,
    account_id: int,
    display_name: str,
    email: str,
    role: str,
    email_verified: Optional[bool],
    new_password_hash: Optional[str] = None,
) -> Optional[dict]:
    sets = [
        "display_name = %s",
        "email = %s",
        "role = %s",
        "row_version = row_version + 1",
    ]
    params: list = [display_name, email, role]
    if email_verified is True:
        sets.append("email_verified_at = COALESCE(email_verified_at, NOW())")
    elif email_verified is False:
        sets.append("email_verified_at = NULL")
    if new_password_hash is not None:
        sets.append("password_hash = %s")
        params.append(new_password_hash)
    params.append(account_id)
    cur.execute(f"UPDATE accounts SET {', '.join(sets)} WHERE account_id = %s", tuple(params))
    return get_account_by_id(cur, account_id)


def delete_account_admin(cur: DictCursor, account_id: int) -> bool:
    cur.execute(
        "UPDATE recommendation_requests SET base_plan_id = NULL WHERE account_id = %s",
        (account_id,),
    )
    cur.execute(
        "UPDATE plans SET previous_plan_id = NULL WHERE account_id = %s",
        (account_id,),
    )
    cur.execute("DELETE FROM plans WHERE account_id = %s", (account_id,))
    cur.execute("DELETE FROM recommendation_requests WHERE account_id = %s", (account_id,))
    cur.execute("DELETE FROM accounts WHERE account_id = %s", (account_id,))
    return cur.rowcount > 0
