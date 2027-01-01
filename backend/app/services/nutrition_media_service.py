from pathlib import Path

from fastapi import HTTPException
from pymysql.err import ProgrammingError

from app.core.database import db_connection, db_transaction
from app.services import media_service, recommendation_service


SCHEMA = Path(__file__).resolve().parents[2] / "sql" / "08_nutrition_meal_media.sql"


def list_media():
    with db_connection() as cur:
        try:
            cur.execute("SELECT meal_id, media_url FROM nutrition_meal_media WHERE media_url IS NOT NULL")
        except ProgrammingError as exc:
            if exc.args[0] != 1146:
                raise
            return {}
        return {str(row["meal_id"]): row["media_url"] for row in cur.fetchall()}


def _check_previous(prior, previous):
    current = prior["media_url"] if prior else None
    if (current or "") != previous:
        raise HTTPException(409, "Ảnh đã thay đổi. Hãy tải lại danh mục trước khi tiếp tục.")


def change_media(meal_id, previous, raw=None):
    if raw is not None:
        recommendation_service.nutrition_meal_catalog(meal_id)
    credentials = media_service._credentials()
    with db_connection() as cur:
        select = "SELECT media_url FROM nutrition_meal_media WHERE meal_id=%s"
        try:
            cur.execute(select, (meal_id,))
        except ProgrammingError as exc:
            if exc.args[0] != 1146:
                raise
            cur.execute(SCHEMA.read_text(encoding="utf-8"))
            cur.execute(select, (meal_id,))
        _check_previous(cur.fetchone(), previous)

    asset = media_service._upload(raw, "meal", credentials, collection="nutrition") if raw is not None else None
    try:
        with db_transaction() as cur:
            cur.execute(
                "INSERT INTO nutrition_meal_media (meal_id) VALUES (%s) "
                "ON DUPLICATE KEY UPDATE meal_id=meal_id", (meal_id,),
            )
            cur.execute(
                "SELECT media_url, public_id FROM nutrition_meal_media WHERE meal_id=%s FOR UPDATE", (meal_id,),
            )
            prior = cur.fetchone()
            _check_previous(prior, previous)
            if asset:
                cur.execute("UPDATE nutrition_meal_media SET media_url=%s, public_id=%s WHERE meal_id=%s",
                            (asset["secure_url"], asset["public_id"], meal_id))
            else:
                cur.execute("DELETE FROM nutrition_meal_media WHERE meal_id=%s", (meal_id,))
    except Exception:
        if asset:
            media_service._destroy(asset["public_id"], credentials)
        raise

    warning = None
    if prior["public_id"] and not media_service._destroy(prior["public_id"], credentials):
        warning = "Đã cập nhật trên web nhưng chưa xóa được tệp cũ khỏi Cloudinary."
    return {"url": asset["secure_url"] if asset else None, "warning": warning}
