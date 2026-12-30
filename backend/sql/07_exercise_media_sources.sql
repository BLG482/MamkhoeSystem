CREATE TABLE IF NOT EXISTS exercise_media_sources (
  public_id VARCHAR(255) NOT NULL PRIMARY KEY,
  source_name VARCHAR(80) NOT NULL,
  source_url VARCHAR(1024) NOT NULL,
  source_title VARCHAR(255) NOT NULL,
  author VARCHAR(255) NULL,
  license_name VARCHAR(80) NULL,
  license_url VARCHAR(512) NULL,
  CONSTRAINT fk_media_source FOREIGN KEY (public_id) REFERENCES exercise_media(public_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
