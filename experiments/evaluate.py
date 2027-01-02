"""Reproducible offline benchmark of the progress page. No app startup or network."""
import csv
import json
import math
import sys
from collections import Counter
from datetime import timedelta
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
import sklearn
from sklearn.cluster import KMeans
from sklearn.metrics import accuracy_score, roc_auc_score, f1_score, silhouette_score
from threadpoolctl import threadpool_limits

from synthetic import SEED, COUNT, STYLES, START, END, WEEK, CUTOFF, generate

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / ".local" / "mam-khoe-2026"
sys.path.insert(0, str(HERE.parent / "backend"))
from app.intelligence import continuity as c, behavior as b, feedback_nlp as nlp


def write(name, rows, fields=None):
    with (OUT / name).open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields or rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def fit_pair(history, end):
    """Freeze parameters before the final ten weeks. Same estimators as continuity._compare."""
    examples = c._examples(history, end)
    train = examples[:-c.TEST_WEEKS]
    validation = examples[-c.TEST_WEEKS:]
    y = [row[2] for row in train]
    vy = [row[2] for row in validation]
    if (len(train) < c.MIN_TRAIN or min(y.count(0), y.count(1)) < 3
            or min(vy.count(0), vy.count(1)) < 2):
        return []
    return c.fit_pair(history, train, validation[0][0])


def score(rows, field, truth="pause"):
    pairs = [(r[truth], r[field]) for r in rows if r[field] is not None]
    tn, fp, fn, tp = [pairs.count((a, b)) for a in (0, 1) for b in (0, 1)]
    def ratio(x, y):
        return x / y if y else None
    eligible = [r for r in rows if r[truth] is not None]
    scored = [r for r in eligible if r.get(field + "_prob") is not None]
    auc = None
    if len({r[truth] for r in scored}) == 2:
        auc = float(roc_auc_score([r[truth] for r in scored], [r[field + "_prob"] for r in scored]))
    balanced = ((tp / (tp + fn) + tn / (tn + fp)) / 2 if (tp + fn) and (tn + fp) else None)
    return dict(eligible=len(eligible), coverage=ratio(len(pairs), len(eligible)),
                balanced_accuracy=balanced, roc_auc=auc, n=len(pairs), tp=tp, tn=tn, fp=fp, fn=fn, accuracy=ratio(tp+tn, len(pairs)),
                precision=ratio(tp, tp+fp), recall=ratio(tp, tp+fn), f1=ratio(2*tp, 2*tp+fp+fn))


def regress(rows, field):
    errors = [r[field] - r["actual_kg"] for r in rows if r["ridge"] is not None]
    if not errors:
        return dict(n=0, mae=None, rmse=None)
    return dict(n=len(errors), mae=sum(map(abs, errors))/len(errors),
                rmse=math.sqrt(sum(e*e for e in errors)/len(errors)))


def forecasts(data):
    days = {r["day"] for r in data if r["food"] or r["workout"]}
    weights = {r["day"]: r["weight_kg"] for r in data if r["weight_kg"] is not None}
    models = fit_pair({d for d in days if d <= CUTOFF}, CUTOFF)
    tests = []
    for step in range(10):
        end = CUTOFF + step * WEEK
        target = end + WEEK
        hist = {d for d in days if d <= end}
        x = c._features(hist, end)
        # Predict at midnight, before observing any entries for the next seven days.
        report = c.continuity(hist, end + timedelta(days=1))
        pause = int(not any(end < d <= target for d in days)) if x[0] else None
        votes = ([int(m.predict([v])[0]) for m, v in zip(models, c.model_inputs(x))]
                 if pause is not None and models else [None, None])
        probabilities = ([float(m.predict_proba([v])[0, 1]) for m, v in zip(models, c.model_inputs(x))]
                         if votes[0] is not None else [None, None])
        ready = report["model"]["status"] == "ready"
        actual = weights.get(target)
        pred = c.weight_outlook([(d, v) for d, v in weights.items() if d <= end], end)
        aligned = pred.get("target") == target
        usable = aligned and actual is not None
        tests.append(dict(profile=data[0]["profile"], as_of=end, target=target, recent=x[0], pause=pause,
                          forest=votes[0], logistic=votes[1],
                          forest_prob=probabilities[0], logistic_prob=probabilities[1],
                          constant=0 if votes[0] is not None else None,
                          status=report["model"]["status"], level=report["level"],
                          consensus=int(report["model"]["pause"]) if ready else None,
                          actual_kg=actual, ridge=pred["estimate"] if usable else None,
                          last=weights[end] if usable else None,
                          weight_status=("scored" if usable else "missing_target" if aligned
                                         else "missing_origin" if end not in weights else pred["status"])))
    return tests


def patterns(data):
    entries = [dict(log_day=r["day"], kind=kind, result=r[kind]) for r in data
               for kind in ("food", "workout") if r[kind]]
    _, history = b.summarize_days(entries, CUTOFF)
    rules = b.associations(history)
    _, future = b.summarize_days(entries, END)
    for rule in rules:
        matching = [events for d, events in future.items() if rule["context"] in
                    (b.CONTEXTS[int(d.weekday() >= 5)], b.CONTEXTS[d.weekday()+2])]
        rule.update(profile=data[0]["profile"], future_n=len(matching),
                    future_hits=sum(rule["action"] in events for events in matching))
    anomaly = []
    for block in range(6):
        stop = len(data) - block * 56
        window = data[stop-56:stop]
        series = [(r["day"], r["minutes"]) for r in window if r["minutes"]]
        if len(series) >= b.MIN_OBSERVATIONS:
            anomaly.append(dict(profile=data[0]["profile"], day=series[-1][0], minutes=series[-1][1],
                                injected=int(any(r["injected"] for r in window)),
                                detected=int(b.unusual_point(series, "Phút tập", "phút") is not None)))
    outcomes = Counter(r["workout"] for r in data[-56:] if r["workout"])
    size = sum(outcomes.values())
    cohort = dict(account_id=data[0]["profile"], sessions=size, samples=size,
                  **{k: outcomes[k] for k in ("completed", "partial", "skipped")})
    return rules, anomaly, cohort


def cluster(rows):
    # Each synthetic session supplies one synthetic outcome for this proxy evaluation.
    eligible = [r for r in rows if r["samples"] >= 5 and r["sessions"] >= 3]
    features = [[r[k]/r["samples"] for k in ("completed", "partial", "skipped")] for r in eligible]
    labels = KMeans(n_clusters=3, random_state=42, n_init=10).fit_predict(features)
    for r in rows:
        r["group"] = b.cluster_profile(rows, r["account_id"]).get("label", "")
    return dict(n=len(eligible), sizes=np.bincount(labels).tolist(),
                silhouette=float(silhouette_score(features, labels)))


def sentiment():
    # Fresh in-memory clone. Never load or overwrite the application's model artifact.
    source = OUT / "sentiment-input.csv"
    if not source.is_file():
        return [], None
    with source.open(encoding="utf-8-sig", newline="") as f:
        rows = [dict(text=r["text"].strip(), expected=r["expected"].strip()) for r in csv.DictReader(f)]
    if not rows:
        return [], None
    x, y = zip(*nlp._SENTIMENT_SAMPLES)
    if any(not r["text"] or r["expected"] not in y for r in rows):
        raise ValueError("Câu trống hoặc nhãn không hợp lệ trong sentiment-input.csv")
    if {r["text"].casefold() for r in rows}.intersection(t.casefold() for t in x):
        raise ValueError("Câu đánh giá trùng với dữ liệu huấn luyện.")
    model = nlp._build_pipeline().fit(list(x), list(y))
    predictions = model.classes_[model.predict_proba([r["text"] for r in rows]).argmax(axis=1)]
    for r, p in zip(rows, predictions):
        r["predicted"] = str(p)
    true = [r["expected"] for r in rows]
    return rows, dict(n=len(rows), accuracy=float(accuracy_score(true, predictions)),
                      macro_f1=float(f1_score(true, predictions, average="macro")))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    daily, tests, rules, anomalies, cohort, people = [], [], [], [], [], []
    for i in range(COUNT):
        data = generate(i)
        daily.extend(data)
        tests.extend(forecasts(data))
        found, anomaly, row = patterns(data)
        rules.extend(found)
        anomalies.extend(anomaly)
        cohort.append(row)
        people.append(dict(id=row["account_id"], style=STYLES[i % len(STYLES)],
                           days=[[r["food"], r["workout"], r["minutes"], r["weight_kg"]] for r in data]))
        if (i+1) % 6 == 0:
            print(f"{i+1}/{COUNT}", flush=True)
    groups = cluster(cohort)
    phrases, language = sentiment()
    metrics = dict(seed=SEED, sklearn=sklearn.__version__, start=START, end=END, cutoff=CUTOFF,
                   profiles=COUNT, days=len(daily), eligible=sum(t["pause"] is not None for t in tests),
                   coverage=dict(Counter(t["status"] for t in tests)),
                   classification={k:score(tests, k) for k in ("forest","logistic","constant","consensus")},
                   regression={k:regress(tests, k) for k in ("ridge", "last")},
                   anomaly=score(anomalies,"detected","injected"), rules=len(rules),
                   clustering=groups, sentiment=language)
    for name, rows in [("diary",daily), ("predictions",tests), ("rules",rules), ("alerts",anomalies),
                       ("groups",cohort)]:
        write(name+".csv",rows)
    write("comments.csv", phrases, ("text", "expected", "predicted"))
    encoded = json.dumps(metrics, ensure_ascii=False, allow_nan=False, default=str, indent=2)
    (OUT / "metrics.json").write_text(encoded, encoding="utf8")
    print(encoded)
    payload = json.dumps(dict(metrics=metrics, people=people, tests=tests, rules=rules, comments=phrases,
                              groups=cohort, alerts=anomalies), ensure_ascii=False, allow_nan=False, default=str)
    (OUT / "report.json").write_text(payload, encoding="utf8")
    with ZipFile(OUT / "dataset.zip", "w", ZIP_DEFLATED) as archive:
        for name in ("diary.csv","predictions.csv","rules.csv","alerts.csv","groups.csv","comments.csv","metrics.json"):
            archive.write(OUT / name, name)
    if (HERE / "report.html").exists():
        from render import render
        render()


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        main()
