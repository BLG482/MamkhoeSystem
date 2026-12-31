"""Admin API with an in-memory SQL store and a temporary copy of the real AI catalog."""
from contextlib import contextmanager
import sqlite3
from types import SimpleNamespace

from fastapi.testclient import TestClient
import httpx
import pytest

from app.core.deps import get_current_user
from app.main import app as backend
from app.repositories import exercise_repo
from app.schemas.exercises import ExerciseInput
from app.services import exercise_service as service
from test_ai_inputs import example_inputs
from test_weekly import service_base
from workout_service.main import app as workout


class Cursor(sqlite3.Cursor):
    def execute(self, sql, args=()):
        return super().execute(sql.replace("%s", "?").replace(" FOR UPDATE", ""), args)

    def executemany(self, sql, args):
        return super().executemany(sql.replace("%s", "?"), args)


@pytest.fixture
def catalog_db(monkeypatch):
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.row_factory = lambda cur, row: dict(zip((d[0] for d in cur.description), row))
    schema = exercise_repo.SCHEMA.read_text(encoding="utf-8").split(" ENGINE=")[0]
    schema = schema.replace("BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY", "INTEGER PRIMARY KEY")
    db.execute(schema)
    db.executescript("""
        CREATE TABLE planned_exercises (planned_exercise_id INTEGER PRIMARY KEY, source_exercise_ref TEXT);
        CREATE TABLE exercise_feedback (planned_exercise_id INTEGER, rating INTEGER, outcome TEXT);
    """)

    @contextmanager
    def connection():
        with db:
            yield db.cursor(Cursor)

    monkeypatch.setattr(service, "db_connection", connection)
    monkeypatch.setattr(service, "db_transaction", connection)
    yield db
    db.close()


def test_admin_exercises(catalog_db, service_base, monkeypatch, tmp_path):
    engine = workout.state.engine
    for attr in ("catalog", "catalog_path", "display_names", "data_version"):
        monkeypatch.setattr(engine, attr, getattr(engine, attr))
    monkeypatch.setattr(engine, "root", tmp_path)
    monkeypatch.setattr(engine, "active_model_dir", tmp_path / "models/v3_feedback")
    path = tmp_path / "Data/processed/clean_exercises.csv"
    path.parent.mkdir(parents=True)
    original = engine.catalog_path.read_bytes()
    path.write_bytes(original)
    engine.load_catalog()
    monkeypatch.setattr(workout.state, "catalog_secret", b"test-key")
    settings = SimpleNamespace(workout_ai_base_url=service_base, AI_TIMEOUT_SECONDS=10, WORKOUT_USER_SECRET="test-key")
    monkeypatch.setattr(service, "get_settings", lambda: settings)
    client = TestClient(backend)
    url = "/api/admin/exercises"
    assert client.get(url).status_code == 401
    monkeypatch.setitem(backend.dependency_overrides, get_current_user, lambda: {"role": "user"})
    assert client.get(url).status_code == 403
    monkeypatch.setitem(backend.dependency_overrides, get_current_user, lambda: {"role": "admin"})
    data = client.get(url).json()
    assert len(data["items"]) == 277 and data["sync_warning"] is None
    assert httpx.put(service_base + "/catalog", json=[]).status_code == 403
    assert path.read_bytes() == original

    request = example_inputs()[1]
    def week():
        return httpx.post(service_base + "/recommend", json=request, timeout=15).json()["payload"]["sessions"]

    first = week()[0]["exercises"][0]
    ref = first["source_exercise_ref"]
    item = next(i for i in data["items"] if i["exercise_id"] == ref)
    edit = {k: item[k] for k in ExerciseInput.model_fields}
    edit.update(name_vi="Bài tập thử", description="Hướng dẫn mới", revision=1)
    assert client.put(url + "/" + ref, json=edit).json()["sync_warning"] is None
    assert client.put(url + "/" + ref, json=edit).status_code == 409
    updated = week()[0]["exercises"][0]
    assert updated["exercise_name"] == "Bài tập thử"
    assert updated["detail_snapshot"]["description_display"]["text"] == "Hướng dẫn mới"
    matches = client.get(url, params={"search": "bai tap thu"}).json()["items"]
    assert [r["exercise_id"] for r in matches] == [ref]
    edit.update(is_active=False, revision=2)
    assert client.put(url + "/" + ref, json=edit).json()["active_count"] == 276
    assert ref not in {e["exercise_id"] for e in engine.catalog}
    assert all(e["source_exercise_ref"] != ref for day in week() for e in day["exercises"])
    assert client.put(url + "/" + ref, json={**edit, "revision": 3, "is_active": True}).json()["active_count"] == 277

    edit.pop("revision")
    edit.update(name="New training example", is_active=True)
    for invalid in ({"equipment": "unknown"}, {"exercise_id": ref}, {"rating": "10"}):
        assert client.post(url, json={**edit, **invalid}).status_code == 422
    settings.WORKOUT_USER_SECRET = "wrong"
    saved = client.post(url, json=edit)
    assert saved.status_code == 201 and saved.json()["sync_warning"]
    assert len(engine.catalog) == 277
    settings.WORKOUT_USER_SECRET = "test-key"
    assert client.post(url + "/sync").json()["sync_warning"] is None
    assert len(engine.catalog) == 278 and engine.catalog[-1]["has_rating"] == "0"
    assert week()
    new_id = saved.json()["exercise_id"]
    catalog_db.execute("INSERT INTO planned_exercises VALUES(1, ?)", (new_id,))
    catalog_db.executescript("""
        INSERT INTO exercise_feedback VALUES(1, 5, 'completed'), (1, 4, 'completed'), (1, NULL, 'skipped');
    """)
    result = client.get(url).json()["items"][-1]
    assert result["exercise_id"] == new_id
    assert result["feedback"]["average_rating"] == 4.5
    assert result["feedback"]["rating_count"] == 2
    assert result["feedback"]["skipped_count"] == 1
