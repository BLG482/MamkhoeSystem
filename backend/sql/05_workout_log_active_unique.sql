-- Migration A.1-10 / A.2-20: Đảm bảo mỗi (account_id, workout_date, planned_session_key)
-- chỉ có tối đa 1 bản ghi đang hoạt động (deleted_at IS NULL).
-- Giữ nguyên lịch sử xóa mềm (deleted_at IS NOT NULL) và buổi tập tự do (planned_session_key IS NULL).
--
-- CÁCH CHẠY AN TOÀN TRÊN MYSQL 8.0 (IDEMPOTENT):
--   mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" < backend/sql/05_workout_log_active_unique.sql
--
-- NẾU PHÁT HIỆN BẢN GHI TRÙNG ĐANG HOẠT ĐỘNG:
--   Migration sẽ in danh sách nhóm trùng + workout_log_ids và dừng lại bằng SQLSTATE 45000
--   TRƯỚC khi thực hiện bất kỳ lệnh ALTER TABLE nào. Không tự xóa, gộp hay chọn bản thắng.
--   Sau khi người vận hành đối chiếu và xử lý trùng (ví dụ đánh dấu deleted_at cho bản dư),
--   chạy lại đúng lệnh trên để hoàn tất nâng cấp.

DROP PROCEDURE IF EXISTS _mk_migrate_workout_logs_unique;

DELIMITER $$
CREATE PROCEDURE _mk_migrate_workout_logs_unique()
BEGIN
  DECLARE v_dup_groups INT DEFAULT 0;
  DECLARE v_sample_msg VARCHAR(128) DEFAULT '';
  DECLARE v_has_col INT DEFAULT 0;
  DECLARE v_col_extra VARCHAR(255) DEFAULT '';
  DECLARE v_col_expr TEXT;
  DECLARE v_norm_expr TEXT;
  DECLARE v_idx_rows INT DEFAULT 0;
  DECLARE v_idx_non_unique INT DEFAULT 1;
  DECLARE v_idx_cols VARCHAR(512) DEFAULT '';
  DECLARE v_err_msg VARCHAR(128) DEFAULT '';

  -- 1. Rà soát dữ liệu trùng TRƯỚC khi thay đổi cấu trúc bảng
  SELECT COUNT(*) INTO v_dup_groups
  FROM (
    SELECT account_id, workout_date, planned_session_key
    FROM workout_logs
    WHERE deleted_at IS NULL
      AND planned_session_key IS NOT NULL
    GROUP BY account_id, workout_date, planned_session_key
    HAVING COUNT(*) > 1
  ) AS dup_check;

  IF v_dup_groups > 0 THEN
    -- Trả danh sách đầy đủ các nhóm trùng và ID để người vận hành đối chiếu
    SELECT
      account_id,
      workout_date,
      planned_session_key,
      COUNT(*) AS duplicate_count,
      GROUP_CONCAT(workout_log_id ORDER BY workout_log_id SEPARATOR ',') AS workout_log_ids
    FROM workout_logs
    WHERE deleted_at IS NULL
      AND planned_session_key IS NOT NULL
    GROUP BY account_id, workout_date, planned_session_key
    HAVING COUNT(*) > 1
    ORDER BY account_id, workout_date, planned_session_key;

    SELECT LEFT(
      CONCAT(
        'MIGRATION_BLOCKED_DUPLICATES: ',
        v_dup_groups,
        ' nhom trung. Mau acc=',
        account_id,
        ' date=',
        workout_date,
        ' ids=',
        GROUP_CONCAT(workout_log_id ORDER BY workout_log_id SEPARATOR ',')
      ),
      128
    ) INTO v_sample_msg
    FROM workout_logs
    WHERE deleted_at IS NULL
      AND planned_session_key IS NOT NULL
    GROUP BY account_id, workout_date, planned_session_key
    HAVING COUNT(*) > 1
    ORDER BY account_id, workout_date, planned_session_key
    LIMIT 1;

    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_sample_msg;
  END IF;

  -- 2. Thêm hoặc kiểm tra chặt cột sinh active_session_guard
  SELECT COUNT(*) INTO v_has_col
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'workout_logs'
    AND COLUMN_NAME = 'active_session_guard';

  IF v_has_col = 0 THEN
    ALTER TABLE workout_logs
      ADD COLUMN active_session_guard TINYINT GENERATED ALWAYS AS (
        IF(deleted_at IS NULL AND planned_session_key IS NOT NULL, 1, NULL)
      ) STORED AFTER deleted_at;
  ELSE
    SELECT EXTRA, GENERATION_EXPRESSION
      INTO v_col_extra, v_col_expr
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'workout_logs'
      AND COLUMN_NAME = 'active_session_guard'
    LIMIT 1;

    SET v_norm_expr = REPLACE(LOWER(REPLACE(COALESCE(v_col_expr, ''), '`', '')), ' ', '');
    IF UPPER(COALESCE(v_col_extra, '')) NOT LIKE '%GENERATED%'
       OR v_norm_expr NOT IN (
         'if(((deleted_atisnull)and(planned_session_keyisnotnull)),1,null)',
         'if(((planned_session_keyisnotnull)and(deleted_atisnull)),1,null)',
         'if((deleted_atisnull)and(planned_session_keyisnotnull),1,null)',
         'if((planned_session_keyisnotnull)and(deleted_atisnull),1,null)',
         'if(deleted_atisnullandplanned_session_keyisnotnull,1,null)',
         'if(planned_session_keyisnotnullanddeleted_atisnull,1,null)',
         'casewhen((deleted_atisnull)and(planned_session_keyisnotnull))then1elsenullend',
         'casewhen((planned_session_keyisnotnull)and(deleted_atisnull))then1elsenullend'
       ) THEN
      SELECT
        COLUMN_NAME,
        COLUMN_TYPE,
        EXTRA,
        GENERATION_EXPRESSION,
        'STORED GENERATED: IF(deleted_at IS NULL AND planned_session_key IS NOT NULL, 1, NULL)' AS expected_definition
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'workout_logs'
        AND COLUMN_NAME = 'active_session_guard';

      SET v_err_msg = LEFT(
        CONCAT(
          'MIGRATION_BLOCKED_INVALID_COLUMN: active_session_guard sai dinh nghia (extra=',
          COALESCE(v_col_extra, ''),
          '). Sua thu cong.'
        ),
        128
      );
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_err_msg;
    END IF;
  END IF;

  -- 3. Thêm hoặc kiểm tra chặt UNIQUE KEY uq_workout_logs_active_planned
  SELECT
    COUNT(*),
    COALESCE(MAX(NON_UNIQUE), 1),
    COALESCE(GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ','), '')
    INTO v_idx_rows, v_idx_non_unique, v_idx_cols
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'workout_logs'
    AND INDEX_NAME = 'uq_workout_logs_active_planned';

  IF v_idx_rows = 0 THEN
    ALTER TABLE workout_logs
      ADD UNIQUE KEY uq_workout_logs_active_planned (
        account_id, workout_date, planned_session_key, active_session_guard
      );
  ELSEIF v_idx_rows <> 4
      OR v_idx_non_unique <> 0
      OR LOWER(v_idx_cols) <> 'account_id,workout_date,planned_session_key,active_session_guard' THEN
    SELECT
      'uq_workout_logs_active_planned' AS index_name,
      v_idx_non_unique AS non_unique,
      v_idx_cols AS actual_columns,
      'account_id,workout_date,planned_session_key,active_session_guard' AS expected_columns,
      'Kiem tra va sua chi muc thu cong; migration khong tu xoa chi muc hien co.' AS guidance;

    SET v_err_msg = LEFT(
      CONCAT(
        'MIGRATION_BLOCKED_INVALID_INDEX: uq_workout_logs_active_planned sai cau truc (non_unique=',
        v_idx_non_unique,
        ', cols=',
        v_idx_cols,
        '). Sua thu cong.'
      ),
      128
    );
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_err_msg;
  END IF;
END$$
DELIMITER ;

CALL _mk_migrate_workout_logs_unique();
DROP PROCEDURE IF EXISTS _mk_migrate_workout_logs_unique;
