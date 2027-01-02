import json
from datetime import datetime

from pymysql.cursors import DictCursor


def ensure_otp_limits(cur: DictCursor) -> None:
    cur.execute("""
        CREATE TABLE IF NOT EXISTS otp_limits (
            email_key CHAR(64) CHARACTER SET ascii NOT NULL,
            purpose VARCHAR(30) NOT NULL,
            sent_times JSON NOT NULL,
            locked_until DATETIME(6) NULL,
            updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
                ON UPDATE CURRENT_TIMESTAMP(6),
            PRIMARY KEY (email_key, purpose),
            INDEX ix_otp_updated (updated_at)
        ) ENGINE=InnoDB
    """)


def purge_expired(cur: DictCursor) -> None:
    cur.execute("DELETE FROM otp_limits WHERE updated_at < NOW(6) - INTERVAL 1 DAY LIMIT 500")


def lock_limits(cur: DictCursor, key: str, purpose: str) -> tuple[list[datetime], datetime | None]:
    # Serialize even the very first request, before locking the account.
    cur.execute("""
        INSERT INTO otp_limits (email_key, purpose, sent_times)
        VALUES (%s, %s, JSON_ARRAY())
        ON DUPLICATE KEY UPDATE email_key = email_key
    """, (key, purpose))
    cur.execute("""
        SELECT sent_times, locked_until FROM otp_limits
        WHERE email_key = %s AND purpose = %s FOR UPDATE
    """, (key, purpose))
    row = cur.fetchone()
    return [datetime.fromisoformat(t) for t in json.loads(row["sent_times"])], row["locked_until"]


def record_send(cur: DictCursor, key: str, purpose: str, sent: list[datetime]) -> None:
    cur.execute("""
        UPDATE otp_limits SET sent_times = %s, locked_until = NULL
        WHERE email_key = %s AND purpose = %s
    """, (json.dumps([t.isoformat() for t in sent]), key, purpose))


def lock_otp(cur: DictCursor, key: str, purpose: str, until: datetime) -> None:
    cur.execute("""
        UPDATE otp_limits SET locked_until = %s WHERE email_key = %s AND purpose = %s
    """, (until, key, purpose))
