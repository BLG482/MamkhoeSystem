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
def api(monkeypatch):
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
