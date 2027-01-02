from contextlib import nullcontext
from datetime import date, datetime
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.adapters import recommendation as adapter
from app.core.deps import get_current_user
from app.main import app
from app.schemas.recommendation import NutritionRecommendRequest
from app.services import recommendation_service as service

DAY = date(2026, 1, 1)
PROFILE = dict(date_of_birth=date(1999, 1, 1), sex_for_equation="male", activity_level="active",
               resistance_training=True, email="never-forward@example.org")
FLAGS = dict(healthy_adult_confirmed=True, pregnant_or_breastfeeding=False,
             eating_disorder_or_unexplained_weight_change=False)
PREFS = dict(liked_items=["food:48355"], excluded_items=["food:48433"])
WORKOUT = dict(experience_level="Beginner", days_per_week=3, minutes_per_session=30,
               available_equipment=[], preferred_equipment=[], preferred_body_groups=[], injuries=[])
ROWS = [
    dict(measurement_id=3, measured_at=datetime(2026, 1, 2), weight_kg=85, height_cm=180),
    dict(measurement_id=2, measured_at=datetime(2026, 1, 1), weight_kg=70, height_cm=None,
         measurements_confirmed=True),
    dict(measurement_id=1, measured_at=datetime(2025, 9, 1), height_cm=177, weight_kg=71,
         measurements_confirmed=True),
]


def example_inputs():
    values, sources = adapter.measurements(PROFILE, ROWS, DAY)
    assert sources == {"height_cm": 1, "weight_kg": 2}
    req = NutritionRecommendRequest(target_date=DAY, **FLAGS)
    food = adapter.nutrition(PROFILE, values, {"goal_type": "lose"}, FLAGS, PREFS, req)
    workout = adapter.workout(PROFILE, values, {"goal_type": "lose_weight"}, WORKOUT, 1,
                              "test-only", "demo-session", 1, DAY)
    return food, workout


def test_colab_v6_and_workout():
    food, workout = example_inputs()
    assert food == {**PREFS, "profile": dict(age=27, sex_for_equation="male", height_cm=177,
        weight_kg=70, activity_category="active", goal="lose_weight", resistance_training=True,
        measurements_confirmed=True, **FLAGS)}
    user = workout["profile"].pop("user_id")
    assert user != "1" and user == example_inputs()[1]["profile"]["user_id"]
    assert workout["profile"] == dict(age=27, gender="male", height_cm=177, weight_kg=70,
                                      goal="fat_loss", activity_level="moderate", **WORKOUT)


def test_cutoff_and_confirmation():
    with pytest.raises(HTTPException):
        adapter.measurements(dict(PROFILE, date_of_birth=date(2007, 1, 2)), ROWS, DAY)
    assert adapter.measurements(dict(PROFILE, date_of_birth=date(2007, 1, 1)), ROWS, DAY)[0]["age"] == 19
    with pytest.raises(HTTPException):
        adapter.measurements(PROFILE, ROWS[:1], DAY)
    with pytest.raises(HTTPException):
        adapter.measurements(PROFILE, [dict(ROWS[1], weight_kg=161, measurements_confirmed=False), ROWS[2]], DAY)


@pytest.mark.parametrize("key", FLAGS)
def test_flags(key):
    flags = {**FLAGS, key: not FLAGS[key]}
    with pytest.raises(HTTPException) as exc:
        adapter.nutrition(PROFILE, {}, {"goal_type": "maintain"}, flags, PREFS,
                          NutritionRecommendRequest(target_date=DAY, **flags))
    assert exc.value.detail["code"] == "OUT_OF_SCOPE_HEALTH"


@pytest.mark.parametrize("goal,weight", [("maintain", 69), ("lose_weight", 70), ("gain_muscle", 69), ("gain", 75)])
def test_bad_goal(goal, weight):
    with pytest.raises(HTTPException):
        adapter.nutrition(PROFILE, {"weight_kg": 70, "height_cm": 177}, dict(goal_type=goal, target_weight_kg=weight),
                          FLAGS, PREFS, NutritionRecommendRequest(target_date=DAY, **FLAGS))


@pytest.mark.parametrize("goal,weight", [("lose_weight", 55), ("lose_weight", 50)])
def test_review_is_not_bypassed_by_confirmation(goal, weight):
    with pytest.raises(HTTPException) as exc:
        adapter.nutrition(PROFILE, {"weight_kg": 70, "height_cm": 177, "measurements_confirmed": True},
                          dict(goal_type=goal, target_weight_kg=weight), FLAGS, PREFS,
                          NutritionRecommendRequest(target_date=DAY, **FLAGS))
    assert exc.value.detail["code"] == "NEEDS_TARGET_REVIEW"


def test_workout_constraints_and_privacy():
    values = adapter.measurements(PROFILE, ROWS, DAY)[0]
    saved = dict(WORKOUT, preferred_body_groups=["Chest"], injuries=["knee"], experience_level="advanced")
    args = (saved, 2, "test-only", "session", 2, DAY)
    with pytest.raises(HTTPException):
        adapter.workout(PROFILE, values, {"goal_type": "strength"}, *args)
    result = adapter.workout(PROFILE, values, {"goal_type": "hypertrophy"}, *args)
    assert result["profile"]["user_id"] != example_inputs()[1]["profile"]["user_id"]
    assert result["profile"]["experience_level"] == "Expert"
    assert result["profile"]["injuries"] == ["knee"]
    assert result["profile"]["preferred_body_groups"] == ["Chest"]
    assert "target_body_parts" not in result["context"]


@pytest.mark.parametrize("domain", ["nutrition", "workout"])
@pytest.mark.parametrize("success", [True, False])
def test_request_to_http_and_replay(monkeypatch, domain, success, isolated_api_startup):
    import httpx
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "WORKOUT_USER_SECRET", "test-only")
    monkeypatch.setattr(settings, domain.upper() + "_AI_URL", "https://example.invalid/test")
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: {"account_id": 1})
    monkeypatch.setattr(service, "db_transaction", lambda: nullcontext(None))
    monkeypatch.setattr(service.profile_repo, "get_profile", lambda *_: {**PROFILE, "training_consent": domain == "nutrition"})
    monkeypatch.setattr(service.profile_repo, "list_measurements", lambda *_: ROWS)
    monkeypatch.setattr(service.profile_repo, "get_active_goal", lambda *_: dict(goal_id=1, goal_type="lose_weight"))
    monkeypatch.setattr(service.health_repo, "profile", lambda *_: FLAGS if domain == "nutrition" else WORKOUT)
    monkeypatch.setattr(service.health_repo, "preferences", lambda *_: PREFS)
    monkeypatch.setattr(service.plan_repo, "recent_nutrition_days", lambda *_: [[12, 34, 56]])
    monkeypatch.setattr(service.health_repo, "lock_owner", lambda *_: True)
    saved = []
    calls = []
    monkeypatch.setattr(service.plan_repo, "find_request_by_client_key", lambda *_: saved[0] if saved else None)
    monkeypatch.setattr(service.plan_repo, "insert_recommendation_request", lambda _, row: saved.append(row))
    monkeypatch.setattr(service.plan_repo, "get_next_revision", lambda *_: 1)
    monkeypatch.setattr(service.plan_repo, "insert_plan", lambda *_: 7)
    monkeypatch.setattr(service.plan_repo, "get_plan_detail", lambda *_: {"plan_id": 7})
    monkeypatch.setattr(service.plan_repo, "save_response", lambda _, key, data: saved[0].update(response_snapshot=data))
    monkeypatch.setattr(service.plan_repo, "insert_planned_meal", lambda *_: 8)
    monkeypatch.setattr(service.plan_repo, "insert_planned_session", lambda *_: 9)
    monkeypatch.setattr(service.plan_repo, "insert_planned_exercise", lambda *_: None)
    output_key = "meals" if domain == "nutrition" else "sessions"

    def post(self, url, json):
        assert url == "https://example.invalid/test"
        calls.append(json)
        rows = [{}] if domain == "nutrition" else [
            dict(session_key=str(uuid4()), session_order=i, session_name="Test",
                 scheduled_date=f"2026-01-0{i}", estimated_duration_minutes=25,
                 exercises=[dict(exercise_key=str(uuid4()), exercise_order=1, exercise_name="Test",
                                 source_exercise_ref="a", prescription_type="duration", sets=2,
                                 duration_seconds=45, rest_seconds=30)])
            for i in range(1, 4)
        ]
        return httpx.Response(200, request=httpx.Request("POST", url), json=dict(
            execution_status="passed" if success else "infeasible",
            result_code="OK" if success else "NO_MATCH", processor_version="1",
            payload={output_key: rows} if success else {},
            model_version="test", data_version="test"))

    body = dict(target_date=str(DAY), **FLAGS) if domain == "nutrition" else dict(period_start=str(DAY))
    body["client_request_key"] = str(uuid4())
    path = "/api/recommendations/" + domain
    with TestClient(app) as client:
        monkeypatch.setattr(httpx.Client, "post", post)
        assert client.request("POST", path, json={}).status_code == 422
        result = client.request("POST", path, json=body)
        assert result.status_code == 200
        assert result.json()["result_code"] == ("OK" if success else "NO_MATCH")
        assert result.json()["plan"] == ({"plan_id": 7} if success else None)
        assert client.request("POST", path, json=body).json() == result.json()
        body["target_date" if domain == "nutrition" else "period_start"] = "2026-01-02"
        assert client.request("POST", path, json=body).status_code == 409
    assert len(saved) == len(calls) == 1
    assert calls[0] == saved[0]["input_snapshot"]["ai"]
    if domain == "nutrition":
        assert calls[0]["context"]["account_id"] == "1"
        assert calls[0]["recent_days"] == [[12, 34, 56]]
        assert calls[0]["context"]["training_consent"] is True
        assert calls[0]["context"]["request_id"] == saved[0]["request_id"]
    assert "measurement_ids" not in calls[0] and "email" not in calls[0]["profile"]


def test_plan_exercise_swap_endpoints(monkeypatch, isolated_api_startup):
    import httpx
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "WORKOUT_USER_SECRET", "test-only")
    monkeypatch.setattr(settings, "WORKOUT_AI_URL", "https://example.invalid/recommend")
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: {"account_id": 1})
    monkeypatch.setattr(service, "db_connection", lambda: nullcontext(None))
    monkeypatch.setattr(service, "db_transaction", lambda: nullcontext(None))
    monkeypatch.setattr(service.profile_repo, "get_profile", lambda *_: PROFILE)
    monkeypatch.setattr(service.profile_repo, "list_measurements", lambda *_: ROWS)
    monkeypatch.setattr(service.profile_repo, "get_active_goal", lambda *_: dict(goal_id=1, goal_type="lose_weight"))
    monkeypatch.setattr(service.health_repo, "profile", lambda *_: WORKOUT)
    monkeypatch.setattr(service.health_repo, "lock_owner", lambda *_: True)

    state = {"status": "preview", "row_version": 2, "replaced": None, "events": []}
    req_id = str(uuid4())
    old_ex_key = str(uuid4())

    def fake_ctx(_cur, _uid, plan_id, ex_id):
        if plan_id != 7 or ex_id != 101:
            return None
        target = {
            "planned_exercise_id": 101,
            "planned_session_id": 10,
            "exercise_key": old_ex_key,
            "exercise_order": 1,
            "source_exercise_ref": "ex_old",
            "exercise_name": "Old Pushup",
            "prescription_type": "reps",
            "sets": 3,
            "reps_min": 12,
            "reps_max": 12,
            "duration_seconds": None,
            "rest_seconds": 60,
            "detail_snapshot": {
                "body_group": "Chest",
                "body_part": "Chest",
                "equipment": "Body Only",
                "movement_pattern": "chest_pushup",
                "prescription": {"estimated_seconds": 270},
            },
            "session_key": str(uuid4()),
            "session_order": 1,
            "session_name": "Ngực",
            "scheduled_date": DAY,
            "estimated_duration_minutes": 25,
            "plan_id": 7,
            "request_id": req_id,
            "domain": "workout",
            "plan_status": state["status"],
            "period_start": DAY,
            "program_week_index": 1,
            "row_version": state["row_version"],
            "validation_snapshot": {"sessions": [{"warmup_seconds": 300, "cooldown_seconds": 300}]},
            "request_input_snapshot": {"ai": {"context": {"fatigue": 3}}},
        }
        return {
            "target": target,
            "session_exercises": [target],
            "week_exercise_refs": ["ex_old", "ex_day2"],
        }

    def fake_replace(_cur, plan_id, session_id, ex_id, new_ex, minutes):
        state["replaced"] = (plan_id, session_id, ex_id, new_ex["source_exercise_ref"], minutes)
        state["row_version"] += 1

    monkeypatch.setattr(service.plan_repo, "get_planned_exercise_context", fake_ctx)
    monkeypatch.setattr(service.plan_repo, "replace_planned_exercise", fake_replace)
    monkeypatch.setattr(
        service.plan_repo,
        "get_plan_detail",
        lambda *_: {"plan_id": 7, "row_version": state["row_version"], "status": state["status"]},
    )
    monkeypatch.setattr(
        service.health_repo,
        "insert_event",
        lambda _cur, *args, **kwargs: state["events"].append(kwargs),
    )

    alt = {
        "exercise_key": str(uuid4()),
        "exercise_order": 1,
        "source_exercise_ref": "ex_new",
        "exercise_name": "Incline Pushup",
        "prescription_type": "reps",
        "sets": 3,
        "reps_min": 12,
        "reps_max": 12,
        "duration_seconds": None,
        "rest_seconds": 60,
        "detail_snapshot": {
            "body_group": "Chest",
            "body_group_vi": "Ngực",
            "body_part": "Chest",
            "body_part_vi": "Ngực",
            "equipment": "Body Only",
            "equipment_vi": "Không dụng cụ",
            "prescription": {"estimated_seconds": 300},
        },
    }

    def post(self, url, json):
        assert url == "https://example.invalid/swap"
        assert json["context"]["replace_exercise_id"] == "ex_old"
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={
                "status": "swapped",
                "model_version": "v3.0-feedback",
                "body_group": "Chest",
                "body_group_vi": "Ngực",
                "replacement": alt,
                "alternatives": [alt],
                "cycled_reset": False,
                "total_eligible": 4,
                "error_message": None,
            },
        )

    with TestClient(app) as client:
        monkeypatch.setattr(httpx.Client, "post", post)
        opts = client.get("/api/plans/7/exercises/101/swap-options")
        assert opts.status_code == 200
        assert opts.json()["alternatives"][0]["source_exercise_ref"] == "ex_new"

        stale = client.request(
            "POST",
            "/api/plans/7/exercises/101/swap",
            json={"replacement_exercise_id": "ex_new", "expected_row_version": 1},
        )
        assert stale.status_code == 409

        ok = client.request(
            "POST",
            "/api/plans/7/exercises/101/swap",
            json={"replacement_exercise_id": "ex_new", "expected_row_version": 2},
        )
        assert ok.status_code == 200
        assert ok.json()["swapped_to"] == "Incline Pushup"
        assert state["replaced"] == (7, 10, 101, "ex_new", 15)
        assert state["events"][0]["event_type"] == "regenerated"

        state["status"] = "stopped"
        stopped = client.request("POST", "/api/plans/7/exercises/101/swap", json={})
        assert stopped.status_code == 400


def test_nutrition_choice_owner_and_consent(monkeypatch, isolated_api_startup):
    import httpx
    from app.core.config import get_settings
    monkeypatch.setattr(get_settings(), "NUTRITION_AI_URL", "http://example.invalid/recommend")
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: {"account_id": 17})
    monkeypatch.setattr(service, "db_connection", lambda: nullcontext(None))
    monkeypatch.setattr(service.profile_repo, "get_profile", lambda *_: {"training_consent": False})
    body={"request_id":str(uuid4()),"a":1,"b":2,"choice":"B"}
    with TestClient(app) as client:
        url="/api/recommendations/nutrition/choice"
        assert client.post(url,json=body).status_code==403
        monkeypatch.setattr(service.profile_repo, "get_profile", lambda *_: {"training_consent": True})
        def post(self, url, json):
            assert url=="http://example.invalid/feedback"
            assert json=={**body,"account_id":"17","training_consent":True}
            return httpx.Response(200, request=httpx.Request("POST",url),json={"saved":True})
        monkeypatch.setattr(httpx.Client,"post",post)
        assert client.request("POST",url,json=body).json()=={"saved":True}
        assert client.request("POST",url,json={**body,"account_id":"99"}).status_code==422
