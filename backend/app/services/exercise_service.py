import hmac
import unicodedata
from uuid import uuid4

import httpx
from fastapi import HTTPException
from pydantic import TypeAdapter, ValidationError
from pymysql.err import IntegrityError

from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
from app.repositories import exercise_repo as repo
from app.schemas.exercises import OPTIONS, CatalogRow, ExerciseInput, ExerciseUpdate, catalog_bytes, catalog_version


def _bootstrap():
    # The deployed CSV can contain local edits. Import only once, in its original order.
    with db_connection() as cur:
        if repo.initialized(cur):
            return
    settings = get_settings()
    try:
        res = httpx.get(f"{settings.workout_ai_base_url}/catalog", timeout=settings.AI_TIMEOUT_SECONDS)
        res.raise_for_status()
        seed = TypeAdapter(list[CatalogRow]).validate_json(res.content)
    except (httpx.HTTPError, ValidationError) as exc:
        raise HTTPException(503, "Chưa nhập được danh mục. Kiểm tra dịch vụ Workout AI rồi thử lại.") from exc
    if not seed:
        raise HTTPException(503, "Danh mục Workout AI đang trống.")
    try:
        with db_transaction() as cur:
            repo.insert(cur, seed)
    except IntegrityError as exc:
        # Another admin may have finished the initial import concurrently.
        with db_connection() as cur:
            if not repo.initialized(cur):
                raise HTTPException(409, "Danh mục nguồn có tên hoặc mã bài tập trùng nhau.") from exc


def _active(rows):
    return [CatalogRow(**{k: r[k] for k in CatalogRow.model_fields}) for r in rows if r["is_active"]]


def _status(active, publish=False):
    settings = get_settings()
    url = settings.workout_ai_base_url
    timeout = settings.AI_TIMEOUT_SECONDS
    try:
        if publish:
            key = settings.WORKOUT_USER_SECRET.encode()
            if not key:
                return "Chưa cấu hình khóa đồng bộ Workout AI."
            signature = hmac.new(key, catalog_bytes(active), "sha256").hexdigest()
            res = httpx.put(f"{url}/catalog", json=[r.model_dump() for r in active],
                            headers={"X-Catalog-Signature": signature}, timeout=timeout)
            if res.status_code == 403:
                return "Kiểm tra WORKOUT_USER_SECRET trên backend và Workout AI."
        else:
            res = httpx.get(f"{url}/health", timeout=min(timeout, 3))
        res.raise_for_status()
        if res.json().get("catalog_version") != catalog_version(active):
            return "Danh mục trên Workout AI khác với MySQL. Hãy đồng bộ lại."
    except (httpx.HTTPError, ValueError):
        return "Chưa xác nhận được đồng bộ. Kiểm tra Workout AI rồi thử lại."
    return None


def _search_text(value):
    return "".join(c for c in unicodedata.normalize("NFD", value.casefold().replace("đ", "d"))
                   if not unicodedata.combining(c))


def list_exercises(search=""):
    _bootstrap()
    with db_connection() as cur:
        rows = repo.catalog(cur)
        stats = repo.feedback(cur)
    warning = _status(_active(rows))
    term = _search_text(search.strip())
    if term:
        rows = [r for r in rows if term in _search_text(" ".join((r["exercise_id"], r["name"], r["name_vi"])))]
    return {"items": [dict(row, feedback=stats.get(row["exercise_id"])) for row in rows],
            "options": OPTIONS, "sync_warning": warning}


def sync_catalog():
    _bootstrap()
    # Serialize publishes so an older request cannot overwrite a newer snapshot.
    with db_transaction() as cur:
        active = _active(repo.catalog(cur, lock=True))
        return {"sync_warning": _status(active, publish=True), "active_count": len(active)}


def save_exercise(item: ExerciseInput | ExerciseUpdate, exercise_id: str | None = None):
    _bootstrap()
    try:
        with db_transaction() as cur:
            if exercise_id is None:
                exercise_id = f"admin_{uuid4().hex}"
                repo.insert(cur, [CatalogRow(exercise_id=exercise_id, **item.model_dump())])
            else:
                rows = repo.catalog(cur, lock=True)
                if not any(r["exercise_id"] == exercise_id for r in rows):
                    raise HTTPException(404, "Không tìm thấy bài tập.")
                if not item.is_active and not any(r["is_active"] and r["exercise_id"] != exercise_id for r in rows):
                    raise HTTPException(409, "Cần giữ ít nhất một bài tập đang hoạt động.")
                if not repo.update(cur, exercise_id, item):
                    raise HTTPException(409, "Bài tập đã thay đổi. Hãy tải lại trước khi sửa.")
    except IntegrityError as exc:
        raise HTTPException(409, "Tên gốc đã có trong danh mục.") from exc
    # Commit edits even when Workout AI is offline. A later sync publishes the latest state.
    return {"exercise_id": exercise_id, **sync_catalog()}
