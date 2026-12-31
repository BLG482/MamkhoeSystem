CREATE TABLE IF NOT EXISTS exercise_media (
  exercise_id VARCHAR(200) NOT NULL,
  media_type ENUM('start','end') NOT NULL,
  media_url VARCHAR(1024) NOT NULL,
  public_id VARCHAR(255) NOT NULL UNIQUE,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (exercise_id, media_type),
  CONSTRAINT fk_media_exercise FOREIGN KEY (exercise_id) REFERENCES exercises(exercise_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
