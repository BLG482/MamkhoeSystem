from pathlib import Path

from pymysql.err import ProgrammingError

SCHEMA = Path(__file__).resolve().parents[2] / "sql" / "06_exercise_media.sql"
SOURCE_SCHEMA = SCHEMA.with_name("07_exercise_media_sources.sql")


def credits(cur):
    try:
        cur.execute("""SELECT m.media_url, s.source_name, s.source_url, s.source_title, s.author,
                       s.license_name, s.license_url FROM exercise_media_sources s
                       JOIN exercise_media m ON m.public_id=s.public_id""")
    except ProgrammingError as exc:
        if exc.args[0] != 1146:
            raise
        return {}
    return {row.pop("media_url"): row for row in cur.fetchall()}


def all_media(cur):
    try:
        cur.execute("SELECT exercise_id, media_type, media_url FROM exercise_media")
    except ProgrammingError as exc:
        if exc.args[0] != 1146:
            raise
        return {}
    result = {}
    for row in cur.fetchall():
        result.setdefault(row["exercise_id"], {})[row["media_type"]] = row["media_url"]
    return result


def ensure_table(cur):
    try:
        cur.execute("SELECT 1 FROM exercise_media LIMIT 1")
    except ProgrammingError as exc:
        if exc.args[0] != 1146:
            raise
        cur.execute(SCHEMA.read_text(encoding="utf-8"))


def get_slot(cur, exercise_id, slot, lock=False):
    cur.execute(
        """SELECT e.exercise_id, m.public_id, m.media_url FROM exercises e
           LEFT JOIN exercise_media m ON m.exercise_id=e.exercise_id AND m.media_type=%s
           WHERE e.exercise_id=%s""" + (" FOR UPDATE" if lock else ""),
        (slot, exercise_id),
    )
    return cur.fetchone()


def replace(cur, exercise_id, slot, asset):
    cur.execute("DELETE FROM exercise_media WHERE exercise_id=%s AND media_type=%s", (exercise_id, slot))
    if asset:
        cur.execute(
            "INSERT INTO exercise_media (exercise_id, media_type, media_url, public_id) VALUES (%s,%s,%s,%s)",
            (exercise_id, slot, asset["secure_url"], asset["public_id"]),
        )
