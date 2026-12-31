from pathlib import Path

from pymysql.err import ProgrammingError

from app.schemas.exercises import CatalogRow, ExerciseInput

SCHEMA = Path(__file__).resolve().parents[2] / "sql" / "05_exercises.sql"
COLUMNS = ", ".join(CatalogRow.model_fields)
INSERT = f"INSERT INTO exercises ({COLUMNS}) VALUES ({', '.join(['%s'] * len(CatalogRow.model_fields))})"


def initialized(cur):
    try:
        cur.execute("SELECT 1 FROM exercises LIMIT 1")
    except ProgrammingError as exc:
        if exc.args[0] != 1146:
            raise
        cur.execute(SCHEMA.read_text(encoding="utf-8"))
        return False
    return bool(cur.fetchone())


def insert(cur, rows):
    cur.executemany(INSERT, [tuple(getattr(row, k) for k in CatalogRow.model_fields) for row in rows])


def update(cur, exercise_id, item):
    assignments = ", ".join(f"{key}=%s" for key in ExerciseInput.model_fields)
    cur.execute(
        f"UPDATE exercises SET {assignments}, revision=revision+1 WHERE exercise_id=%s AND revision=%s",
        (*[getattr(item, k) for k in ExerciseInput.model_fields], exercise_id, item.revision),
    )
    return cur.rowcount == 1


def catalog(cur, lock=False):
    cur.execute(f"SELECT {COLUMNS}, revision FROM exercises ORDER BY catalog_order" + (" FOR UPDATE" if lock else ""))
    rows = cur.fetchall()
    for row in rows:
        row["is_active"] = bool(row["is_active"])
    return rows


def feedback(cur):
    cur.execute("""
        SELECT e.source_exercise_ref AS exercise_id, COUNT(*) AS feedback_count,
               COUNT(f.rating) AS rating_count, ROUND(AVG(f.rating), 2) AS average_rating,
               SUM(CASE WHEN f.outcome = 'completed' THEN 1 ELSE 0 END) AS completed_count,
               SUM(CASE WHEN f.outcome = 'skipped' THEN 1 ELSE 0 END) AS skipped_count
        FROM exercise_feedback f
        JOIN planned_exercises e ON e.planned_exercise_id = f.planned_exercise_id
        GROUP BY e.source_exercise_ref
    """)
    return {r["exercise_id"]: r for r in cur.fetchall()}
