-- MySQL 8.0.16+. Apply once after 01_schema.sql. No seed required.
SET NAMES utf8mb4;

USE mam_khoe;

ALTER TABLE user_profiles
  ADD COLUMN resistance_training BOOLEAN NULL CHECK (resistance_training IN (0,1)),
  ADD COLUMN training_consent BOOLEAN NOT NULL DEFAULT FALSE CHECK (training_consent IN (0,1)),
  ADD COLUMN consent_updated_at DATETIME(6) NULL;
ALTER TABLE body_measurements
  ADD COLUMN measurements_confirmed BOOLEAN NULL CHECK (measurements_confirmed IN (0,1));

CREATE TABLE nutrition_profiles (
  account_id BIGINT UNSIGNED PRIMARY KEY,
  healthy_adult_confirmed BOOLEAN NOT NULL CHECK (healthy_adult_confirmed IN (0,1)),
  pregnant_or_breastfeeding BOOLEAN NOT NULL CHECK (pregnant_or_breastfeeding IN (0,1)),
  eating_disorder_or_unexplained_weight_change BOOLEAN NOT NULL
    CHECK (eating_disorder_or_unexplained_weight_change IN (0,1)),
  confirmed_at DATETIME(6) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE nutrition_preferences (
  account_id BIGINT UNSIGNED NOT NULL,
  item_code VARCHAR(100) COLLATE utf8mb4_bin NOT NULL,
  preference_type ENUM('liked','excluded') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id,item_code),
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE workout_profiles (
  account_id BIGINT UNSIGNED PRIMARY KEY,
  experience_level ENUM('Beginner','Intermediate','Expert') NOT NULL,
  days_per_week TINYINT UNSIGNED NOT NULL CHECK (days_per_week BETWEEN 2 AND 5),
  minutes_per_session SMALLINT UNSIGNED NOT NULL CHECK (minutes_per_session BETWEEN 20 AND 120),
  available_equipment JSON NOT NULL CHECK (JSON_TYPE(available_equipment) = 'ARRAY'),
  preferred_equipment JSON NOT NULL CHECK (JSON_TYPE(preferred_equipment) = 'ARRAY'),
  preferred_body_groups JSON NOT NULL CHECK (JSON_TYPE(preferred_body_groups) = 'ARRAY'),
  injuries JSON NOT NULL CHECK (JSON_TYPE(injuries) = 'ARRAY'),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE recommendation_requests ADD UNIQUE KEY uq_owner_request (account_id,request_id);
ALTER TABLE plans ADD UNIQUE KEY uq_owner_request_plan (account_id,request_id,plan_id);

CREATE TABLE recommendation_events (
  event_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  client_event_key CHAR(36) NOT NULL,
  request_id CHAR(36) NOT NULL,
  plan_id BIGINT UNSIGNED NULL,
  event_type ENUM('displayed','accepted','rejected','regenerated','exercise_skipped',
    'exercise_completed','meal_replaced','exercise_rated','meal_rated') NOT NULL,
  item_code VARCHAR(100) NULL,
  event_data JSON NOT NULL CHECK (JSON_TYPE(event_data) = 'OBJECT'),
  occurred_at DATETIME(6) NOT NULL,
  created_at TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_event_retry (account_id,client_event_key),
  INDEX ix_event_history (account_id,occurred_at,event_id),
  FOREIGN KEY (account_id,request_id) REFERENCES recommendation_requests(account_id,request_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id,request_id,plan_id) REFERENCES plans(account_id,request_id,plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE exercise_feedback (
  feedback_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  planned_exercise_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT NULL CHECK (rating BETWEEN 1 AND 5),
  difficulty TINYINT NULL CHECK (difficulty BETWEEN 1 AND 5),
  fatigue TINYINT NULL CHECK (fatigue BETWEEN 1 AND 5),
  skip_reason VARCHAR(100) NULL,
  would_repeat BOOLEAN NULL CHECK (would_repeat IN (0,1)),
  comment VARCHAR(1000) NULL,
  created_at TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),
  updated_at TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_exercise_feedback (account_id,planned_exercise_id),
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE,
  FOREIGN KEY (planned_exercise_id) REFERENCES planned_exercises(planned_exercise_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE meal_feedback (
  feedback_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  planned_meal_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT NULL CHECK (rating BETWEEN 1 AND 5),
  portion_rating ENUM('small','enough','large') NULL,
  reject_reason VARCHAR(100) NULL,
  would_repeat BOOLEAN NULL CHECK (would_repeat IN (0,1)),
  comment VARCHAR(1000) NULL,
  created_at TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),
  updated_at TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_meal_feedback (account_id,planned_meal_id),
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE,
  FOREIGN KEY (planned_meal_id) REFERENCES planned_meals(planned_meal_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
