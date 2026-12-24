"""Optional integration suite using local LightGBM artifacts and the actual HTTP service."""
import socket
import sqlite3
import threading
import time
from datetime import date

import pytest
import uvicorn

from app.processors.workout_processor import WorkoutProcessor, validate_week
from app.repositories import plan_repo
from workout_service.main import Settings, app
from test_ai_inputs import example_inputs

pytestmark = pytest.mark.skipif(
    not (Settings().workout_ai_root / "models/v1/model.txt").exists(),
    reason="Local workout model not installed",
)


@pytest.fixture(scope="module")
def endpoint():
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning", loop="asyncio"))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 90
            while thread.is_alive() and not server.started and time.monotonic() < deadline:
                time.sleep(0.05)
            assert server.started
            yield f"http://127.0.0.1:{port}/recommend"
        finally:
            server.should_exit = True
            thread.join(timeout=10)


class Cursor(sqlite3.Cursor):
    def execute(self, sql, args=()):
        return super().execute(sql.replace("%s", "?"), args)


def check_storage(sessions):
    db = sqlite3.connect(":memory:")
    db.executescript("""
        CREATE TABLE planned_sessions(planned_session_id INTEGER PRIMARY KEY,plan_id,session_key,
            session_name,scheduled_date,session_order,estimated_duration_minutes);
        CREATE TABLE planned_exercises(planned_session_id,exercise_key,exercise_order,source_exercise_ref,
            exercise_name,prescription_type,sets,reps_min,reps_max,duration_seconds,rest_seconds,
            weight_kg,detail_snapshot);
    """)
    cur = db.cursor(Cursor)
    for session in sessions:
        sid = plan_repo.insert_planned_session(cur, 1, session)
        for ex in session["exercises"]:
            plan_repo.insert_planned_exercise(cur, sid, ex)
    expected = sum(len(s["exercises"]) for s in sessions)
    assert db.execute("SELECT count(detail_snapshot) FROM planned_exercises").fetchone()[0] == expected
    db.close()


@pytest.mark.parametrize("days", [2, 3, 4, 5])
def test_real_week(endpoint, days):
    request = example_inputs()[1]
    request["profile"]["days_per_week"] = days
    output = WorkoutProcessor()._call_external_ai(endpoint, request, 30)
    assert output.execution_status == "passed", output
    sessions = output.payload["sessions"]
    assert len(sessions) == days
    assert len(set(output.payload["rest_dates"]) | {s["scheduled_date"] for s in sessions}) == 7
    for s in sessions:
        assert s["estimated_duration_minutes"] <= 30
        for ex in s["exercises"]:
            assert ex["detail_snapshot"]["equipment"] == "Body Only"
    for a, b in zip(sessions, sessions[1:]):
        if (date.fromisoformat(b["scheduled_date"]) - date.fromisoformat(a["scheduled_date"])).days == 1:
            assert not {e["detail_snapshot"]["body_group"] for e in a["exercises"]}.intersection(
                e["detail_snapshot"]["body_group"] for e in b["exercises"])
    check_storage(sessions)
    with pytest.raises(ValueError):
        validate_week({"sessions": sessions[:-1]}, request)


def test_exclusions(endpoint):
    request = example_inputs()[1]
    request["profile"].update(injuries=["knee"], preferred_body_groups=["Quadriceps"])
    request["context"]["exclude_exercise_ids"] = ["megagym_000962"]
    output = WorkoutProcessor()._call_external_ai(endpoint, request, 30)
    assert output.execution_status == "passed", output
    assert "Quadriceps" in output.validation_snapshot["unavailable_preferences"]
    for s in output.payload["sessions"]:
        for ex in s["exercises"]:
            assert ex["source_exercise_ref"] != "megagym_000962"
            assert ex["detail_snapshot"]["body_part"] not in {"Quadriceps", "Hamstrings"}
    request["context"]["exclude_exercise_ids"] = [e["exercise_id"] for e in app.state.engine.catalog]
    result = WorkoutProcessor()._call_external_ai(endpoint, request, 30)
    assert result.execution_status == "infeasible" and not result.payload
