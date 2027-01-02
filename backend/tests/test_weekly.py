"""Optional integration suite using local LightGBM V3 Feedback artifacts and the actual HTTP service."""
from datetime import date
import json
import shutil
import socket
import sqlite3
import threading
import time

import httpx
import pytest
import uvicorn

from app.processors.workout_processor import WorkoutProcessor, validate_week
from app.repositories import plan_repo
from workout_service.main import BUNDLE, Settings, app, ensure_workout_root
from workout_service.retrain import _activation_blockers
from test_ai_inputs import example_inputs

pytestmark = pytest.mark.skipif(
    not BUNDLE.exists() and not (Settings().workout_ai_root / "models/v3_feedback/model.txt").exists(),
    reason="Local or bundled workout V3 feedback model not installed",
)


@pytest.fixture(scope="module")
def service_base():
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
            yield f"http://127.0.0.1:{port}"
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


def test_health_and_metrics_v3(service_base):
    health = httpx.get(f"{service_base}/health", timeout=10).json()
    assert health["feature_count"] == 32
    assert health["uses_feedback_history"] is True
    assert health["catalog_size"] == 277

    metrics = httpx.get(f"{service_base}/metrics", timeout=10).json()
    reports = metrics["reports"]
    assert reports["offline_metrics"]["metrics"]["lightgbm_v2"]["ndcg@5"] > reports["offline_metrics"]["metrics"]["personalized_rule_baseline"]["ndcg@5"]
    assert reports["feedback_loop"]["cold_start_retention"]["feedback_v3_ndcg@5"] >= 0.9
    assert reports["drift"]["scenario_4_catalog_drift_zero_shot"]["zero_shot_errors"] == 0


@pytest.mark.parametrize("days", [2, 3, 4, 5])
def test_real_week(service_base, days):
    request = example_inputs()[1]
    request["profile"]["days_per_week"] = days
    output = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert output.execution_status == "passed", output
    assert output.validation_snapshot["uses_feedback_history"] is True
    assert output.validation_snapshot["adaptation_mode"] == "cold_start"
    sessions = output.payload["sessions"]
    assert len(sessions) == days
    assert len(set(output.payload["rest_dates"]) | {s["scheduled_date"] for s in sessions}) == 7
    for s in sessions:
        assert s["estimated_duration_minutes"] <= 30
        for ex in s["exercises"]:
            assert ex["detail_snapshot"]["equipment"] == "Body Only"
            assert ex["detail_snapshot"]["body_group_vi"]
    for a, b in zip(sessions, sessions[1:]):
        if (date.fromisoformat(b["scheduled_date"]) - date.fromisoformat(a["scheduled_date"])).days == 1:
            assert not {e["detail_snapshot"]["body_group"] for e in a["exercises"]}.intersection(
                e["detail_snapshot"]["body_group"] for e in b["exercises"]
            )
    check_storage(sessions)
    with pytest.raises(ValueError):
        validate_week({"sessions": sessions[:-1]}, request)


def test_exclusions(service_base):
    request = example_inputs()[1]
    request["profile"].update(injuries=["knee"], preferred_body_groups=["Quadriceps"])
    request["context"]["exclude_exercise_ids"] = ["megagym_000962"]
    output = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert output.execution_status == "passed", output
    assert "Quadriceps" in output.validation_snapshot["unavailable_preferences"]
    for s in output.payload["sessions"]:
        for ex in s["exercises"]:
            assert ex["source_exercise_ref"] != "megagym_000962"
            assert ex["detail_snapshot"]["body_part"] not in {"Quadriceps", "Hamstrings"}
    request["context"]["exclude_exercise_ids"] = [e["exercise_id"] for e in app.state.engine.catalog]
    result = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert result.execution_status == "infeasible" and not result.payload


def test_online_feedback_adaptation_and_time_decay(service_base):
    request = example_inputs()[1]
    request["profile"].update(
        minutes_per_session=45,
        available_equipment=["Dumbbell", "Barbell", "Bands"],
    )
    first = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert first.execution_status == "passed"
    day1_exercises = first.payload["sessions"][0]["exercises"]
    disliked = day1_exercises[0]

    logs = []
    for idx, ex in enumerate(day1_exercises):
        snap = ex["detail_snapshot"]
        is_skip = idx == 0
        logs.append({
            "user_id": request["profile"]["user_id"],
            "session_idx": 0,
            "exercise_id": ex["source_exercise_ref"],
            "body_group": snap["body_group"],
            "body_part": snap["body_part"],
            "equipment": snap["equipment"],
            "exercise_type": snap["exercise_type"],
            "completed": 0 if is_skip else 1,
            "skipped": 1 if is_skip else 0,
            "post_fatigue": 5.0 if is_skip else 2.0,
            "satisfaction": 1.0 if is_skip else 5.0,
        })

    request["context"].update(
        request_id="demo-session-adapted",
        user_logs=logs,
        current_session_idx=1,
        decay_rate=0.5,
    )
    adapted = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert adapted.execution_status == "passed"
    assert adapted.validation_snapshot["adaptation_mode"] == "personalized_with_feedback"
    assert adapted.validation_snapshot["feedback_history_sessions"] == 1
    assert adapted.validation_snapshot["feedback_history_rows"] == len(logs)
    next_day1_ids = [e["source_exercise_ref"] for e in adapted.payload["sessions"][0]["exercises"]]
    assert disliked["source_exercise_ref"] != next_day1_ids[0]


@pytest.mark.parametrize("held_out, cold_before, cold_after, live_after, expected", [
    (False, 0.90, 0.92, 1.00, ["insufficient_users"]),
    (True, 0.86, 0.87, 0.91, ["cold_below_minimum"]),
    (True, 0.93, 0.89, 0.75, ["cold_regression", "live_regression"]),
    (True, 0.90, 0.91, 0.89, ["live_regression"]),
    (True, 0.88, 0.88, 0.90, []),
    (True, 0.90, 0.92, 0.93, []),
])
def test_activation_blockers(held_out, cold_before, cold_after, live_after, expected):
    assert _activation_blockers(
        held_out=held_out, cold_before=cold_before, cold_after=cold_after,
        live_before=0.90, live_after=live_after, cold_min=0.88,
    ) == expected


@pytest.mark.parametrize("user_count", [1, 5])
def test_closed_loop_retrain_and_reload(service_base, user_count, monkeypatch):
    request = example_inputs()[1]
    request["profile"].update(minutes_per_session=45, available_equipment=["Dumbbell", "Barbell"])
    week = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert week.execution_status == "passed"
    exercises = week.payload["sessions"][0]["exercises"]
    assert len(exercises) >= 2

    operational_logs = []
    for idx, ex in enumerate(exercises):
        snap = ex["detail_snapshot"]
        is_skip = idx == 0
        operational_logs.append({
            "user_id": request["profile"]["user_id"],
            "session_idx": 0,
            "plan_id": 99,
            "context_fatigue": 3,
            "exercise_id": ex["source_exercise_ref"],
            "body_group": snap["body_group"],
            "body_part": snap["body_part"],
            "equipment": snap["equipment"],
            "exercise_type": snap["exercise_type"],
            "completed": 0 if is_skip else 1,
            "skipped": 1 if is_skip else 0,
            "post_fatigue": 5.0 if is_skip else 2.0,
            "satisfaction": 1.0 if is_skip else 5.0,
            "profile": request["profile"],
        })

    operational_logs = [
        {**entry, "user_id": uid, "profile": {**entry["profile"], "user_id": uid}}
        for uid in (f"test-{i}" for i in range(user_count))
        for entry in operational_logs
    ]
    def unexpected_activation(*args, **kwargs):
        raise AssertionError("Retrain must keep the active model in both test scenarios")

    monkeypatch.setattr(app.state.engine, "activate_model", unexpected_activation)
    history_path = app.state.engine.root / "reports/live_retrain_history.json"
    prior_history = history_path.read_text(encoding="utf-8") if history_path.exists() else None
    candidate_dir = None
    try:
        resp = httpx.post(
            f"{service_base}/retrain",
            json={
                "operational_logs": operational_logs,
                "decay_rate": 0.5,
                "sample_decay": 0.35,
                "activate": user_count == 1,
            },
            timeout=120,
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "retrained"
        candidate_dir = app.state.engine.root / body["candidate_model_dir"]
        if user_count == 1:
            assert body["quality_gate_passed"] is False
            assert "insufficient_users" in body["activation_blockers"]
            assert body["operational_data"]["held_out_users"] == 0
        else:
            assert "insufficient_users" not in body["activation_blockers"]
            assert body["eval_scope"] == "held_out_live_users"
            assert body["operational_data"]["held_out_users"] == 1
            assert body["operational_data"]["used_training_rows"] == 4 * len(exercises)
        assert body["activated"] is False
        assert body["active_model_version"] == body["previous_model_version"]
        assert body["metrics"]["cold_start_after_ndcg5"] >= 0.88
        assert body["operational_data"]["informative_queries"] >= 1
        assert (candidate_dir / "model.txt").exists()

        reloaded = httpx.post(f"{service_base}/reload", timeout=10).json()
        assert reloaded["status"] == "reloaded"
        assert reloaded["catalog_size"] == 277
    finally:
        if candidate_dir and candidate_dir.exists():
            shutil.rmtree(candidate_dir, ignore_errors=True)
        if prior_history is None:
            history_path.unlink(missing_ok=True)
        else:
            history_path.write_text(prior_history, encoding="utf-8")


def test_swap_exercise_v3_safety_and_selection(service_base):
    request = example_inputs()[1]
    request["profile"].update(
        minutes_per_session=45,
        available_equipment=["Dumbbell", "Barbell"],
        injuries=["knee"],
    )
    week = WorkoutProcessor()._call_external_ai(f"{service_base}/recommend", request, 30)
    assert week.execution_status == "passed"
    day1 = week.payload["sessions"][0]["exercises"]
    target = day1[0]
    snap = target["detail_snapshot"]
    session_ids = [ex["source_exercise_ref"] for ex in day1]
    week_ids = [ex["source_exercise_ref"] for s in week.payload["sessions"] for ex in s["exercises"]]

    swap_body = {
        "profile": request["profile"],
        "context": {
            "request_id": "test-swap-1",
            "target_body_group": snap["body_group"],
            "target_body_part": snap["body_part"],
            "replace_exercise_id": target["source_exercise_ref"],
            "exercise_order": target["exercise_order"],
            "session_exercise_ids": session_ids,
            "week_exercise_ids": week_ids,
            "exclude_exercise_ids": [],
            "session_movement_patterns": [
                ex["detail_snapshot"]["movement_pattern"]
                for ex in day1[1:]
                if ex["detail_snapshot"].get("movement_pattern")
            ],
            "fatigue": 3,
            "decay_rate": 0.5,
            "current_session_idx": 0,
            "user_logs": [],
            "max_alternatives": 5,
        },
    }
    resp = httpx.post(f"{service_base}/swap", json=swap_body, timeout=15)
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "swapped"
    assert data["alternatives"]
    assert data["replacement"]["source_exercise_ref"] == data["alternatives"][0]["source_exercise_ref"]
    allowed_equip = {"Body Only", "Dumbbell", "Barbell"}
    for alt in data["alternatives"]:
        assert alt["source_exercise_ref"] not in session_ids
        assert alt["detail_snapshot"]["equipment"] in allowed_equip
        assert alt["detail_snapshot"]["body_part"] not in {"Quadriceps", "Hamstrings"}
        assert alt["detail_snapshot"]["body_group"] == snap["body_group"]
        assert alt["detail_snapshot"]["body_group_vi"]
        assert alt["detail_snapshot"]["equipment_vi"]

    # A low rating only changes the owner's automatic swap, not another user's choices.
    first = data["replacement"]
    eid = first["source_exercise_ref"]
    fields = ("body_group", "body_part", "equipment", "exercise_type")
    log = {key: first["detail_snapshot"][key] for key in fields}
    log.update(user_id="other-user", exercise_id=eid, session_idx=0,
               completed=1, skipped=0, satisfaction=1, post_fatigue=3)
    swap_body["context"].update(user_logs=[log], current_session_idx=1)
    foreign = httpx.post(f"{service_base}/swap", json=swap_body, timeout=15).raise_for_status().json()
    assert foreign["replacement"]["source_exercise_ref"] == eid
    log["user_id"] = request["profile"]["user_id"]
    own = httpx.post(f"{service_base}/swap", json=swap_body, timeout=15).raise_for_status().json()
    assert own["replacement"]["source_exercise_ref"] != eid
    swap_body["context"]["preferred_exercise_id"] = eid
    manual = httpx.post(f"{service_base}/swap", json=swap_body, timeout=15).raise_for_status().json()
    assert manual["replacement"]["source_exercise_ref"] == eid

    # Picking a specific validated alternative returns that exact exercise.
    picked = data["alternatives"][-1]["source_exercise_ref"]
    swap_body["context"]["preferred_exercise_id"] = picked
    chosen = httpx.post(f"{service_base}/swap", json=swap_body, timeout=15).json()
    assert chosen["status"] == "swapped"
    assert chosen["replacement"]["source_exercise_ref"] == picked

    # Trying to force an excluded/unsafe exercise is rejected server-side.
    swap_body["context"]["preferred_exercise_id"] = target["source_exercise_ref"]
    rejected = httpx.post(f"{service_base}/swap", json=swap_body, timeout=15).json()
    assert rejected["status"] == "invalid_choice"
    assert rejected["replacement"] is None


def test_bundle_bootstrap_preserves_retrained_state(tmp_path):
    assert BUNDLE.is_file()
    (tmp_path / "models").mkdir(parents=True)
    (tmp_path / "reports").mkdir(parents=True)
    pointer = tmp_path / "models/active_model.json"
    history = tmp_path / "reports/live_retrain_history.json"
    pointer.write_text('{"model_dir": "models/v3_live_custom"}\n', encoding="utf-8")
    history.write_text('[{"status": "retrained"}]\n', encoding="utf-8")

    extracted = ensure_workout_root(tmp_path)
    assert extracted == tmp_path.resolve()
    assert (tmp_path / "models/v3_feedback/model.txt").is_file()
    assert (tmp_path / "Data/processed/clean_exercises.csv").is_file()
    assert (tmp_path / "Data/training/simulated_data.csv").is_file()
    assert (tmp_path / "config/workout_templates.json").is_file()
    assert (tmp_path / "src/candidate_filter.py").is_file()
    assert (tmp_path / "reports/offline_metrics.json").is_file()
    assert json.loads(pointer.read_text(encoding="utf-8"))["model_dir"] == "models/v3_live_custom"
    assert json.loads(history.read_text(encoding="utf-8"))[0]["status"] == "retrained"
