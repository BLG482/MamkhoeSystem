from datetime import datetime
from typing import Optional
from pymysql.cursors import DictCursor


def get_account_by_email(cur: DictCursor, email: str) -> Optional[dict]:
    cur.execute("SELECT * FROM accounts WHERE email = %s", (email,))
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


def list_accounts_admin(cur: DictCursor, search: Optional[str] = None) -> list[dict]:
    if search:
        like = f"%{search.strip()}%"
        cur.execute(
            """
            SELECT account_id, display_name, email, role, email_verified_at, locked_at, lock_reason, created_at
            FROM accounts
            WHERE email LIKE %s OR display_name LIKE %s
            ORDER BY created_at DESC
            """,
            (like, like),
        )
    else:
        cur.execute(
            """
            SELECT account_id, display_name, email, role, email_verified_at, locked_at, lock_reason, created_at
            FROM accounts
            ORDER BY created_at DESC
            """
        )
    return list(cur.fetchall())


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
