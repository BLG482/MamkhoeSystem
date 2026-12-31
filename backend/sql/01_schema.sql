-- =============================================================================
-- MẦM KHỎE — Lược đồ cơ sở dữ liệu MySQL 8.0+ (17 bảng, InnoDB, utf8mb4)
-- Bám sát thiết kế ERD Mục 3.5 Báo cáo giữa kỳ Hệ thống đề xuất thông minh
-- =============================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS mam_khoe
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE mam_khoe;

-- -----------------------------------------------------------------------------
-- NHÓM 1: TÀI KHOẢN & PHIÊN ĐĂNG NHẬP (accounts, sessions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accounts (
  account_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  display_name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'user',
  email_verified_at DATETIME NULL,
  locked_at DATETIME NULL,
  lock_reason VARCHAR(500) NULL,
  verification_purpose VARCHAR(30) NULL,
  verification_code_hash VARCHAR(255) NULL,
  verification_expires_at DATETIME NULL,
  verification_failed_attempts INT NOT NULL DEFAULT 0,
  verification_sent_at DATETIME NULL,
  row_version INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id),
  UNIQUE KEY uq_accounts_email (email),
  CONSTRAINT chk_accounts_role CHECK (role IN ('user', 'admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  session_id CHAR(36) NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  PRIMARY KEY (session_id),
  UNIQUE KEY uq_sessions_token_hash (token_hash),
  KEY idx_sessions_account_active (account_id, revoked_at, expires_at),
  CONSTRAINT fk_sessions_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- NHÓM 2: HỒ SƠ, SỐ ĐO & MỤC TIÊU (user_profiles, body_measurements, user_goals)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_profiles (
  profile_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  date_of_birth DATE NOT NULL,
  sex_for_equation VARCHAR(16) NOT NULL,
  activity_level VARCHAR(20) NOT NULL,
  row_version INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (profile_id),
  UNIQUE KEY uq_user_profiles_account (account_id),
  CONSTRAINT chk_profiles_sex CHECK (sex_for_equation IN ('female', 'male')),
  CONSTRAINT chk_profiles_activity CHECK (activity_level IN ('inactive', 'low_active', 'active', 'very_active')),
  CONSTRAINT fk_profiles_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS body_measurements (
  measurement_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  weight_kg DECIMAL(6,2) NULL,
  height_cm DECIMAL(5,1) NULL,
  measured_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (measurement_id),
  KEY idx_measurements_account_time (account_id, measured_at),
  CONSTRAINT chk_measurements_non_empty CHECK (weight_kg IS NOT NULL OR height_cm IS NOT NULL),
  CONSTRAINT fk_measurements_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_goals (
  goal_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  domain VARCHAR(20) NOT NULL,
  goal_type VARCHAR(30) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  starting_weight_kg DECIMAL(10,2) NULL,
  target_weight_kg DECIMAL(10,2) NULL,
  target_date DATE NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at DATETIME NULL,
  note VARCHAR(500) NULL,
  row_version INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (goal_id),
  KEY idx_goals_account_domain_status (account_id, domain, status),
  CONSTRAINT chk_goals_domain CHECK (domain IN ('nutrition', 'workout')),
  CONSTRAINT chk_goals_status CHECK (status IN ('active', 'completed', 'stopped')),
  CONSTRAINT fk_goals_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- NHÓM 3: YÊU CẦU ĐỀ XUẤT & KẾ HOẠCH SNAPSHOT (6 bảng)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recommendation_requests (
  request_id CHAR(36) NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  client_request_key CHAR(36) NOT NULL,
  domain VARCHAR(20) NOT NULL,
  request_type VARCHAR(30) NOT NULL DEFAULT 'initial',
  goal_id BIGINT UNSIGNED NULL,
  base_plan_id BIGINT UNSIGNED NULL,
  target_item_key CHAR(36) NULL,
  period_start DATE NULL,
  period_end DATE NULL,
  input_snapshot JSON NOT NULL,
  goal_snapshot JSON NULL,
  target_snapshot JSON NULL,
  processor_version VARCHAR(100) NOT NULL,
  model_version VARCHAR(100) NOT NULL,
  data_version VARCHAR(100) NOT NULL DEFAULT 'v1.0',
  execution_status VARCHAR(20) NOT NULL,
  result_code VARCHAR(40) NOT NULL,
  error_message VARCHAR(1000) NULL,
  response_snapshot JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  PRIMARY KEY (request_id),
  UNIQUE KEY uq_requests_idempotency (account_id, client_request_key),
  KEY idx_requests_account_created (account_id, created_at),
  CONSTRAINT chk_requests_domain CHECK (domain IN ('nutrition', 'workout')),
  CONSTRAINT chk_requests_exec_status CHECK (
    execution_status IN ('passed', 'invalid_input', 'out_of_scope', 'infeasible', 'timeout', 'error')
  ),
  CONSTRAINT fk_requests_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE,
  CONSTRAINT fk_requests_goal FOREIGN KEY (goal_id)
    REFERENCES user_goals(goal_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS plans (
  plan_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  request_id CHAR(36) NOT NULL,
  goal_id BIGINT UNSIGNED NULL,
  plan_key CHAR(36) NOT NULL,
  revision INT NOT NULL DEFAULT 1,
  previous_plan_id BIGINT UNSIGNED NULL,
  domain VARCHAR(20) NOT NULL,
  period_start DATE NULL,
  period_end DATE NULL,
  source_program_ref VARCHAR(200) NULL,
  program_week_index INT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'preview',
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  validation_snapshot JSON NULL,
  row_version INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  applied_at DATETIME NULL,
  stopped_at DATETIME NULL,
  PRIMARY KEY (plan_id),
  KEY idx_plans_account_domain_current (account_id, domain, is_current, status),
  KEY idx_plans_key_rev (plan_key, revision),
  CONSTRAINT chk_plans_domain CHECK (domain IN ('nutrition', 'workout')),
  CONSTRAINT chk_plans_status CHECK (status IN ('preview', 'applied', 'replaced', 'stopped')),
  CONSTRAINT fk_plans_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE,
  CONSTRAINT fk_plans_request FOREIGN KEY (request_id)
    REFERENCES recommendation_requests(request_id) ON DELETE RESTRICT,
  CONSTRAINT fk_plans_goal FOREIGN KEY (goal_id)
    REFERENCES user_goals(goal_id) ON DELETE SET NULL,
  CONSTRAINT fk_plans_previous FOREIGN KEY (previous_plan_id)
    REFERENCES plans(plan_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE recommendation_requests
  ADD CONSTRAINT fk_req_base_plan FOREIGN KEY (base_plan_id)
    REFERENCES plans(plan_id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS planned_meals (
  planned_meal_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id BIGINT UNSIGNED NOT NULL,
  meal_key CHAR(36) NOT NULL,
  meal_role VARCHAR(20) NOT NULL,
  meal_name VARCHAR(200) NOT NULL,
  source_meal_ref VARCHAR(200) NULL,
  schedule_status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
  started_at DATETIME NULL,
  nutrition_snapshot JSON NULL,
  PRIMARY KEY (planned_meal_id),
  KEY idx_planned_meals_plan (plan_id, meal_key),
  CONSTRAINT fk_planned_meals_plan FOREIGN KEY (plan_id)
    REFERENCES plans(plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planned_meal_items (
  planned_meal_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  planned_meal_id BIGINT UNSIGNED NOT NULL,
  item_order INT NOT NULL,
  source_food_ref VARCHAR(200) NULL,
  food_name VARCHAR(200) NOT NULL,
  quantity_g DECIMAL(12,4) NOT NULL,
  energy_kcal DECIMAL(12,4) NULL,
  protein_g DECIMAL(12,4) NULL,
  carbohydrate_g DECIMAL(12,4) NULL,
  fat_g DECIMAL(12,4) NULL,
  sodium_mg DECIMAL(12,4) NULL,
  fiber_total_g DECIMAL(12,4) NULL,
  fiber_verified_min_g DECIMAL(12,4) NULL,
  fruit_veg_verified_min_g DECIMAL(12,4) NULL,
  source_snapshot JSON NULL,
  PRIMARY KEY (planned_meal_item_id),
  KEY idx_planned_meal_items_meal (planned_meal_id, item_order),
  CONSTRAINT fk_planned_meal_items_meal FOREIGN KEY (planned_meal_id)
    REFERENCES planned_meals(planned_meal_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planned_sessions (
  planned_session_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id BIGINT UNSIGNED NOT NULL,
  session_key CHAR(36) NOT NULL,
  session_name VARCHAR(200) NOT NULL,
  scheduled_date DATE NULL,
  session_order INT NOT NULL,
  estimated_duration_minutes DECIMAL(8,2) NULL,
  schedule_status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
  PRIMARY KEY (planned_session_id),
  KEY idx_planned_sessions_plan (plan_id, session_order),
  CONSTRAINT fk_planned_sessions_plan FOREIGN KEY (plan_id)
    REFERENCES plans(plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planned_exercises (
  planned_exercise_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  planned_session_id BIGINT UNSIGNED NOT NULL,
  exercise_key CHAR(36) NOT NULL,
  exercise_order INT NOT NULL,
  source_exercise_ref VARCHAR(200) NULL,
  exercise_name VARCHAR(200) NOT NULL,
  prescription_type VARCHAR(20) NOT NULL,
  sets INT NOT NULL,
  reps_min INT NULL,
  reps_max INT NULL,
  duration_seconds INT NULL,
  rest_seconds INT NULL,
  weight_kg DECIMAL(10,2) NULL,
  repetition_basis VARCHAR(30) NULL,
  load_basis VARCHAR(30) NULL,
  detail_snapshot JSON NULL,
  PRIMARY KEY (planned_exercise_id),
  KEY idx_planned_exercises_session (planned_session_id, exercise_order),
  CONSTRAINT chk_planned_ex_type CHECK (prescription_type IN ('reps', 'duration')),
  CONSTRAINT fk_planned_exercises_session FOREIGN KEY (planned_session_id)
    REFERENCES planned_sessions(planned_session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- NHÓM 4: NHẬT KÝ THỰC TẾ (food_logs, food_log_items, workout_logs, workout_exercises, workout_sets)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS food_logs (
  food_log_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  planned_meal_id BIGINT UNSIGNED NULL,
  planned_meal_key CHAR(36) NULL,
  eaten_date DATE NOT NULL,
  eaten_at DATETIME NOT NULL,
  result VARCHAR(16) NOT NULL,
  note VARCHAR(500) NULL,
  row_version INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (food_log_id),
  KEY idx_food_logs_account_date (account_id, eaten_date, deleted_at),
  KEY idx_food_logs_planned_key (account_id, eaten_date, planned_meal_key),
  CONSTRAINT chk_food_logs_result CHECK (result IN ('logged', 'skipped')),
  CONSTRAINT fk_food_logs_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE,
  CONSTRAINT fk_food_logs_planned_meal FOREIGN KEY (planned_meal_id)
    REFERENCES planned_meals(planned_meal_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS food_log_items (
  food_log_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  food_log_id BIGINT UNSIGNED NOT NULL,
  planned_meal_item_id BIGINT UNSIGNED NULL,
  item_order INT NOT NULL,
  source_food_ref VARCHAR(200) NULL,
  food_name VARCHAR(200) NOT NULL,
  quantity DECIMAL(12,4) NOT NULL DEFAULT 1,
  unit_label VARCHAR(30) NOT NULL DEFAULT 'g',
  grams_per_unit DECIMAL(12,4) NULL,
  quantity_g DECIMAL(12,4) NOT NULL,
  energy_kcal DECIMAL(12,4) NULL,
  protein_g DECIMAL(12,4) NULL,
  carbohydrate_g DECIMAL(12,4) NULL,
  fat_g DECIMAL(12,4) NULL,
  sodium_mg DECIMAL(12,4) NULL,
  fiber_total_g DECIMAL(12,4) NULL,
  fiber_verified_min_g DECIMAL(12,4) NULL,
  fruit_veg_verified_min_g DECIMAL(12,4) NULL,
  nutrition_source VARCHAR(30) NOT NULL DEFAULT 'user_custom',
  source_snapshot JSON NULL,
  PRIMARY KEY (food_log_item_id),
  KEY idx_food_log_items_log (food_log_id, item_order),
  CONSTRAINT chk_food_log_source CHECK (nutrition_source IN ('plan_snapshot', 'catalog', 'user_custom')),
  CONSTRAINT fk_food_log_items_log FOREIGN KEY (food_log_id)
    REFERENCES food_logs(food_log_id) ON DELETE CASCADE,
  CONSTRAINT fk_food_log_items_planned FOREIGN KEY (planned_meal_item_id)
    REFERENCES planned_meal_items(planned_meal_item_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workout_logs (
  workout_log_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  planned_session_id BIGINT UNSIGNED NULL,
  planned_session_key CHAR(36) NULL,
  workout_date DATE NOT NULL,
  result VARCHAR(20) NOT NULL,
  recording_mode VARCHAR(20) NOT NULL DEFAULT 'detailed',
  started_at DATETIME NULL,
  ended_at DATETIME NULL,
  actual_duration_seconds INT NULL,
  note VARCHAR(500) NULL,
  row_version INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  active_session_guard TINYINT GENERATED ALWAYS AS (
    IF(deleted_at IS NULL AND planned_session_key IS NOT NULL, 1, NULL)
  ) STORED,
  PRIMARY KEY (workout_log_id),
  KEY idx_workout_logs_account_date (account_id, workout_date, deleted_at),
  UNIQUE KEY uq_workout_logs_active_planned (account_id, workout_date, planned_session_key, active_session_guard),
  CONSTRAINT chk_workout_logs_result CHECK (result IN ('in_progress', 'completed', 'partial', 'skipped')),
  CONSTRAINT chk_workout_logs_mode CHECK (recording_mode IN ('detailed', 'quick')),
  CONSTRAINT fk_workout_logs_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE,
  CONSTRAINT fk_workout_logs_planned_session FOREIGN KEY (planned_session_id)
    REFERENCES planned_sessions(planned_session_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workout_exercises (
  workout_exercise_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  workout_log_id BIGINT UNSIGNED NOT NULL,
  planned_exercise_id BIGINT UNSIGNED NULL,
  exercise_order INT NOT NULL,
  source_exercise_ref VARCHAR(200) NULL,
  exercise_name VARCHAR(200) NOT NULL,
  prescription_type VARCHAR(20) NOT NULL DEFAULT 'reps',
  repetition_basis VARCHAR(30) NULL,
  load_basis VARCHAR(30) NULL,
  result VARCHAR(20) NOT NULL DEFAULT 'completed',
  note VARCHAR(500) NULL,
  PRIMARY KEY (workout_exercise_id),
  KEY idx_workout_exercises_log (workout_log_id, exercise_order),
  CONSTRAINT chk_workout_ex_result CHECK (result IN ('completed', 'partial', 'skipped')),
  CONSTRAINT fk_workout_exercises_log FOREIGN KEY (workout_log_id)
    REFERENCES workout_logs(workout_log_id) ON DELETE CASCADE,
  CONSTRAINT fk_workout_exercises_planned FOREIGN KEY (planned_exercise_id)
    REFERENCES planned_exercises(planned_exercise_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workout_sets (
  workout_set_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  workout_exercise_id BIGINT UNSIGNED NOT NULL,
  set_order INT NOT NULL,
  set_type VARCHAR(20) NOT NULL DEFAULT 'working',
  outcome VARCHAR(20) NOT NULL DEFAULT 'completed',
  reps INT NULL,
  duration_seconds INT NULL,
  weight_kg DECIMAL(10,2) NULL,
  PRIMARY KEY (workout_set_id),
  KEY idx_workout_sets_exercise (workout_exercise_id, set_order),
  CONSTRAINT chk_workout_sets_outcome CHECK (outcome IN ('completed', 'failed', 'skipped')),
  CONSTRAINT fk_workout_sets_exercise FOREIGN KEY (workout_exercise_id)
    REFERENCES workout_exercises(workout_exercise_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- NHÓM 5: PHẢN HỒI KẾ HOẠCH (plan_feedback)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS plan_feedback (
  feedback_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  plan_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT NOT NULL,
  comment VARCHAR(1000) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  withdrawn_at DATETIME NULL,
  PRIMARY KEY (feedback_id),
  UNIQUE KEY uq_feedback_account_plan (account_id, plan_id),
  CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_feedback_account FOREIGN KEY (account_id)
    REFERENCES accounts(account_id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_plan FOREIGN KEY (plan_id)
    REFERENCES plans(plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
