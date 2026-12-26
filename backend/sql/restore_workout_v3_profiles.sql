-- Khôi phục bảng workout_profiles về đúng schema V3 (03_health_ai.sql)
-- Dùng khi DB local (ví dụ container mamkhoe-login-demo) từng chạy migration V4 trước đó.
USE mam_khoe;

DROP TABLE IF EXISTS workout_profiles;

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
