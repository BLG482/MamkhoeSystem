"""Exercise the full preview/apply lifecycle without a live database or model."""
import sqlite3
from contextlib import contextmanager
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.processors.base import ProcessorOutput
from app.services import profile_service, recommendation_service as service
from test_ai_inputs import PROFILE, ROWS, WORKOUT
from test_health import Cursor


@pytest.fixture
def program_api(monkeypatch, isolated_api_startup):
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.row_factory = lambda cur, row: dict(zip((c[0] for c in cur.description), row))
    db.create_function("NOW", 0, lambda: "2026-01-01 12:00:00")
    db.executescript("""
        CREATE TABLE accounts(account_id PRIMARY KEY);
        INSERT INTO accounts VALUES(1),(2);
        CREATE TABLE user_goals(goal_id INTEGER PRIMARY KEY,account_id,domain,goal_type,status,
            starting_weight_kg,target_weight_kg,target_date,note,ended_at,row_version DEFAULT 1);
        CREATE TABLE workout_profiles(account_id PRIMARY KEY,experience_level,days_per_week,
            minutes_per_session,available_equipment,preferred_equipment,preferred_body_groups,injuries);
        CREATE TABLE recommendation_requests(request_id PRIMARY KEY,account_id,client_request_key,
            domain,request_type,goal_id,base_plan_id,period_start,period_end,input_snapshot,goal_snapshot,
            target_snapshot,processor_version,model_version,data_version,execution_status,result_code,
            error_message,response_snapshot,finished_at);
        CREATE TABLE plans(plan_id INTEGER PRIMARY KEY,account_id,request_id,goal_id,plan_key,revision,
            previous_plan_id,domain,period_start,period_end,source_program_ref,program_week_index,
            status,is_current,validation_snapshot,applied_at,stopped_at,row_version DEFAULT 1);
        CREATE TABLE planned_sessions(planned_session_id INTEGER PRIMARY KEY,plan_id,session_key,
            session_name,scheduled_date,session_order,estimated_duration_minutes);
        CREATE TABLE planned_exercises(planned_session_id,planned_exercise_id,exercise_order,
            source_exercise_ref,detail_snapshot);
        CREATE TABLE exercise_feedback(feedback_id,account_id,planned_exercise_id,rating,outcome,
            difficulty,fatigue,would_repeat,skip_reason,comment,updated_at);
        CREATE TABLE plan_feedback(account_id,plan_id,rating,comment,withdrawn_at);
        CREATE TABLE workout_logs(account_id,planned_session_id,planned_session_key,result,deleted_at);
    """)

    @contextmanager
    def connection():
        with db:
            yield db.cursor(Cursor)

    def recommend(payload):
        ctx = payload["context"]
        return ProcessorOutput(
            execution_status="passed", result_code="OK", processor_version="test", model_version="test",
            data_version="test", payload={"sessions": [dict(
                session_key=str(uuid4()), session_name=payload["profile"]["goal"], session_order=1,
                scheduled_date=ctx["period_start"], estimated_duration_minutes=25, exercises=[],
            )]},
        )

    user = {"account_id": 1}
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: user)
    monkeypatch.setattr(service.get_settings(), "WORKOUT_USER_SECRET", "test-only")
    monkeypatch.setattr(service, "db_transaction", connection)
    monkeypatch.setattr(service, "db_connection", connection)
    monkeypatch.setattr(profile_service, "db_transaction", connection)
    monkeypatch.setattr(service.profile_repo, "get_profile", lambda *_: PROFILE)
    monkeypatch.setattr(service.profile_repo, "list_measurements", lambda *_: ROWS)
    monkeypatch.setattr(service.workout_processor, "recommend", recommend)
    with TestClient(app) as client:
        yield client, db, user
    db.close()


def start(client, goal="muscle_gain", minutes=30):
    body = dict(period_start="2026-01-01", client_request_key=str(uuid4()),
                program=dict(weeks=4, goal=goal, settings=dict(WORKOUT, minutes_per_session=minutes)))
    result = client.post("/api/recommendations/workout", json=body)
    assert result.status_code == 200, result.text
    assert client.post("/api/recommendations/workout", json=body).json() == result.json()
    return result.json()["plan"]


def apply(client, plan, confirm=False):
    return client.post(f"/api/plans/{plan['plan_id']}/apply", json={
        "expected_row_version": plan["row_version"], "confirm_goal_change": confirm,
    })


def following(client, plan, day):
    return client.post("/api/recommendations/workout", json={
        "continue_from_plan_id": plan["plan_id"], "period_start": day,
    })


def test_preview_is_silent_until_confirmed(program_api):
    client, db, _ = program_api
    first = start(client)
    assert not db.execute("SELECT * FROM user_goals").fetchone()
    assert not db.execute("SELECT * FROM workout_profiles").fetchone()
    current = apply(client, first).json()
    assert current["goal_id"] and current["program_week_index"] == 1
    other = start(client, "fat_loss", 45)
    assert other["sessions"][0]["session_name"] == "fat_loss"
    assert apply(client, other).status_code == 409
    assert db.execute("SELECT goal_type FROM user_goals").fetchone()["goal_type"] == "muscle_gain"
    assert db.execute("SELECT minutes_per_session FROM workout_profiles").fetchone()["minutes_per_session"] == 30
    new = apply(client, other, True).json()
    assert new["source_program_ref"] != current["source_program_ref"]
    assert new["program_week_index"] == 1 and new["goal_id"] != current["goal_id"]
    assert db.execute("SELECT status FROM user_goals WHERE goal_id=1").fetchone()["status"] == "stopped"
    assert db.execute("SELECT minutes_per_session FROM workout_profiles").fetchone()["minutes_per_session"] == 45


def test_continuation_and_completion(program_api):
    client, db, user = program_api
    current = apply(client, start(client)).json()
    user["account_id"] = 2
    assert following(client, current, "2026-01-08").status_code == 409
    user["account_id"] = 1
    assert following(client, current, "2026-01-07").status_code == 422
    db.execute("INSERT INTO workout_logs VALUES(1,NULL,?,'completed',NULL)",
               (current["sessions"][0]["session_key"],))
    stale = following(client, current, "2026-01-08").json()["plan"]
    for week, day in enumerate(("2026-01-08", "2026-01-15", "2026-01-22"), 2):
        preview = following(client, current, day).json()["plan"]
        assert preview["previous_plan_id"] == current["plan_id"]
        assert preview["source_program_ref"] == current["source_program_ref"]
        assert preview["goal_id"] == current["goal_id"] and preview["program_week_index"] == week
        assert client.get(f"/api/plans/{current['plan_id']}").json()["status"] == "applied"
        current = apply(client, preview).json()
        assert current["workout_progress"] == dict(total=week, completed=1, week_completed=0, goal_status="active")
        if week < 4:
            assert client.post(f"/api/plans/{current['plan_id']}/stop", json={"complete_program": True}).status_code == 400
    assert following(client, current, "2026-01-29").status_code == 409
    assert apply(client, stale).status_code == 409
    result = client.post(f"/api/plans/{current['plan_id']}/stop", json={"complete_program": True})
    assert result.json()["workout_progress"]["goal_status"] == "completed"
    assert client.get(f"/api/plans/{current['plan_id']}").json()["status"] == "stopped"
    assert db.execute("SELECT COUNT(*) AS n FROM workout_logs").fetchone()["n"] == 1


def test_existing_schedule_and_profile_edits(program_api):
    client, db, _ = program_api
    first = apply(client, start(client)).json()
    db.execute("UPDATE plans SET source_program_ref=NULL, validation_snapshot='{}'")
    outdated = following(client, first, "2026-01-08").json()["plan"]
    db.execute("UPDATE workout_profiles SET minutes_per_session=40")
    assert apply(client, outdated).status_code == 409
    next_week = following(client, first, "2026-01-12").json()["plan"]
    assert next_week["validation_snapshot"]["program"]["weeks"] == 8
    active = apply(client, next_week).json()
    assert active["program_week_index"] == 2
    assert active["workout_progress"]["total"] == 2
    assert client.patch(f"/api/goals/{active['goal_id']}", json={"status": "stopped"}).status_code == 200
    assert client.get(f"/api/plans/{active['plan_id']}").json()["status"] == "stopped"
    assert following(client, active, "2026-01-19").status_code == 409
