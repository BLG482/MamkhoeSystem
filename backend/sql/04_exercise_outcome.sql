-- Apply once after 03_health_ai.sql. Older ratings have no reported outcome.
USE mam_khoe;
ALTER TABLE exercise_feedback
  ADD COLUMN outcome ENUM('completed','partial','skipped') NULL AFTER planned_exercise_id;
