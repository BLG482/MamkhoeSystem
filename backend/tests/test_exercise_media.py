"""Exercise image lifecycle with a temporary SQL store and no external writes."""
from contextlib import contextmanager
from io import BytesIO
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_user
from app.main import app
from app.services import media_service as service

uploader = pytest.importorskip("cloudinary.uploader")
Image = pytest.importorskip("PIL.Image")
URL = "/api/admin/exercises/demo/media/start"
HEADERS = {"Content-Type": "image/png"}


class Cursor(sqlite3.Cursor):
    def execute(self, sql, args=()):
        return super().execute(sql.replace("%s", "?").replace(" FOR UPDATE", ""), args)


@pytest.fixture
def client(monkeypatch, isolated_api_startup):
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.row_factory = lambda cur, row: dict(zip((d[0] for d in cur.description), row))
    db.executescript("""
        CREATE TABLE exercises (exercise_id TEXT PRIMARY KEY);
        INSERT INTO exercises VALUES ('demo');
        CREATE TABLE exercise_media (exercise_id TEXT, media_type TEXT, media_url TEXT,
                                     public_id TEXT, PRIMARY KEY(exercise_id,media_type));
        CREATE TABLE exercise_media_sources (public_id TEXT PRIMARY KEY, source_name TEXT,
            source_url TEXT, source_title TEXT, author TEXT, license_name TEXT, license_url TEXT);
    """)

    @contextmanager
    def connection():
        with db:
            yield db.cursor(Cursor)

    monkeypatch.setattr(service, "db_connection", connection)
    monkeypatch.setattr(service, "db_transaction", connection)
    monkeypatch.setattr(service, "_credentials", lambda: {})
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: {"role": "admin"})
    with TestClient(app) as test_client:
        yield test_client
    db.close()


def png():
    data = BytesIO()
    Image.new("RGB", (35, 32), "green").save(data, "PNG")
    return data.getvalue()


def test_media_admin_only(client, monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: {"role": "user"})
    assert client.get("/api/exercise-media").json() == {}
    assert client.put(URL, content=png(), headers=HEADERS).status_code == 403
    assert client.delete(URL).status_code == 403


def test_media_validation(client):
    assert client.put(URL, content=b"fake", headers=HEADERS).status_code == 422
    assert client.put(URL, content=png(), headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.put(URL, content=b"0" * (service.MAX_BYTES+1), headers=HEADERS).status_code == 413
    assert client.put(URL.replace("demo", "absent"), content=png(), headers=HEADERS).status_code == 404
    assert client.put(URL.replace("start", "photo"), content=png(), headers=HEADERS).status_code == 422


def test_credits_follow_the_actual_asset(client):
    with service.db_transaction() as cur:
        cur.execute("INSERT INTO exercise_media VALUES ('demo','start','https://example.org/a','one')")
        cur.execute("""INSERT INTO exercise_media_sources VALUES
                    ('one', 'wger', 'https://example.org/source', 'Curl', 'Everkinetic', 'CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/')""")
    path = "/api/exercise-media?include_sources=true"
    result = client.get(path).json()
    assert result["images"] == client.get("/api/exercise-media").json()
    assert result["credits"][result["images"]["demo"]["start"]]["author"] == "Everkinetic"
    with service.db_transaction() as cur:
        cur.execute("UPDATE exercise_media SET public_id='two',media_url='https://example.org/b'")
    assert client.get(path).json()["credits"] == {}


def test_media_lifecycle(client, monkeypatch):
    destroyed = []

    def upload(file, public_id, **kwargs):
        assert Image.open(BytesIO(file[1])).format == "WEBP"
        return {"public_id": public_id, "secure_url": "https://example.org/" + public_id}

    def destroy(public_id, **kwargs):
        destroyed.append("https://example.org/" + public_id)
        return {"result": "ok"}

    monkeypatch.setattr(uploader, "upload", upload)
    monkeypatch.setattr(uploader, "destroy", destroy)
    first = client.put(URL, content=png(), headers=HEADERS).json()["url"]
    end = client.put(URL.replace("start", "end"), content=png(), headers=HEADERS).json()["url"]
    assert client.get("/api/exercise-media").json() == {"demo": {"start": first, "end": end}}
    assert client.put(URL, content=png(), headers=HEADERS).status_code == 409
    second = client.put(URL, content=png(), headers={**HEADERS, "X-Current-Media": first}).json()["url"]
    assert destroyed == [first] and first != second
    assert client.delete(URL, headers={"X-Current-Media": first}).status_code == 409
    assert client.delete(URL, headers={"X-Current-Media": second}).json()["url"] is None
    assert destroyed == [first, second]
    assert client.get("/api/exercise-media").json() == {"demo": {"end": end}}

    def failed_upload(*args, **kwargs):
        raise RuntimeError("private details")

    monkeypatch.setattr(uploader, "upload", failed_upload)
    result = client.put(URL.replace("start", "end"), content=png(), headers={**HEADERS, "X-Current-Media": end})
    assert result.status_code == 502 and "private details" not in result.text
    assert client.get("/api/exercise-media").json() == {"demo": {"end": end}}
