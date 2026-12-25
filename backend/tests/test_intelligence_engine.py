from datetime import datetime, timedelta
from fastapi.testclient import TestClient

from app.intelligence.closed_loop import analyze_closed_loop_context
from app.intelligence.clustering import predict_user_persona
from app.intelligence.feedback_nlp import ARTIFACT_PATH, classify_feedback, model_metadata
from app.intelligence.knn_substitution import (
    suggest_exercise_substitutes,
    suggest_meal_substitutes,
)
from app.intelligence.warnings_and_dss import generate_early_warnings, simulate_what_if
from app.main import app


client = TestClient(app)


def test_feedback_nlp_sentiment_topic_and_artifact():
    meta = model_metadata()
    assert ARTIFACT_PATH.exists()
    assert meta["model_version"] == "tfidf-svm-feedback-v1.0"
    assert len(meta["checksum"]) == 16

    pos = classify_feedback("Thực đơn ngon dễ ăn rất hợp khẩu vị", rating=5)
    assert pos["sentiment"] == "positive"
    assert pos["adaptation_flags"] == []

    neg_portion = classify_feedback("Thực đơn hơi ít ăn bị đói nhanh quá", rating=2)
    assert neg_portion["sentiment"] == "negative"
    assert "raise_calorie_hint" in neg_portion["adaptation_flags"]

    neg_prep = classify_feedback("Khó nấu quá tốn nhiều thời gian sơ chế buổi sáng", rating=2)
    assert neg_prep["sentiment"] == "negative"
    assert "prefer_quick_prep" in neg_prep["adaptation_flags"]


def test_clustering_persona_prediction():
    persona = predict_user_persona(
        {"age": 26, "height_cm": 162, "weight_kg": 58, "activity_level": "low_active"},
        goal_type="lose",
        adherence_rate=0.82,
    )
    assert persona["persona_key"]
    assert persona["persona_label"]
    assert persona["persona_summary"]
    assert persona["recommended_strategy"]
    assert 0 < persona["peer_adherence_pct"] <= 100


def test_closed_loop_adaptation_clamped_and_flags():
    base_date = datetime(2026, 12, 1)
    measurements = [
        {"measured_at": (base_date + timedelta(days=i * 5)).strftime("%Y-%m-%d"), "weight_kg": 60.0}
        for i in range(4)
    ]
    ctx = analyze_closed_loop_context(
        goal_type="lose",
        sex_for_equation="female",
        measurements=measurements,
        food_logs=[
            {"result": "logged", "mealLabel": "Bữa trưa: Ức gà áp chảo thảo mộc, bí ngòi & khoai nướng"},
            {"result": "skipped", "mealLabel": "Bữa sáng: Bánh mì nguyên cám, bơ & trứng ốp la"},
        ],
        workout_logs=[{"result": "completed"}, {"result": "completed"}, {"result": "skipped"}],
        feedback_history=[{"rating": 2, "comment": "Ngán món lặp lại không muốn ăn tiếp"}],
    )
    assert -150 <= ctx["adaptive_kcal_delta"] <= 150
    assert ctx["adaptive_kcal_delta"] < 0
    assert "boost_variety" in ctx["adaptation_flags"]
    assert ctx["workout_adherence"] == 0.67


def test_knn_meal_and_exercise_substitution():
    rec = client.post(
        "/api/intelligence/recommend-nutrition",
        json={
            "age": 26,
            "sex_for_equation": "female",
            "height_cm": 162,
            "weight_kg": 58,
            "activity_level": "low_active",
            "goal_type": "lose",
            "snack_count": 1,
        },
    )
    assert rec.status_code == 200
    body = rec.json()
    meals = body["payload"]["meals"]
    targets = body["target_snapshot"]

    swaps = suggest_meal_substitutes(
        current_meals=meals,
        target_meal_key=meals[1]["meal_key"],
        targets=targets,
        top_k=3,
    )
    assert len(swaps) == 3
    assert all(s["meal"]["meal_name"] != meals[1]["meal_name"] for s in swaps)

    ex_swaps = suggest_exercise_substitutes(
        exercise_name="Đẩy ngực tạ đơn ghế phẳng",
        equipment="Dumbbell Only",
        existing_names=["Đẩy ngực tạ đơn ghế phẳng"],
        top_k=3,
    )
    assert len(ex_swaps) >= 2
    assert all(e["name"] != "Đẩy ngực tạ đơn ghế phẳng" for e in ex_swaps)


def test_early_warnings_and_what_if_ridge_dss():
    today = datetime.now()
    food_logs = [
        {
            "date": (today - timedelta(days=i)).strftime("%Y-%m-%d"),
            "result": "skipped" if i < 3 else "logged",
            "items": [{"kcal": 400, "protein": 15, "sodiumMg": 2300}],
        }
        for i in range(5)
    ]
    workout_logs = [
        {"date": (today - timedelta(days=i)).strftime("%Y-%m-%d"), "result": "completed"}
        for i in range(4)
    ]
    warnings = generate_early_warnings(
        profile={"weight_kg": 60},
        goal_type="lose",
        food_logs=food_logs,
        workout_logs=workout_logs,
    )
    ids = {w["id"] for w in warnings}
    assert "warn-meal-skip" in ids
    assert "warn-rest-day" in ids
    assert "warn-high-sodium" in ids

    measurements = [
        {"measured_at": (today - timedelta(days=28 - i * 7)).strftime("%Y-%m-%d"), "weight_kg": 62.0 - i * 0.4}
        for i in range(5)
    ]
    sim = simulate_what_if(
        current_weight_kg=60.4,
        goal_type="lose",
        target_weight_kg=56.0,
        calorie_delta_kcal=-200,
        workouts_per_week=4,
        horizon_weeks=8,
        measurements=measurements,
    )
    assert sim["used_historical_trend"] is True
    assert len(sim["points"]) == 9
    assert sim["final_projected_weight_kg"] < 60.4


def test_intelligence_stateless_http_endpoints():
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["intelligence_engine"] == "active"

    status_res = client.get("/api/intelligence/status")
    assert status_res.status_code == 200
    assert len(status_res.json()["modules"]) == 5

    workout = client.post(
        "/api/intelligence/recommend-workout",
        json={
            "goal": "hypertrophy",
            "level": "beginner",
            "days_per_week": 3,
            "max_minutes": 60,
            "equipment": "Full Gym",
        },
    )
    assert workout.status_code == 200
    assert workout.json()["execution_status"] == "passed"
    assert workout.json()["validation_snapshot"]["explanation"]["match_score"] >= 76

    ex_res = client.post(
        "/api/intelligence/swap-exercise",
        json={
            "exercise_name": "Kéo xô máy Lat Pulldown",
            "equipment": "Full Gym",
            "existing_names": ["Kéo xô máy Lat Pulldown"],
            "top_k": 3,
        },
    )
    assert ex_res.status_code == 200
    assert len(ex_res.json()["options"]) == 3

    insights = client.post(
        "/api/intelligence/insights",
        json={"age": 26, "height_cm": 162, "weight_kg": 58, "goal_type": "lose"},
    )
    assert insights.status_code == 200
    assert "persona" in insights.json()
    assert "warnings" in insights.json()
    assert "adaptive" in insights.json()

    what_if = client.post(
        "/api/intelligence/what-if",
        json={
            "current_weight_kg": 58,
            "goal_type": "lose",
            "target_weight_kg": 54,
            "calorie_delta_kcal": -150,
            "workouts_per_week": 4,
            "horizon_weeks": 8,
        },
    )
    assert what_if.status_code == 200
    assert what_if.json()["horizon_weeks"] == 8

    fb = client.post(
        "/api/intelligence/classify-feedback",
        json={"comment": "Món ăn ngon dễ nấu rất thích", "rating": 5},
    )
    assert fb.status_code == 200
    assert fb.json()["sentiment"] == "positive"
