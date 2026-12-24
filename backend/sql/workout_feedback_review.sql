-- Read-only review before training. Only the last feedback for each prescribed exercise.
-- Missing scores remain NULL. Do not map skipped/partial rows to dislikes by default.
USE mam_khoe;
SET time_zone = '+00:00';
WITH reviews AS (
  SELECT f.feedback_id AS log_id, f.updated_at AS reviewed_at,
         r.input_snapshot->>'$.ai.profile.user_id' AS user_id,
         s.session_key, e.source_exercise_ref AS exercise_id,
         e.detail_snapshot->>'$.body_group' AS body_group,
         e.detail_snapshot->>'$.body_part' AS body_part,
         e.detail_snapshot->>'$.equipment' AS equipment,
         e.detail_snapshot->>'$.exercise_type' AS exercise_type,
         f.outcome, f.rating AS satisfaction, f.fatigue AS post_fatigue,
         f.difficulty, f.would_repeat, r.model_version,
         CASE WHEN f.skip_reason IN ('Không đủ thời gian','Thiếu dụng cụ','Quá khó',
              'Không thích bài này','Không thoải mái khi tập','Khác') THEN f.skip_reason END AS reason
  FROM exercise_feedback f
  JOIN user_profiles u ON u.account_id=f.account_id
  JOIN planned_exercises e ON e.planned_exercise_id=f.planned_exercise_id
  JOIN planned_sessions s ON s.planned_session_id=e.planned_session_id
  JOIN plans p ON p.plan_id=s.plan_id AND p.account_id=f.account_id
  JOIN recommendation_requests r ON r.request_id=p.request_id AND r.account_id=f.account_id
  WHERE u.training_consent=1 AND f.created_at>=u.consent_updated_at
    AND p.domain='workout' AND p.applied_at IS NOT NULL AND f.created_at>=p.applied_at
    AND e.source_exercise_ref IS NOT NULL AND f.outcome IS NOT NULL
)
SELECT *, (outcome='completed') AS completed, (outcome='skipped') AS skipped
FROM reviews WHERE user_id IS NOT NULL ORDER BY user_id,reviewed_at,log_id;
