"""Move and swap whole sessions through the plans API, including persisted feedback."""
from contextlib import contextmanager
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.services import recommendation_service
from test_health import Cursor


@pytest.fixture
def schedule(monkeypatch, isolated_api_startup):
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.executescript("""
        CREATE TABLE accounts(account_id PRIMARY KEY);
        INSERT INTO accounts VALUES (1),(2);
        CREATE TABLE plans(plan_id PRIMARY KEY,account_id,domain,status,period_start,period_end,
            row_version,validation_snapshot,is_current,applied_at);
        INSERT INTO plans VALUES (3,1,'workout','applied','2026-12-30','2027-01-05',1,
            '{"sessions":[{"seconds":100},{"seconds":200},{"seconds":300}],"model_version":"v3"}',1,NULL);
        CREATE TABLE planned_sessions(planned_session_id PRIMARY KEY,plan_id,session_key,
            scheduled_date,session_order);
        INSERT INTO planned_sessions VALUES (7,3,'a','2026-12-30',1),(8,3,'b','2027-01-01',2),
            (9,3,'c','2027-01-03',3);
        CREATE TABLE planned_exercises(planned_exercise_id PRIMARY KEY,planned_session_id,exercise_order);
        INSERT INTO planned_exercises VALUES (10,7,1),(11,8,1),(12,9,1);
        CREATE TABLE exercise_feedback(feedback_id PRIMARY KEY,account_id,planned_exercise_id,
            rating,outcome,difficulty,fatigue,would_repeat,skip_reason,comment);
        INSERT INTO exercise_feedback VALUES (30,1,10,1,'partial',3,4,0,NULL,'hard'),
            (31,1,11,5,'completed',1,2,1,NULL,'good');
        CREATE TABLE plan_feedback(account_id,plan_id,rating,comment,withdrawn_at);
        INSERT INTO plan_feedback VALUES (1,3,4,'week',NULL);
    """)
    db.create_function("NOW", 0, lambda: "2026-12-30 12:00:00")
    db.row_factory = lambda cur, row: dict(zip((col[0] for col in cur.description), row))

    @contextmanager
    def transaction():
        with db:
            yield db.cursor(Cursor)

    user = {"account_id": 1}
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: user)
    monkeypatch.setattr(recommendation_service, "db_transaction", transaction)
    monkeypatch.setattr(recommendation_service, "db_connection", transaction)
    with TestClient(app) as client:
        yield client, db, user
    db.close()


def move(client, target, key="a", version=1):
    return client.put(f"/api/plans/3/sessions/{key}/date", json={
        "target_date": target, "expected_row_version": version,
    })


def test_move_swap_and_reload(schedule):
    client, db, _ = schedule
    feedback = db.execute("SELECT * FROM exercise_feedback ORDER BY feedback_id").fetchall()
    moved = move(client, "2027-01-05").json()
    assert moved["row_version"] == 2
    assert [s["session_key"] for s in moved["sessions"]] == ["b", "c", "a"]
    assert moved["validation_snapshot"]["rest_dates"] == [
        "2026-12-30", "2026-12-31", "2027-01-02", "2027-01-04"
    ]
    assert move(client, "2027-01-01").status_code == 409
    swapped = move(client, "2027-01-01", version=2).json()
    assert swapped == client.get("/api/plans/3").json()
    assert swapped["row_version"] == 3
    assert swapped["validation_snapshot"]["rest_dates"] == moved["validation_snapshot"]["rest_dates"]
    assert [row["seconds"] for row in swapped["validation_snapshot"]["sessions"]] == [100, 300, 200]
    assert [(s["session_order"], s["scheduled_date"], s["planned_session_id"])
            for s in swapped["sessions"]] == [
        (1, "2027-01-01", 7), (2, "2027-01-03", 9), (3, "2027-01-05", 8)
    ]
    assert swapped["sessions"][0]["exercises"][0]["feedback"]["rating"] == 1
    assert swapped["sessions"][2]["exercises"][0]["feedback"]["rating"] == 5
    assert swapped["feedback"] == {"rating": 4, "comment": "week"}
    assert db.execute("SELECT * FROM exercise_feedback ORDER BY feedback_id").fetchall() == feedback


def test_preview_and_noop(schedule):
    client, db, _ = schedule
    db.execute("UPDATE plans SET status='preview', is_current=0")
    assert move(client, "2026-12-30").json()["row_version"] == 1
    assert move(client, "2026-12-31").json()["row_version"] == 2
    assert client.post("/api/plans/3/apply", json={"expected_row_version": 1}).status_code == 409
    applied = client.post("/api/plans/3/apply", json={"expected_row_version": 2}).json()
    assert applied["status"] == "applied" and applied["row_version"] == 3
    assert applied["sessions"][0]["scheduled_date"] == "2026-12-31"


def test_reject_invalid_changes(schedule):
    client, db, user = schedule
    for day in ("2026-12-29", "2027-01-06"):
        assert move(client, day).status_code == 400
    assert move(client, "2026-12-31", "missing").status_code == 404
    assert move(client, "invalid").status_code == 422
    user["account_id"] = 2
    assert move(client, "2026-12-31").status_code == 404
    user["account_id"] = 1
    for status in ("replaced", "stopped"):
        db.execute("UPDATE plans SET status=?", (status,))
        assert move(client, "2026-12-31").status_code == 400
    db.execute("UPDATE plans SET domain='nutrition',status='applied'")
    assert move(client, "2026-12-31").status_code == 404
    assert db.execute("SELECT row_version FROM plans").fetchone()["row_version"] == 1
