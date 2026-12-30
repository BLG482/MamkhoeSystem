"""Calendar days for the Vietnamese journal. MySQL measurement timestamps are UTC."""
from datetime import date, datetime, timedelta, timezone

VIETNAM = timezone(timedelta(hours=7))


def local_today() -> date:
    return datetime.now(VIETNAM).date()


def week_logs(rows: list[dict], field: str, today: date) -> list[dict]:
    start = today - timedelta(days=6)
    result = []
    for row in rows:
        try:
            day = date.fromisoformat(str(row.get(field) or row.get("date"))[:10])
        except ValueError:
            continue
        if start <= day <= today:
            result.append(row)
    return result


def daily_weights(rows: list[dict]) -> list[tuple[datetime, float]]:
    """Use the last measurement each day, breaking timestamp ties by database id."""
    latest = {}
    for row in rows:
        raw = str(row.get("measured_at") or row.get("measuredAt") or "")
        weight = row.get("weight_kg") if row.get("weight_kg") is not None else row.get("weightKg")
        if weight is None:
            continue
        try:
            stamp = datetime.fromisoformat(raw)
            if stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=timezone.utc)
            stamp = stamp.astimezone(VIETNAM)
            key = (stamp, int(row.get("measurement_id") or 0))
            value = float(weight)
        except (TypeError, ValueError, OverflowError):
            continue
        day = datetime.combine(stamp.date(), datetime.min.time())
        if day not in latest or key > latest[day][0]:
            latest[day] = (key, value)
    return [(day, latest[day][1]) for day in sorted(latest)]
