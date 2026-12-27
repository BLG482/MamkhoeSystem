-- =============================================================================
-- MẦM KHỎE — Dữ liệu mẫu (chạy sau sql/01_schema.sql)
-- Tài khoản demo:
--   Admin: admin@mamkhoe.vn / Admin@123
--   User : giabao@ptit.edu.vn / User@123
-- =============================================================================

SET NAMES utf8mb4;

USE mam_khoe;

INSERT INTO accounts (display_name, email, password_hash, role, email_verified_at)
VALUES
  (
    'Quản trị viên hệ thống',
    'admin@mamkhoe.vn',
    'pbkdf2_sha256$120000$4bb45d40b9b662dbcdab7a816fa8a1cf$9cc4a184304472598c77ed3312f48a01a285efcdb06483b2048710d95a805524',
    'admin',
    NOW()
  ),
  (
    'Lưu Văn Gia Bảo',
    'giabao@ptit.edu.vn',
    'pbkdf2_sha256$120000$322349ca6324d27515fd66ea8c54e292$7cb1004cb3a44b8aafd8bc4bb0dd3c9165ec9e487671587d1180f360a06daaa1',
    'user',
    NOW()
  )
ON DUPLICATE KEY UPDATE display_name = VALUES(display_name);

INSERT INTO user_profiles (account_id, date_of_birth, sex_for_equation, activity_level)
SELECT account_id, '2000-05-15', 'male', 'low_active'
FROM accounts
WHERE email = 'giabao@ptit.edu.vn'
ON DUPLICATE KEY UPDATE activity_level = VALUES(activity_level);

INSERT INTO body_measurements (account_id, weight_kg, height_cm, measured_at)
SELECT account_id, 65.00, 172.0, NOW()
FROM accounts
WHERE email = 'giabao@ptit.edu.vn';

INSERT INTO user_goals (account_id, domain, goal_type, status, starting_weight_kg, target_weight_kg)
SELECT account_id, 'nutrition', 'lose', 'active', 65.00, 62.00
FROM accounts
WHERE email = 'giabao@ptit.edu.vn';

INSERT INTO user_goals (account_id, domain, goal_type, status)
SELECT account_id, 'workout', 'hypertrophy', 'active'
FROM accounts
WHERE email = 'giabao@ptit.edu.vn';
