from contextlib import contextmanager
from typing import Iterator
import pymysql
from pymysql.cursors import DictCursor
from fastapi import HTTPException, status

from app.core.config import get_settings


def _create_connection() -> pymysql.connections.Connection:
    settings = get_settings()
    try:
        return pymysql.connect(
            host=settings.MYSQL_HOST,
            port=settings.MYSQL_PORT,
            user=settings.MYSQL_USER,
            password=settings.MYSQL_PASSWORD,
            database=settings.MYSQL_DATABASE,
            charset="utf8mb4",
            cursorclass=DictCursor,
            autocommit=True,
            connect_timeout=5,
        )
    except pymysql.MySQLError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Không thể kết nối cơ sở dữ liệu MySQL ({exc}).",
        ) from exc


@contextmanager
def db_connection() -> Iterator[DictCursor]:
    """Read-only or auto-committed connection helper."""
    conn = _create_connection()
    try:
        with conn.cursor() as cursor:
            yield cursor
    finally:
        conn.close()


@contextmanager
def db_transaction() -> Iterator[DictCursor]:
    """ACID transaction helper: commits on success, rolls back on any error."""
    conn = _create_connection()
    conn.autocommit(False)
    try:
        with conn.cursor() as cursor:
            yield cursor
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
