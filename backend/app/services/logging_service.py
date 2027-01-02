from datetime import date, datetime, timezone
import sqlite3
import threading
import pymysql
from fastapi import HTTPException

from app.core.calendar import local_today
from app.core.database import db_connection, db_transaction
from app.repositories import health_repo, log_repo, plan_repo, profile_repo
from app.schemas.logging import FoodLogBatchDeleteRequest, FoodLogCreateRequest, WorkoutLogCreateRequest

_REAL_DB_TRANSACTION = db_transaction
_WORKOUT_GUARD_LOCK = threading.Lock()
_WORKOUT_GUARD_VERIFIED = False
_EXPECTED_WORKOUT_UNIQUE_COLUMNS = (
    "account_id",
    "workout_date",
    "planned_session_key",
    "active_session_guard",
)
_ALLOWED_GUARD_EXPRESSIONS = frozenset(
    {
        "if(((deleted_atisnull)and(planned_session_keyisnotnull)),1,null)",
        "if(((planned_session_keyisnotnull)and(deleted_atisnull)),1,null)",
        "if((deleted_atisnull)and(planned_session_keyisnotnull),1,null)",
        "if((planned_session_keyisnotnull)and(deleted_atisnull),1,null)",
        "if(deleted_atisnullandplanned_session_keyisnotnull,1,null)",
        "if(planned_session_keyisnotnullanddeleted_atisnull,1,null)",
        "casewhen((deleted_atisnull)and(planned_session_keyisnotnull))then1elsenullend",
        "casewhen((planned_session_keyisnotnull)and(deleted_atisnull))then1elsenullend",
    }
)


def _normalize_sql_expr(expr: str | None) -> str:
    if not expr:
        return ""
    return "".join(ch for ch in expr.lower().replace("`", "") if not ch.isspace())


def _is_valid_active_session_guard_column(col_row: dict | None) -> bool:
    if not col_row:
        return False
    extra = str(col_row.get("EXTRA") or col_row.get("extra") or "").upper()
    if "GENERATED" not in extra:
        return False
    expr = col_row.get("GENERATION_EXPRESSION")
    if expr is None:
        expr = col_row.get("generation_expression")
    return _normalize_sql_expr(str(expr or "")) in _ALLOWED_GUARD_EXPRESSIONS


def _is_valid_active_unique_index(stat_rows: list[dict]) -> bool:
    if len(stat_rows) != len(_EXPECTED_WORKOUT_UNIQUE_COLUMNS):
        return False
    ordered = sorted(
        stat_rows,
        key=lambda r: int(r.get("SEQ_IN_INDEX") or r.get("seq_in_index") or 0),
    )
    for idx, row in enumerate(ordered, start=1):
        seq = int(row.get("SEQ_IN_INDEX") or row.get("seq_in_index") or 0)
        non_unique = row.get("NON_UNIQUE")
        if non_unique is None:
            non_unique = row.get("non_unique")
        if non_unique is None or int(non_unique) != 0:
            return False
        col_name = str(row.get("COLUMN_NAME") or row.get("column_name") or "").lower()
        if seq != idx or col_name != _EXPECTED_WORKOUT_UNIQUE_COLUMNS[idx - 1]:
            return False
    return True


def _raise_workout_conflict(reason: str, message: str) -> None:
    raise HTTPException(
        status_code=409,
        detail={
            "code": "WORKOUT_LOG_CONFLICT",
            "reason": reason,
            "message": message,
        },
    )


def _verify_workout_active_unique_guard_ready() -> None:
    """Read-only structural check for active_session_guard and uq_workout_logs_active_planned.

    Verifies:
      1. Column active_session_guard exists and is a GENERATED column enforcing
         deleted_at IS NULL AND planned_session_key IS NOT NULL -> 1 ELSE NULL.
      2. Index uq_workout_logs_active_planned exists with NON_UNIQUE = 0.
      3. Index columns match exact order:
         (account_id, workout_date, planned_session_key, active_session_guard).

    Never executes ALTER TABLE on the write path. Raises HTTP 503 with manual guidance if invalid.
    """
    global _WORKOUT_GUARD_VERIFIED
    if _WORKOUT_GUARD_VERIFIED or db_transaction is not _REAL_DB_TRANSACTION:
        return
    with _WORKOUT_GUARD_LOCK:
        if _WORKOUT_GUARD_VERIFIED or db_transaction is not _REAL_DB_TRANSACTION:
            return
        with db_connection() as cur:
            cur.execute(
                """
                SELECT COLUMN_NAME, COLUMN_TYPE, EXTRA, GENERATION_EXPRESSION
                FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE()
                  AND TABLE_NAME = 'workout_logs'
                  AND COLUMN_NAME = 'active_session_guard'
                """
            )
            col_row = cur.fetchone()
            cur.execute(
                """
                SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME
                FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = DATABASE()
                  AND TABLE_NAME = 'workout_logs'
                  AND INDEX_NAME = 'uq_workout_logs_active_planned'
                ORDER BY SEQ_IN_INDEX
                """
            )
            stat_rows = list(cur.fetchall() or [])
        if not _is_valid_active_session_guard_column(col_row):
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "WORKOUT_SCHEMA_MIGRATION_REQUIRED",
                    "message": (
                        "Cột bảo vệ active_session_guard trên bảng workout_logs chưa tồn tại "
                        "hoặc sai biểu thức sinh (cần GENERATED enforcing deleted_at IS NULL "
                        "AND planned_session_key IS NOT NULL). Hãy rà soát dữ liệu và kiểm tra "
                        "thủ công trước khi chạy backend/sql/05_workout_log_active_unique.sql."
                    ),
                },
            )
        if not _is_valid_active_unique_index(stat_rows):
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "WORKOUT_SCHEMA_MIGRATION_REQUIRED",
                    "message": (
                        "Chỉ mục uq_workout_logs_active_planned chưa tồn tại, không phải UNIQUE "
                        "(NON_UNIQUE=0), hoặc sai danh sách/thứ tự cột "
                        "(cần account_id, workout_date, planned_session_key, active_session_guard). "
                        "Hãy rà soát bản ghi trùng và sửa chỉ mục thủ công theo "
                        "backend/sql/05_workout_log_active_unique.sql trước khi lưu."
                    ),
                },
            )
        _WORKOUT_GUARD_VERIFIED = True


def aggregate_daily_nutrition(items: list[dict]) -> dict:
    """
    Tổng hợp dinh dưỡng từ danh sách món thực tế.
    QUY TẮC BÁO CÁO (Mục 3.5.3b & 5.2.2):
    - Không bao giờ tự chuyển giá trị NULL (None) thành 0.
    - Nếu có ít nhất 1 món thiếu trường năng lượng/macro -> đánh dấu has_unknown_nutrition = True.
    - Nếu có ít nhất 1 món thiếu fiber_total_g -> đánh dấu all_fiber_known = False.
    """
    total_kcal = 0.0
    total_protein = 0.0
    total_carbs = 0.0
    total_fat = 0.0
    total_sodium = 0.0
    verified_fiber_min = 0.0
    has_unknown_nutrition = False
    all_fiber_known = True

    for item in items:
        kcal = item.get("energy_kcal")
        protein = item.get("protein_g")
        carbs = item.get("carbohydrate_g")
        fat = item.get("fat_g")
        sodium = item.get("sodium_mg")
        fiber_total = item.get("fiber_total_g")
        fiber_min = item.get("fiber_verified_min_g")

        if kcal is None or protein is None or carbs is None or fat is None:
            has_unknown_nutrition = True
        if kcal is not None:
            total_kcal += float(kcal)
        if protein is not None:
            total_protein += float(protein)
        if carbs is not None:
            total_carbs += float(carbs)
        if fat is not None:
            total_fat += float(fat)

        if sodium is not None:
            total_sodium += float(sodium)

        if fiber_total is None:
            all_fiber_known = False
        if fiber_min is not None:
            verified_fiber_min += float(fiber_min)
        elif fiber_total is not None:
            verified_fiber_min += float(fiber_total)

    return {
        "energy_kcal": round(total_kcal, 2),
        "protein_g": round(total_protein, 2),
        "carbohydrate_g": round(total_carbs, 2),
        "fat_g": round(total_fat, 2),
        "sodium_mg": round(total_sodium, 2),
        "fiber_verified_min_g": round(verified_fiber_min, 2),
        "has_unknown_nutrition": has_unknown_nutrition,
        "all_fiber_known": all_fiber_known,
    }


def _is_valid_workout_set(s) -> bool:
    return bool(
        (s.reps is not None and s.reps > 0)
        or (s.duration_seconds is not None and s.duration_seconds > 0)
        or (s.weight_kg is not None and s.weight_kg > 0)
    )


def _has_savable_workout_details(req: WorkoutLogCreateRequest) -> bool:
    if req.recording_mode != "detailed" or req.result == "skipped":
        return False
    return any(any(_is_valid_workout_set(s) for s in ex.sets) for ex in req.exercises)


def _check_log_date(day: date) -> None:
    if day > local_today():
        raise HTTPException(422, "Chỉ có thể ghi nhật ký cho hôm nay hoặc các ngày trước.")


def delete_food_logs(account_id: int, req: FoodLogBatchDeleteRequest) -> dict:
    ids = set(req.food_log_ids)
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        active = log_repo.active_food_logs(cur, account_id, req.eaten_date)
        if not ids.issubset(active) or (req.clear_day and ids != set(active)):
            raise HTTPException(409, "Nhật ký đã thay đổi. Hãy kiểm tra lại trước khi xóa.")
        count = log_repo.soft_delete_food_logs_by_ids(cur, account_id, req.eaten_date, sorted(ids))
        if count != len(ids):
            raise HTTPException(409, "Chưa xóa được nhóm bữa ăn. Vui lòng thử lại.")
    return {"withdrawn": count}


def create_food_log(account_id: int, req: FoodLogCreateRequest) -> dict:
    _check_log_date(req.eaten_date)
    meal_key = (req.planned_meal_key or "").strip() or None
    planned = bool(meal_key or req.planned_meal_id is not None)
    if planned and req.result == "logged":
        if not req.items or not 10 <= sum(item.quantity_g for item in req.items) <= 2000:
            raise HTTPException(422, "Khối lượng bữa theo thực đơn phải từ 10 đến 2.000 g.")
    if req.extra_for_log_ids and (not planned or req.result != "logged" or req.replace_food_log_ids):
        raise HTTPException(400, "Yêu cầu ghi ăn thêm không hợp lệ.")
    eaten_at = req.eaten_at or datetime.now(timezone.utc).replace(tzinfo=None)
    if any(int(i) <= 0 for i in req.replace_food_log_ids):
        raise HTTPException(
            status_code=400,
            detail="Danh sách mã bữa ăn cần thay thế không hợp lệ.",
        )
    replace_ids = list(dict.fromkeys(int(i) for i in req.replace_food_log_ids))
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        if req.planned_meal_id is not None:
            resolved = log_repo.resolve_meal_key(cur, account_id, req.eaten_date, req.planned_meal_id)
            if not resolved or (meal_key and resolved != meal_key):
                raise HTTPException(400, "Bữa ăn không khớp với ngày ghi nhật ký.")
            meal_key = resolved
        if meal_key:
            active = log_repo.active_food_logs(cur, account_id, req.eaten_date)
            matching = {i for i, key in active.items() if key and key.casefold() == meal_key.casefold()}
            extra = set(req.extra_for_log_ids)
            if extra:
                if not extra.issubset(active) or not matching.issubset(extra):
                    raise HTTPException(409, "Bữa ăn đã thay đổi. Hãy kiểm tra trước khi ghi ăn thêm.")
            elif matching and matching.isdisjoint(replace_ids):
                raise HTTPException(409, "Bữa này đã được ghi. Hãy kiểm tra nhật ký trước khi ghi thêm.")
        if replace_ids:
            states = log_repo.find_food_logs_state_on_date(
                cur, account_id, req.eaten_date, replace_ids
            )
            if any(fid not in states for fid in replace_ids):
                raise HTTPException(
                    status_code=404,
                    detail="Không tìm thấy bản ghi bữa ăn cần thay thế trong ngày này.",
                )
            if any(states[fid] is not None for fid in replace_ids):
                raise HTTPException(
                    status_code=409,
                    detail="Một số bản ghi bữa ăn đã thay đổi hoặc bị xóa ở phiên khác. Vui lòng tải lại nhật ký.",
                )
            deleted_count = log_repo.soft_delete_food_logs_by_ids(
                cur, account_id, req.eaten_date, replace_ids
            )
            if deleted_count != len(replace_ids):
                raise HTTPException(
                    status_code=409,
                    detail="Dữ liệu bữa ăn vừa thay đổi đồng thời. Vui lòng tải lại nhật ký và thử lại.",
                )
        food_log_id = log_repo.insert_food_log(
            cur,
            account_id,
            {
                "planned_meal_id": req.planned_meal_id,
                "planned_meal_key": meal_key,
                "eaten_date": req.eaten_date,
                "eaten_at": eaten_at,
                "result": req.result,
                "note": req.note,
            },
        )
        if req.result == "logged":
            for idx, item in enumerate(req.items, start=1):
                log_repo.insert_food_log_item(cur, food_log_id, idx, item.model_dump())

        logs = log_repo.list_food_logs(cur, account_id, req.eaten_date)
    all_items = [item for log in logs if log["result"] == "logged" for item in log["items"]]
    return {
        "food_log_id": food_log_id,
        "summary": aggregate_daily_nutrition(all_items),
        "logs": logs,
    }


def list_food_logs(account_id: int, eaten_date: date | None = None) -> dict:
    with db_connection() as cur:
        logs = log_repo.list_food_logs(cur, account_id, eaten_date)
    all_items = [item for log in logs if log["result"] == "logged" for item in log["items"]]
    return {
        "summary": aggregate_daily_nutrition(all_items),
        "logs": logs,
    }


def withdraw_food_log(account_id: int, food_log_id: int, eaten_date: date) -> dict:
    with db_transaction() as cur:
        health_repo.lock_owner(cur, account_id)
        affected = log_repo.withdraw_food_log(cur, account_id, food_log_id, eaten_date)
        if affected == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhật ký ăn uống.")
    return {"withdrawn": True, "food_log_id": food_log_id}


def _validate_detailed_sets(req: WorkoutLogCreateRequest) -> None:
    for exercise in req.exercises:
        seen: set[int] = set()
        for entry in exercise.sets:
            if entry.set_order in seen:
                raise HTTPException(
                    status_code=422,
                    detail="Các hiệp trong cùng một bài tập phải có số thứ tự khác nhau.",
                )
            seen.add(entry.set_order)
            if entry.outcome != "skipped" and not _is_valid_workout_set(entry):
                raise HTTPException(
                    status_code=422,
                    detail="Mỗi hiệp đã tập cần số lần, thời gian hoặc mức tạ lớn hơn 0.",
                )


def create_workout_log(account_id: int, req: WorkoutLogCreateRequest) -> dict:
    _check_log_date(req.workout_date)
    if req.planned_session_key:
        _verify_workout_active_unique_guard_ready()
    if req.write_mode == "update_existing" and (
        not req.planned_session_key
        or req.expected_workout_log_id is None
        or req.expected_row_version is None
    ):
        raise HTTPException(
            status_code=400,
            detail="Cập nhật bản ghi hiện có cần đầy đủ mã buổi, mã bản ghi và phiên bản dự kiến.",
        )

    has_expected = (
        req.expected_workout_log_id is not None or req.expected_row_version is not None
    )

    existing = None
    try:
        with db_transaction() as cur:
            if req.planned_session_key:
                existing = log_repo.find_existing_planned_workout_log(
                    cur, account_id, req.workout_date, req.planned_session_key
                )
                if req.write_mode == "create_only":
                    if existing is not None:
                        _raise_workout_conflict(
                            "already_exists",
                            "Buổi tập ngày này đã có bản ghi ở phiên khác. Hãy xem bản mới trước khi quyết định.",
                        )
                elif req.write_mode == "update_existing" or has_expected:
                    if existing is None:
                        _raise_workout_conflict(
                            "deleted_or_replaced",
                            "Bản ghi buổi tập đã bị xóa ở phiên khác. Vui lòng xác nhận trước khi tạo lại.",
                        )
                    if (
                        req.expected_workout_log_id is not None
                        and int(existing["workout_log_id"]) != req.expected_workout_log_id
                    ):
                        _raise_workout_conflict(
                            "deleted_or_replaced",
                            "Bản ghi buổi tập đã được thay thế ở phiên khác. Hãy tải bản mới để đối chiếu.",
                        )
                    current_version = int(existing.get("row_version") or 1)
                    if (
                        req.expected_row_version is not None
                        and current_version != req.expected_row_version
                    ):
                        _raise_workout_conflict(
                            "version_mismatch",
                            "Bản ghi buổi tập vừa được cập nhật ở phiên khác. Hãy tải bản mới để đối chiếu.",
                        )
                    target_id = int(existing["workout_log_id"])
                    target_version = (
                        req.expected_row_version
                        if req.expected_row_version is not None
                        else current_version
                    )
                    existing_has_details = bool(
                        existing.get("recording_mode") == "detailed"
                        and int(existing.get("exercise_count") or 0) > 0
                    )
                    incoming_without_details = not _has_savable_workout_details(req)
                    if existing_has_details and incoming_without_details:
                        if req.on_existing_detailed == "update_status":
                            affected = log_repo.update_workout_log_result(
                                cur,
                                account_id,
                                target_id,
                                req.result,
                                workout_date=req.workout_date,
                                planned_session_key=req.planned_session_key,
                                expected_row_version=target_version,
                            )
                            if affected != 1:
                                _raise_workout_conflict(
                                    "version_mismatch",
                                    "Không thể cập nhật trạng thái vì bản ghi đã thay đổi ở phiên khác. Hãy tải bản mới để đối chiếu.",
                                )
                            logs = log_repo.list_workout_logs(cur, account_id)
                            day_logs = log_repo.list_workout_logs(
                                cur, account_id, workout_date=req.workout_date
                            )
                            return {
                                "workout_log_id": target_id,
                                "logs": logs,
                                "day_logs": day_logs,
                                "preserved_detailed": True,
                            }
                        _raise_workout_conflict(
                            "detailed_protected",
                            "Buổi tập ngày này đã có chi tiết từng hiệp. Hãy xác nhận chỉ cập nhật trạng thái để giữ nguyên các hiệp hoặc chỉnh sửa bản ghi chi tiết hợp lệ.",
                        )
                    affected = log_repo.soft_delete_planned_workout_log_exact(
                        cur,
                        account_id,
                        req.workout_date,
                        req.planned_session_key,
                        target_id,
                        target_version,
                    )
                    if affected != 1:
                        _raise_workout_conflict(
                            "version_mismatch",
                            "Bản ghi buổi tập vừa bị thay đổi đồng thời ở phiên khác. Hãy tải bản mới để đối chiếu.",
                        )
                elif existing is not None:
                    # Backward-compatible upsert: still bind update/delete to the exact row version just read
                    target_id = int(existing["workout_log_id"])
                    target_version = int(existing.get("row_version") or 1)
                    existing_has_details = bool(
                        existing.get("recording_mode") == "detailed"
                        and int(existing.get("exercise_count") or 0) > 0
                    )
                    incoming_without_details = not _has_savable_workout_details(req)
                    if existing_has_details and incoming_without_details:
                        if req.on_existing_detailed == "update_status":
                            affected = log_repo.update_workout_log_result(
                                cur,
                                account_id,
                                target_id,
                                req.result,
                                workout_date=req.workout_date,
                                planned_session_key=req.planned_session_key,
                                expected_row_version=target_version,
                            )
                            if affected != 1:
                                _raise_workout_conflict(
                                    "version_mismatch",
                                    "Không thể cập nhật trạng thái vì bản ghi đã thay đổi ở phiên khác. Hãy tải bản mới để đối chiếu.",
                                )
                            logs = log_repo.list_workout_logs(cur, account_id)
                            day_logs = log_repo.list_workout_logs(
                                cur, account_id, workout_date=req.workout_date
                            )
                            return {
                                "workout_log_id": target_id,
                                "logs": logs,
                                "day_logs": day_logs,
                                "preserved_detailed": True,
                            }
                        _raise_workout_conflict(
                            "detailed_protected",
                            "Buổi tập ngày này đã có chi tiết từng hiệp. Hãy xác nhận chỉ cập nhật trạng thái để giữ nguyên các hiệp hoặc chỉnh sửa bản ghi chi tiết hợp lệ.",
                        )
                    affected = log_repo.soft_delete_planned_workout_log_exact(
                        cur,
                        account_id,
                        req.workout_date,
                        req.planned_session_key,
                        target_id,
                        target_version,
                    )
                    if affected != 1:
                        _raise_workout_conflict(
                            "version_mismatch",
                            "Bản ghi buổi tập vừa bị thay đổi đồng thời ở phiên khác. Hãy tải bản mới để đối chiếu.",
                        )

            # Preserve the conflict/status-only paths above. Any rejected replacement
            # rolls back the previous row's soft deletion in this same transaction.
            if req.recording_mode == "detailed" and req.result != "skipped":
                _validate_detailed_sets(req)
            workout_log_id = log_repo.insert_workout_log(
                cur,
                account_id,
                {
                    "planned_session_id": req.planned_session_id,
                    "planned_session_key": req.planned_session_key,
                    "workout_date": req.workout_date,
                    "result": req.result,
                    "recording_mode": req.recording_mode,
                    "actual_duration_seconds": (
                        req.actual_duration_seconds if "actual_duration_seconds" in req.model_fields_set
                        else (existing or {}).get("actual_duration_seconds")
                    ),
                    "note": req.note,
                },
            )
            # Quick mode records only session outcome; never fabricates unverified set/rep rows
            if req.recording_mode == "detailed" and req.result != "skipped":
                for idx, ex in enumerate(req.exercises, start=1):
                    ex_id = log_repo.insert_workout_exercise(
                        cur, workout_log_id, idx, ex.model_dump()
                    )
                    for s in ex.sets:
                        log_repo.insert_workout_set(cur, ex_id, s.model_dump())

            logs = log_repo.list_workout_logs(cur, account_id)
            day_logs = log_repo.list_workout_logs(cur, account_id, workout_date=req.workout_date)
    except pymysql.err.IntegrityError as exc:
        err_msg = str(exc.args[1]) if len(exc.args) > 1 else str(exc)
        if exc.args and exc.args[0] == 1062 and "uq_workout_logs_active_planned" in err_msg:
            _raise_workout_conflict(
                "already_exists",
                "Buổi tập ngày này vừa được lưu đồng thời ở phiên khác. Hãy xem bản mới trước khi quyết định.",
            )
        raise
    except sqlite3.IntegrityError:
        _raise_workout_conflict(
            "already_exists",
            "Buổi tập ngày này vừa được lưu đồng thời ở phiên khác. Hãy xem bản mới trước khi quyết định.",
        )

    return {"workout_log_id": workout_log_id, "logs": logs, "day_logs": day_logs}


def list_workout_logs(
    account_id: int,
    workout_date: date | None = None,
    planned_session_key: str | None = None,
) -> list[dict]:
    with db_connection() as cur:
        return log_repo.list_workout_logs(
            cur,
            account_id,
            workout_date=workout_date,
            planned_session_key=planned_session_key,
        )


def save_duration(account_id, workout_log_id, request):
    seconds = request.minutes * 60 if request.minutes is not None else None
    with db_transaction() as cur:
        cur.execute("""
            UPDATE workout_logs SET actual_duration_seconds=%s, row_version=row_version+1
            WHERE workout_log_id=%s AND account_id=%s AND row_version=%s
              AND result IN ('completed', 'partial') AND deleted_at IS NULL AND workout_date <= %s
        """, (seconds, workout_log_id, account_id, request.expected_row_version, local_today()))
        if cur.rowcount != 1:
            raise HTTPException(409, "Buổi tập đã thay đổi. Hãy tải lại bản ghi trước khi lưu thời lượng.")
    return {"actual_duration_seconds": seconds, "row_version": request.expected_row_version + 1}


def withdraw_workout_log(account_id: int, workout_log_id: int) -> dict:
    with db_transaction() as cur:
        affected = log_repo.withdraw_workout_log(cur, account_id, workout_log_id)
        if affected == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhật ký tập luyện.")
    return {"withdrawn": True, "workout_log_id": workout_log_id}


def get_progress_summary(account_id: int) -> dict:
    today = local_today()
    with db_connection() as cur:
        measurements = profile_repo.list_measurements(cur, account_id)
        goals = profile_repo.list_goals(cur, account_id)
        plans = plan_repo.list_plans(cur, account_id)
        food_logs = log_repo.list_food_logs(cur, account_id, today)
        workout_logs = log_repo.list_workout_logs(cur, account_id)

    all_food_items = [i for l in food_logs if l["result"] == "logged" for i in l["items"]]
    return {
        "today": str(today),
        "measurements": measurements,
        "active_goals": [g for g in goals if g["status"] == "active"],
        "current_plans": [p for p in plans if p["is_current"]],
        "today_nutrition_summary": aggregate_daily_nutrition(all_food_items),
        "recent_workout_logs_count": len(workout_logs),
    }
