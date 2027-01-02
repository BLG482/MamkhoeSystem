"""Exercise HTTP, services and ownership joins on an isolated SQLite fixture."""
import sqlite3
from contextlib import contextmanager
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.services import health_service


class Cursor(sqlite3.Cursor):
    def execute(self, sql, args=()):
        sql = sql.replace(" FOR UPDATE", "").replace("%s", "?").replace("UTC_TIMESTAMP(6)", "CURRENT_TIMESTAMP")
        sql = sql.replace("ON DUPLICATE KEY UPDATE", "ON CONFLICT DO UPDATE SET")
        return super().execute(sql, tuple(x.isoformat() if isinstance(x, datetime) else x for x in args))

    def executemany(self, sql, args):
        return super().executemany(sql.replace("%s", "?"), args)


RID = "11223344-1234-1234-1234-123456789012"


@pytest.fixture
def api(monkeypatch, isolated_api_startup):
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.executescript(f"""
        CREATE TABLE accounts(account_id PRIMARY KEY);
        INSERT INTO accounts VALUES(1),(2);
        CREATE TABLE user_profiles(account_id PRIMARY KEY, training_consent,consent_updated_at,row_version);
        INSERT INTO user_profiles VALUES(1,0,NULL,1);
        CREATE TABLE nutrition_profiles(account_id PRIMARY KEY, healthy_adult_confirmed,
            pregnant_or_breastfeeding,eating_disorder_or_unexplained_weight_change,confirmed_at);
        CREATE TABLE nutrition_preferences(account_id,item_code,preference_type, UNIQUE(account_id,item_code));
        CREATE TABLE workout_profiles(account_id PRIMARY KEY, experience_level,days_per_week,
            minutes_per_session,available_equipment,preferred_equipment,preferred_body_groups,injuries);
        CREATE TABLE plans(account_id,plan_id,request_id);
        INSERT INTO plans VALUES(1,3,'{RID}');
        CREATE TABLE planned_meals(planned_meal_id,meal_key,plan_id);
        INSERT INTO planned_meals VALUES(4,'meal',3);
        CREATE TABLE planned_sessions(planned_session_id,plan_id);
        INSERT INTO planned_sessions VALUES(7,3);
        CREATE TABLE planned_exercises(planned_exercise_id,exercise_key,planned_session_id);
        INSERT INTO planned_exercises VALUES(4,'exercise',7);
        CREATE TABLE meal_feedback(account_id,planned_meal_id,rating,would_repeat,comment,
            portion_rating,reject_reason, UNIQUE(account_id,planned_meal_id));
        CREATE TABLE exercise_feedback(account_id,planned_exercise_id,outcome,rating,would_repeat,comment,
            difficulty,fatigue,skip_reason, UNIQUE(account_id,planned_exercise_id));
        CREATE TABLE recommendation_events(event_id INTEGER PRIMARY KEY, account_id, client_event_key,
            request_id,plan_id,event_type,occurred_at,event_data,item_code, UNIQUE(account_id,client_event_key));
    """)

    def row(cur, values):
        result = dict(zip((c[0] for c in cur.description), values))
        if "occurred_at" in result:
            result["occurred_at"] = datetime.fromisoformat(result["occurred_at"])
        return result

    db.row_factory = row

    @contextmanager
    def transaction():
        with db:
            yield db.cursor(Cursor)

    monkeypatch.setattr(health_service, "db_transaction", transaction)
    monkeypatch.setattr(health_service, "db_connection", transaction)
    user = {"account_id": 1}
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: user)
    with TestClient(app) as client:
        yield client, user, db
    db.close()


@pytest.mark.parametrize("path,body", [
    ("nutrition/profile", dict(healthy_adult_confirmed=True, pregnant_or_breastfeeding=False,
                               eating_disorder_or_unexplained_weight_change=False)),
    ("workout/profile", dict(experience_level="Beginner", days_per_week=3, minutes_per_session=30,
                             available_equipment=["Dumbbell"], preferred_equipment=[],
                             preferred_body_groups=[], injuries=["knee"])),
])
def test_profiles(api, path, body):
    client, user, _ = api
    url = "/api/" + path
    assert client.get(url).status_code == 404
    assert client.put(url, json={**body, "account_id": 2}).status_code == 422
    assert client.put(url, json=body).status_code == 200
    saved = client.get(url).json()
    assert all(saved[k] == v for k, v in body.items())
    user["account_id"] = 2
    assert client.get(url).status_code == 404


def test_preferences_and_consent(api):
    client, _, _ = api
    url = "/api/nutrition/preferences"
    data = {"liked_items": ["food:1", "food:1"], "excluded_items": ["dish:x"]}
    assert client.put(url, json=data).json()["liked_items"] == ["food:1"]
    assert client.put(url, json={**data, "liked_items": ["dish:x"]}).status_code == 422
    assert client.get(url).json()["excluded_items"] == ["dish:x"]
    url = "/api/profile/training-consent"
    for value, version in [(True, 2), (True, 2), (False, 3)]:
        assert client.put(url, json={"training_consent": value}).json()["row_version"] == version


@pytest.mark.parametrize("kind", ["meals", "exercises"])
def test_feedback(api, kind):
    client, user, db = api
    url = f"/api/feedback/{kind}/4"
    for body in [{}, {"rating": 6}, {"rating": True}]:
        assert client.put(url, json=body).status_code == 422
    for rating in [3, 3, 5]:
        assert client.put(url, json={"rating": rating, "would_repeat": False}).json()["rating"] == rating
    user["account_id"] = 2
    assert client.put(url, json={"rating": 1}).status_code == 404
    assert len(db.execute("SELECT * FROM recommendation_events").fetchall()) == 2


def test_exercise_outcomes(api):
    client, _, db = api
    url = "/api/feedback/exercises/4"
    assert client.put(url, json={"outcome":"skipped", "rating":1}).status_code == 422
    for data in [{"outcome":"skipped","skip_reason":"time"},
                 {"outcome":"completed","rating":4,"fatigue":2,"difficulty":3,"would_repeat":False}]:
        for _ in range(2):
            response = client.put(url, json=data)
            assert response.status_code == 200
            assert data.items() <= response.json().items()
    assert len(db.execute("SELECT * FROM recommendation_events").fetchall()) == 2
    assert db.execute("SELECT skip_reason FROM exercise_feedback").fetchone()["skip_reason"] is None


def test_event_retry(api):
    client, user, _ = api
    body = dict(request_id=RID, client_event_key=RID, plan_id=3, event_type="displayed",
                event_data={"position": 1}, occurred_at="2026-01-01T07:00:00+07:00")
    for status in [201, 200]:
        response = client.post("/api/events", json=body)
        assert response.status_code == status
        assert response.json() == {"event_id": 1}
    body["event_type"] = "rejected"
    assert client.post("/api/events", json=body).status_code == 409
    user["account_id"] = 2
    assert client.post("/api/events", json=body).status_code == 404


def test_workout_feedback_logs_and_consent_privacy(monkeypatch):
    import json
    from app.repositories import health_repo

    db = sqlite3.connect(":memory:")
    db.executescript("""
        CREATE TABLE user_profiles(account_id PRIMARY KEY, training_consent, consent_updated_at);
        CREATE TABLE recommendation_requests(request_id PRIMARY KEY, account_id, input_snapshot);
        CREATE TABLE plans(plan_id PRIMARY KEY, account_id, request_id, domain, applied_at);
        CREATE TABLE planned_sessions(planned_session_id PRIMARY KEY, plan_id, session_key, scheduled_date, session_order);
        CREATE TABLE planned_exercises(planned_exercise_id PRIMARY KEY, planned_session_id, source_exercise_ref, detail_snapshot);
        CREATE TABLE exercise_feedback(feedback_id INTEGER PRIMARY KEY, account_id, planned_exercise_id,
            outcome, rating, fatigue, skip_reason, would_repeat, comment, created_at, updated_at);
    """)
    db.row_factory = lambda cur, values: dict(zip((c[0] for c in cur.description), values))
    cur = db.cursor(Cursor)

    snap_req = json.dumps({
        "ai": {
            "profile": {
                "user_id": "alias_u1", "age": 25, "gender": "male", "height_cm": 175, "weight_kg": 70,
                "goal": "muscle_gain", "activity_level": "moderate", "experience_level": "Beginner",
                "days_per_week": 3, "minutes_per_session": 45, "available_equipment": ["Dumbbell"],
                "preferred_equipment": [], "preferred_body_groups": [], "injuries": [],
            },
            "context": {"fatigue": 2},
        }
    })
    ex_snap = json.dumps({"body_group": "Chest", "body_part": "Chest", "equipment": "Body Only", "exercise_type": "Strength"})
    db.execute("INSERT INTO user_profiles VALUES(1, 1, '2026-01-01 00:00:00')")
    db.execute("INSERT INTO recommendation_requests VALUES('r1', 1, ?)", (snap_req,))
    db.execute("INSERT INTO plans VALUES(10, 1, 'r1', 'workout', '2026-01-01 01:00:00')")
    db.execute("INSERT INTO planned_sessions VALUES(100, 10, 's1', '2026-01-02', 1)")
    db.execute("INSERT INTO planned_exercises VALUES(1000, 100, 'megagym_000962', ?)", (ex_snap,))
    db.execute("INSERT INTO planned_exercises VALUES(1001, 100, 'megagym_000976', ?)", (ex_snap,))
    db.execute(
        "INSERT INTO exercise_feedback VALUES(1, 1, 1000, 'skipped', NULL, NULL, 'Không thích bài này', 0, 'private note', '2026-01-02 10:00:00', '2026-01-02 10:00:00')"
    )
    db.execute(
        "INSERT INTO exercise_feedback VALUES(2, 1, 1001, 'completed', 5, 2, NULL, 1, 'great', '2026-01-02 10:05:00', '2026-01-02 10:05:00')"
    )

    logs, next_idx = health_repo.workout_feedback_logs(cur, 1, "alias_u1")
    assert next_idx == 1
    assert len(logs) == 2
    assert logs[0]["skipped"] == 1 and logs[0]["satisfaction"] == 1.0
    assert logs[1]["completed"] == 1 and logs[1]["satisfaction"] == 5.0
    assert all("comment" not in item for item in logs)

    eligible = health_repo.consented_retrain_feedback(cur)
    assert len(eligible) == 2
    summary = health_repo.feedback_consent_summary(cur)
    assert summary == {
        "total_workout_feedback_rows": 2,
        "consented_eligible_rows": 2,
        "consented_users": 1,
        "consented_sessions": 1,
    }

    # Temporary interruptions affect planning, not preference or retraining.
    monkeypatch.setattr(health_repo, "utcnow", lambda: datetime(2026, 1, 3))
    db.execute("UPDATE exercise_feedback SET would_repeat=NULL, skip_reason='Thiếu dụng cụ' WHERE feedback_id=1")
    db.execute("UPDATE planned_exercises SET detail_snapshot=? WHERE planned_exercise_id=1000",
               (ex_snap.replace("Body Only", "Dumbbell"),))
    db.execute("UPDATE exercise_feedback SET outcome='partial', rating=3, would_repeat=NULL, "
               "skip_reason='Không đủ thời gian' WHERE feedback_id=2")
    profile = dict(minutes_per_session=45, available_equipment=["Dumbbell", "Bands"],
                   preferred_equipment=["Dumbbell"])
    logs, idx = health_repo.workout_feedback_logs(cur, 1, "alias_u1", planning_profile=profile)
    assert (logs, idx) == ([], 1)
    assert profile == dict(minutes_per_session=40, available_equipment=["Bands"], preferred_equipment=[])
    eligible = health_repo.consented_retrain_feedback(cur)
    assert len(eligible) == 1 and eligible[0]["satisfaction"] == 3
    assert eligible[0]["completed"] == eligible[0]["skipped"] == 0
    assert "skip_reason" not in eligible[0] and "comment" not in eligible[0]
    assert health_repo.feedback_consent_summary(cur)["consented_eligible_rows"] == 1

    db.execute("UPDATE exercise_feedback SET outcome='completed', skip_reason=NULL, fatigue=4 WHERE feedback_id=2")
    logs, idx = health_repo.workout_feedback_logs(cur, 1, "alias_u1")
    assert idx == 1 and len(logs) == 1
    assert logs[0]["completed"] == 1 and logs[0]["satisfaction"] == 3 and logs[0]["post_fatigue"] == 4

    # Withdrawing consent immediately excludes rows from retrain export.
    db.execute("UPDATE user_profiles SET training_consent=0 WHERE account_id=1")
    assert health_repo.consented_retrain_feedback(cur) == []
    db.close()
