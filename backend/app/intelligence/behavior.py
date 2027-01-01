"""Descriptive patterns only. No persistent models or writes to the plan services."""
from collections import Counter
from datetime import timedelta
from itertools import combinations
from math import ceil

import numpy as np
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest
from sklearn.metrics import silhouette_score
from threadpoolctl import threadpool_limits


WEEKS = 8
MIN_DAYS = 14
MIN_OBSERVATIONS = 12
CONTEXTS = ("Ngày thường", "Cuối tuần", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm",
            "Thứ Sáu", "Thứ Bảy", "Chủ nhật")


def summarize_days(rows, today):
    """Each observed date contributes at most once per activity, including backfills."""
    start = today - timedelta(days=7 * WEEKS - 1)
    days = {}
    for row in rows:
        day = row["log_day"]
        if not start <= day <= today:
            continue
        action = {
            ("food", "logged"): "ghi nhận bữa ăn",
            ("food", "skipped"): "đánh dấu bỏ bữa",
            ("workout", "completed"): "hoàn thành buổi tập",
            ("workout", "partial"): "tập một phần",
            ("workout", "skipped"): "đánh dấu bỏ tập",
        }.get((row["kind"], row["result"]))
        if action:
            days.setdefault(day, set()).add(action)
    weeks = []
    for i in range(WEEKS):
        first = start + timedelta(days=7*i)
        last = first + timedelta(days=6)
        records = [events for d, events in days.items() if first <= d <= last]
        weeks.append({
            "start": first, "end": last, "observed": len(records),
            "meals": sum("ghi nhận bữa ăn" in e for e in records),
            "training": sum(bool({"hoàn thành buổi tập", "tập một phần"} & e) for e in records),
        })
    return weeks, days


def associations(days):
    """Apriori restricted to pairs: calendar context -> explicit journal action."""
    n = len(days)
    if n < MIN_DAYS:
        return []
    baskets = [actions | {CONTEXTS[int(d.weekday() >= 5)], CONTEXTS[2 + d.weekday()]}
               for d, actions in days.items()]
    counts = Counter(item for basket in baskets for item in basket)
    threshold = max(4, ceil(0.10 * n))
    frequent = {k for k, v in counts.items() if v >= threshold}
    pairs = Counter(pair for basket in baskets for pair in combinations(sorted(basket & frequent), 2))
    rules = []
    for (a, b), both in pairs.items():
        if both < threshold or (a in CONTEXTS) == (b in CONTEXTS):
            continue
        context, action = (a, b) if a in CONTEXTS else (b, a)
        base = counts[context]
        confidence = both / base
        lift = confidence / (counts[action] / n)
        if confidence >= 0.7 and lift >= 1.25 and n - base >= 4:
            rules.append(dict(context=context, action=action, hits=both, base=base,
                              support=round(both/n, 3), confidence=round(confidence, 3),
                              lift=round(lift, 2)))
    # Avoid repeating the same action for overlapping calendar contexts.
    best = {}
    for rule in sorted(rules, key=lambda r: (-r["hits"], -r["lift"], r["context"], r["action"])):
        best.setdefault(rule["action"], rule)
    return list(best.values())[:3]


def unusual_point(series, label, unit):
    """Check the most recent observation against its own recent history."""
    if len(series) < MIN_OBSERVATIONS:
        return None
    day, value = series[-1]
    past = np.array([v for _, v in series[:-1]], dtype=float)
    center = float(np.median(past))
    mad = float(np.median(np.abs(past - center)))
    # Avoid reporting tiny deviations in an almost constant series.
    if abs(value - center) < max(5 * mad, center * 0.10, 1.0):
        return None
    points = np.append(past, value).reshape(-1, 1)
    model = IsolationForest(n_estimators=80, random_state=42, n_jobs=1)
    scores = model.fit(points).decision_function(points)
    if scores[-1] >= 0 or scores[-1] >= np.percentile(scores[:-1], 10):
        return None
    return dict(label=label, unit=unit, day=day, value=value, median=round(center, 2),
                previous=len(past))


def cluster_profile(rows, uid):
    """Fit only on consented, aggregated exercise outcomes; never expose other accounts."""
    eligible = [r for r in rows if r["samples"] >= 5 and r["sessions"] >= 3]
    target = next((i for i, r in enumerate(eligible) if r["account_id"] == uid), None)
    if target is None:
        return {"status": "insufficient_history"}
    if len(eligible) < 12:
        return {"status": "insufficient_cohort"}
    # Per-user fractions have the same scale and sum to one.
    features = np.array([[float(r[k]) / r["samples"] for k in ("completed", "partial", "skipped")]
                         for r in eligible])
    if len(np.unique(features, axis=0)) < 3:
        return {"status": "insufficient_cohort"}
    with threadpool_limits(limits=1):
        model = KMeans(n_clusters=3, random_state=42, n_init=10).fit(features)
        if min(np.bincount(model.labels_, minlength=3)) < 3:
            return {"status": "insufficient_cohort"}
        if silhouette_score(features, model.labels_, sample_size=1000, random_state=42) < 0.25:
            return {"status": "insufficient_cohort"}
    center = model.cluster_centers_[model.labels_[target]]
    names = ["Thường hoàn thành bài", "Thường tập một phần", "Thường bỏ qua bài"]
    label = names[int(center.argmax())] if max(center) >= 0.6 else "Kết quả tập xen kẽ"
    return {"status": "ready", "label": label, "samples": eligible[target]["samples"],
            "completed": int(eligible[target]["completed"])}
