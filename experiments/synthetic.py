"""Synthetic observations only. No database, accounts, or recommendation services."""
from datetime import date, timedelta
from random import Random

START, END = date(2026, 1, 1), date(2026, 12, 31)
WEEK = timedelta(days=7)
CUTOFF = END - 10 * WEEK
SEED = 20260101
COUNT = 36
STYLES = ("Ghi đều", "Ghi theo đợt", "Thất thường", "Hay gián đoạn", "Ít ghi", "Thường tập cuối tuần")


def generate(index):
    """Latent weekly routines change randomly. Labels are derived from actual entries."""
    rng = Random(SEED + index)
    uid = f"MK{index+1:02}"
    style = index % len(STYLES)
    # Within-subject persistence and spontaneous pauses differ across profiles.
    slowdown = (.06, .35, .22, .42, .23, .32)[style]
    sudden = (.01, .04, .14, .11, .06, .04)[style]
    rate = (.94, .84, .58, .79, .32, .81)[style]
    state = "normal"
    weight = rng.uniform(52, 87)
    drift = rng.uniform(-.035, .025)
    outcome = ((.84, .10, .06), (.18, .68, .14), (.14, .18, .68))[(index // 6) % 3]
    data = []
    for i in range((END - START).days + 1):
        d = START + timedelta(days=i)
        # Weekly blocks begin on the first Friday, plus a one-day warm-up.
        if i % 7 == 1:
            u = rng.random()
            if state == "away":
                state = "away" if u < .18 else "normal"
            elif state == "slowing":
                state = "away" if u < .71 else "normal"
            else:
                state = "away" if u < sudden else "slowing" if u < sudden + slowdown else "normal"
        p = rate
        if state == "away":
            p = .008
        elif state == "slowing":
            p *= .85 if (i-1) % 7 <= 1 else .065
        food, workout, minutes = "", "", None
        if rng.random() < p:
            if rng.random() < (.92 if style == 5 and d.weekday() >= 5 else .34):
                workout = rng.choices(["completed", "partial", "skipped"], outcome)[0]
                if workout != "skipped":
                    minutes = max(6, round(rng.gauss(44 if workout == "completed" else 26, 6)))
            if not workout or rng.random() < .64:
                food = "skipped" if rng.random() < .09 else "logged"
        if i % 63 == 0 and i:
            drift = rng.uniform(-.035, .025)
        weight += drift + rng.gauss(0, .055)
        measure = rng.random() < (.12 if style == 4 else .54) or (style != 4 and d.weekday() == 3)
        value = round(weight + rng.gauss(0, .32), 1) if measure else None
        data.append(dict(profile=uid, day=d, food=food, workout=workout, minutes=minutes,
                         weight_kg=value, injected=False))
    # Six disjoint windows. Rotate large errors, moderate errors and controls.
    for block in range(6):
        stop = len(data) - block * 56
        latest = next((r for r in reversed(data[stop-56:stop]) if r["minutes"]), None)
        mode = (index + block) % 4
        if latest and mode < 2:
            latest["minutes"] += 95 if mode == 0 else 32
            latest["injected"] = True
    return data
