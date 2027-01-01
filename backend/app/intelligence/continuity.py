"""Personal diary continuity. Dates here refer to entry creation, not the planned date."""
from datetime import timedelta

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import balanced_accuracy_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


FEATURES = ("Số ngày ghi trong tuần", "Số ngày ghi tuần trước", "Số ngày ghi trong 4 tuần",
            "Số ngày trống liên tiếp", "Thay đổi so với tuần trước")
HISTORY_DAYS = 392
MIN_TRAIN = 16
TEST_WEEKS = 8


def _features(days, end):
    flags = [(end - timedelta(days=i)) in days for i in range(28)]
    recent, previous = sum(flags[:7]), sum(flags[7:14])
    return [recent, previous, sum(flags), flags.index(True) if any(flags) else 28,
            recent - previous, sum(flags[:4])]


def model_inputs(features):
    return features[:5], [features[0], features[3], features[5]]


def _examples(days, end):
    """Walk back in whole weeks. Every outcome window ends before the next prediction."""
    rows = []
    if not days:
        return rows
    first = min(days)
    cutoff = end - timedelta(days=7)
    while cutoff - timedelta(days=27) >= first:
        features = _features(days, cutoff)
        # A pause already underway for a week isn't a new interruption.
        if features[0]:
            paused = not any(cutoff + timedelta(days=i) in days for i in range(1, 8))
            rows.append((cutoff, features, int(paused)))
        cutoff -= timedelta(days=7)
    return rows[::-1]


def fit_pair(days, train, validation_start):
    """Slide the logistic training window only. Keep the forest on weekly samples.

    Overlapping samples are correlated, so eligibility and scoring still use whole,
    disjoint weeks. No label or feature reads any day past validation_start.
    """
    x, y = [], []
    cutoff = min(days) + timedelta(days=27)
    while cutoff + timedelta(days=7) <= validation_start:
        row = _features(days, cutoff)
        if row[0]:
            x.append(model_inputs(row)[1])
            y.append(int(not any(cutoff + timedelta(days=i) in days for i in range(1, 8))))
        cutoff += timedelta(days=1)
    forest = RandomForestClassifier(n_estimators=96, min_samples_leaf=2, max_depth=5,
                                    class_weight="balanced", random_state=42, n_jobs=1)
    baseline = make_pipeline(StandardScaler(), LogisticRegression(class_weight="balanced", random_state=42))
    forest.fit([model_inputs(row[1])[0] for row in train], [row[2] for row in train])
    return forest, baseline.fit(x, y)


def _forest_driver(model, values):
    """Sum parent-to-child shifts in class-1 vote along each actual tree path."""
    changes = np.zeros(len(values))
    for estimator in model.estimators_:
        tree = estimator.tree_
        node = 0
        while tree.children_left[node] != tree.children_right[node]:
            feature = tree.feature[node]
            child = tree.children_left[node] if values[feature] <= tree.threshold[node] else tree.children_right[node]
            before, after = tree.value[node, 0], tree.value[child, 0]
            changes[feature] += after[1] / after.sum() - before[1] / before.sum()
            node = child
    index = int(np.argmax(abs(changes)))
    if abs(changes[index]) < 1e-8:
        return None
    return {"feature": FEATURES[index], "days": values[index], "direction": "up" if changes[index] > 0 else "down"}


def _compare(days, end, values):
    rows = _examples(days, end)
    result = {"status": "insufficient", "weeks": len(rows), "required": MIN_TRAIN + TEST_WEEKS}
    if len(rows) < result["required"]:
        return result
    train, validation = rows[:-TEST_WEEKS], rows[-TEST_WEEKS:]
    y = [r[2] for r in train]
    vx, vy = [model_inputs(r[1]) for r in validation], [r[2] for r in validation]
    if min(y.count(0), y.count(1)) < 3 or min(vy.count(0), vy.count(1)) < 2:
        return dict(result, status="one_sided")
    forest, baseline = fit_pair(days, train, validation[0][0])
    scores = [balanced_accuracy_score(vy, m.predict(features))
              for m, features in zip((forest, baseline), zip(*vx))]
    result.update(validation=TEST_WEEKS, train=len(train), forest=round(float(scores[0]), 3),
                  logistic=round(float(scores[1]), 3))
    if min(scores) < .60:
        return dict(result, status="weak")
    inputs = model_inputs(values)
    votes = [int(m.predict([x])[0]) for m, x in zip((forest, baseline), inputs)]
    if votes[0] != votes[1]:
        return dict(result, status="disagree")
    return dict(result, status="ready", pause=bool(votes[0]), driver=_forest_driver(forest, inputs[0]))


def continuity(days, today):
    # A partially elapsed day can break a gap, but cannot count as a missed day.
    end = today - timedelta(days=1)
    complete = {d for d in days if today - timedelta(days=HISTORY_DAYS) <= d <= end}
    values = _features(complete, end)
    recent, previous, observed = values[:3]
    gap = (end - max(complete)).days if complete else None
    resumed = today in days
    span = (end - min(complete)).days + 1 if complete else 0
    level = "unknown"
    model = {"status": "not_applicable"}
    if span >= 14 and len(complete) >= 4:
        if gap >= 7:
            level = "returned" if resumed else "paused"
        elif resumed:
            level = "recorded"
        else:
            model = _compare(complete, end, values)
            if model["status"] == "ready":
                level = "high" if model["pause"] else "low"
            elif (gap >= 4 and previous >= 3) or (gap >= 3 and previous - recent >= 3):
                level = "high"
            elif gap >= 3 or previous - recent >= 2:
                level = "watch"
            elif observed >= 8 and recent >= 3:
                level = "low"
    return {"level": level, "recent": recent, "previous": previous, "observed": observed,
            "gap": gap, "recorded_today": resumed, "span": span, "model": model}


def _estimate(points, day):
    # Downweight older observations; elapsed calendar time matters for irregular logs.
    last = points[-1][0]
    x = np.array([(d - last).days / 7 for d, _ in points])
    y = np.array([v for _, v in points])
    model = Ridge(alpha=1.5).fit(x[:, None], y, sample_weight=np.exp(x / 4))
    return float(model.predict([[(day - last).days / 7]])[0])


def weight_outlook(points, today):
    series = [(d, w) for d, w in points if today - timedelta(days=55) <= d <= today]
    result = {"status": "insufficient", "count": len(series)}
    if not series:
        return result
    last_day, last_value = series[-1]
    result.update(last_day=last_day, last_value=last_value)
    if (today - last_day).days > 7:
        return dict(result, status="stale")
    if any(not 30 <= w <= 250 for _, w in series):
        return dict(result, status="outside")
    if len(series) < 5 or (last_day - series[0][0]).days < 14:
        return result
    if any(abs(w - prev) > max(3, prev * .08) and (d - pd).days <= 7
           for (pd, prev), (d, w) in zip(series, series[1:])):
        return dict(result, status="review")
    target = last_day + timedelta(days=7)
    if target <= today:
        return dict(result, status="stale")
    forecast = _estimate(series, target)
    if not 30 <= forecast <= 250:
        return dict(result, status="outside")
    # Only compare forecasts with a measurement exactly seven days later.
    by_day = dict(series)
    errors = []
    for i, (d, _) in enumerate(series):
        test_day = d + timedelta(days=7)
        if i >= 4 and (d - series[0][0]).days >= 14 and test_day in by_day:
            errors.append(abs(_estimate(series[:i+1], test_day) - by_day[test_day]))
    return dict(result, status="ready", target=target, estimate=round(forecast, 1),
                comparisons=len(errors), mae=round(float(np.mean(errors)), 2) if len(errors) >= 3 else None)


def priorities(rhythm, weight, meals, workouts):
    """One explanation and a reversible next step per matched rule, highest priority first."""
    items = []

    def add(rank, title, reason, action, href):
        items.append(dict(rank=rank, title=title, reason=reason, action=action, href=href))

    if weight["status"] in ("review", "outside"):
        add(1, "Kiểm tra số đo", "Dữ liệu thay đổi mạnh hoặc ngoài phạm vi dự báo. Ước tính tạm dừng.",
            "Xem số đo", "/tien-do#can-nang")
    if rhythm["level"] == "paused":
        add(2, "Bắt đầu lại từ hôm nay", f"Đã có {rhythm['gap']} ngày trọn vẹn không tạo nhật ký mới.",
            "Mở nhật ký ăn uống", "/nhat-ky/an-uong")
    elif rhythm["level"] in ("high", "watch"):
        add(2, "Giữ nhịp ghi chép", f"Trong 7 ngày vừa qua bạn tạo nhật ký vào {rhythm['recent']} ngày, tuần trước là {rhythm['previous']} ngày.",
            "Xem nhật ký", "/nhat-ky/an-uong")
    if workouts["skipped"] >= 2 or workouts["partial"] >= 2:
        add(3, "Xem lại các buổi tập", f"Trong lịch tuần qua có {workouts['partial']} buổi tập một phần và {workouts['skipped']} buổi đánh dấu bỏ qua.",
            "Mở nhật ký tập", "/nhat-ky/tap-luyen")
    if meals["skipped"] >= 2:
        add(4, "Xem lại các bữa đã bỏ qua", f"Bạn đã đánh dấu bỏ qua {meals['skipped']}/{meals['due']} bữa theo kế hoạch trong tuần qua.",
            "Mở nhật ký ăn uống", "/nhat-ky/an-uong")
    if weight["status"] in ("insufficient", "stale"):
        add(5, "Bổ sung số đo", "Dự báo cần ít nhất 5 ngày cân trải trên 14 ngày và số đo mới trong 7 ngày qua.",
            "Ghi số đo", "/tien-do#can-nang")
    return sorted(items, key=lambda item: item["rank"])[:3]
