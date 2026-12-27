from pathlib import Path
import re
from fastapi.testclient import TestClient

from app.core.security import hash_password, hash_token, verify_password
from app.main import app
from app.processors import NutritionProcessor, WorkoutProcessor
from app.services.logging_service import aggregate_daily_nutrition


EXPECTED_TABLES = {
    "accounts",
    "sessions",
    "user_profiles",
    "body_measurements",
    "user_goals",
    "recommendation_requests",
    "plans",
    "planned_meals",
    "planned_meal_items",
    "planned_sessions",
    "planned_exercises",
    "food_logs",
    "food_log_items",
    "workout_logs",
    "workout_exercises",
    "workout_sets",
    "plan_feedback",
}


def test_schema_defines_all_17_innodb_tables():
    schema_path = Path(__file__).resolve().parent.parent / "sql" / "01_schema.sql"
    sql = schema_path.read_text(encoding="utf-8")
    tables = set(re.findall(r"CREATE TABLE IF NOT EXISTS\s+([a-z_]+)", sql))
    assert tables == EXPECTED_TABLES
    assert sql.count("ENGINE=InnoDB") == 17


def test_password_hashing_and_token_digest():
    digest = hash_password("Admin@123")
    assert digest.startswith("pbkdf2_sha256$")
    assert verify_password("Admin@123", digest) is True
    assert verify_password("WrongPass", digest) is False

    token_hash = hash_token("secret-token")
    assert len(token_hash) == 64
    assert token_hash != "secret-token"


def test_nutrition_processor_scaffold_passed_and_out_of_scope():
    proc = NutritionProcessor()
    passed = proc.recommend(
        {
            "age": 26,
            "sex_for_equation": "female",
            "height_cm": 162,
            "weight_kg": 58,
            "activity_level": "low_active",
            "goal_type": "lose",
            "snack_count": 1,
            "resistance_training": True,
            "adult_healthy_confirmed": True,
            "special_condition_excluded": True,
        }
    )
    assert passed.execution_status == "passed"
    assert len(passed.payload["meals"]) == 4
    # Verify NULL fiber transparency is preserved in scaffold
    dinner_items = passed.payload["meals"][2]["items"]
    assert any(item["fiber_total_g"] is None for item in dinner_items)

    out_of_scope = proc.recommend(
        {
            "age": 16,
            "sex_for_equation": "male",
            "height_cm": 170,
            "weight_kg": 60,
            "activity_level": "active",
            "adult_healthy_confirmed": False,
            "special_condition_excluded": True,
        }
    )
    assert out_of_scope.execution_status == "out_of_scope"


def test_workout_processor_scaffold_passed_and_infeasible():
    proc = WorkoutProcessor()
    passed = proc.recommend(
        {
            "goal": "hypertrophy",
            "level": "beginner",
            "days_per_week": 3,
            "max_minutes": 60,
            "equipment": "Full Gym",
            "week_index": 1,
        }
    )
    assert passed.execution_status == "passed"
    assert passed.payload["program_name"] == "Hero Build 2.0 PPL"
    assert len(passed.payload["sessions"]) == 3

    infeasible = proc.recommend(
        {
            "goal": "hypertrophy",
            "level": "beginner",
            "days_per_week": 4,
            "max_minutes": 20,
            "equipment": "Full Gym",
            "week_index": 1,
        }
    )
    assert infeasible.execution_status == "infeasible"


def test_null_nutrition_never_coerced_to_zero():
    summary = aggregate_daily_nutrition(
        [
            {
                "energy_kcal": 400.0,
                "protein_g": 25.0,
                "carbohydrate_g": 45.0,
                "fat_g": 12.0,
                "sodium_mg": 300.0,
                "fiber_total_g": 6.0,
                "fiber_verified_min_g": 6.0,
            },
            {
                "energy_kcal": None,
                "protein_g": None,
                "carbohydrate_g": None,
                "fat_g": None,
                "sodium_mg": None,
                "fiber_total_g": None,
                "fiber_verified_min_g": None,
            },
        ]
    )
    assert summary["energy_kcal"] == 400.0
    assert summary["has_unknown_nutrition"] is True
    assert summary["all_fiber_known"] is False


def test_fastapi_health_and_openapi_routes():
    client = TestClient(app)
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    spec = client.get("/openapi.json")
    assert spec.status_code == 200
    paths = spec.json()["paths"]
    for required in [
        "/api/auth/register",
        "/api/auth/resend-verification",
        "/api/auth/login",
        "/api/profile",
        "/api/measurements",
        "/api/goals",
        "/api/recommendations/nutrition",
        "/api/recommendations/workout",
        "/api/plans/{plan_id}/apply",
        "/api/food-logs",
        "/api/workout-logs",
        "/api/progress",
        "/api/admin/overview",
        "/api/admin/accounts",
        "/api/admin/accounts/{account_id}",
        "/api/admin/accounts/{account_id}/role",
        "/api/admin/accounts/{account_id}/verify",
        "/api/admin/goals",
        "/api/admin/goals/{goal_id}",
        "/api/admin/measurements",
        "/api/admin/measurements/{measurement_id}",
        "/api/admin/plans",
        "/api/admin/plans/{plan_id}",
        "/api/admin/plans/{plan_id}/stop",
        "/api/admin/feedbacks",
        "/api/admin/feedbacks/{kind}/{feedback_id}",
        "/api/admin/requests",
        "/api/admin/requests/{request_id}",
    ]:
        assert required in paths


def test_mailer_builds_utf8_email_and_falls_back_in_demo_mode(monkeypatch):
    from app.core.config import get_settings
    from app.core.mailer import build_verification_email, send_verification_email

    monkeypatch.setenv("SMTP_USERNAME", "")
    monkeypatch.setenv("SMTP_PASSWORD", "")
    get_settings.cache_clear()
    try:
        msg = build_verification_email("user@gmail.com", "Gia Bảo", "123456", purpose="register")
        assert "Mầm Khỏe" in str(msg["Subject"])
        assert "123456" in msg.get_body(preferencelist=("plain",)).get_content()
        assert "123456" in msg.get_body(preferencelist=("html",)).get_content()
        res = send_verification_email("user@gmail.com", "Gia Bảo", "123456", purpose="register")
        assert res == {"sent": False, "mode": "demo"}
    finally:
        get_settings.cache_clear()
