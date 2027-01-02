"""Closed-loop retrain & evaluation from real consented operational feedback logs.

Uses native lightgbm.train (LambdaRank) + NumPy NDCG@k so backend/.venv needs no scikit-learn.
"""
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
import math
import platform
import random

import lightgbm as lgb
import numpy as np
import pandas as pd

from app.intelligence.workout_feedback import has_preference_signal


def feedback_to_relevance(entry: dict) -> int:
    """Map observable user feedback (no latent peeking) to 0..3 ranking relevance."""
    skipped = int(entry["skipped"])
    sat = float(entry["satisfaction"])
    pfat = float(entry["post_fatigue"])
    # Rated partial attempts carry their actual preference. Unrated interruptions
    # without a preference are filtered before the consented export.
    if skipped == 1 or sat <= 1.5:
        return 0
    if sat <= 2.5:
        return 1
    if sat <= 3.5 or (sat <= 4.5 and pfat >= 4.5):
        return 2
    return 3


def query_ndcg_at_k(relevances, scores, k: int = 5) -> float:
    """Mean-tie-safe NDCG@k with gains 2^y - 1 (matches sklearn ndcg_score)."""
    rel = np.asarray(relevances, dtype=float)
    sc = np.asarray(scores, dtype=float)
    gains = np.power(2.0, rel) - 1.0
    if len(gains) < 2 or float(np.max(gains)) <= 0.0:
        return 1.0
    discounts = 1.0 / np.log2(np.arange(2, len(gains) + 2, dtype=float))
    kk = min(k, len(gains))
    ideal = float(np.sum(np.sort(gains)[::-1][:kk] * discounts[:kk]))
    if ideal <= 0.0:
        return 1.0
    # Average gains across tied predicted scores for exact tie handling.
    order = np.argsort(-sc, kind="mergesort")
    sorted_sc = sc[order]
    sorted_gains = gains[order].copy()
    i = 0
    n = len(sorted_sc)
    while i < n:
        j = i + 1
        while j < n and sorted_sc[j] == sorted_sc[i]:
            j += 1
        if j - i > 1:
            sorted_gains[i:j] = float(np.mean(sorted_gains[i:j]))
        i = j
    dcg = float(np.sum(sorted_gains[:kk] * discounts[:kk]))
    return dcg / ideal


def _mean_grouped_ndcg(df: pd.DataFrame, preds: np.ndarray, k: int = 5) -> float:
    vals = []
    for _, grp in df.groupby("request_id", sort=False):
        vals.append(query_ndcg_at_k(grp["relevance"].to_numpy(), preds[grp.index], k=k))
    return round(float(np.mean(vals)), 4) if vals else 0.0


def _prepare_cold_start_anchor(engine, sim_path, max_queries: int = 1500) -> pd.DataFrame:
    base = pd.read_csv(sim_path)
    train_base = base.loc[base["split"] == "train"].copy()
    q_ids = sorted(train_base["request_id"].unique())[:max_queries]
    anchor = train_base.loc[train_base["request_id"].isin(q_ids)].copy()
    for col, val in engine.empty_history_features().items():
        anchor[col] = val
    anchor["sample_weight"] = 1.0
    anchor["session_idx"] = -1
    keep_cols = [
        "request_id",
        "user_id",
        "exercise_id",
        "session_idx",
        "sample_weight",
        *engine.features_with_history_names,
        "relevance",
    ]
    return anchor[keep_cols].reset_index(drop=True)


def _activation_blockers(*, held_out: bool, cold_before: float, cold_after: float,
                         live_before: float, live_after: float, cold_min: float) -> list[str]:
    reasons = []
    if not held_out:
        reasons.append("insufficient_users")
    if not cold_after >= cold_min:
        reasons.append("cold_below_minimum")
    if not cold_after >= cold_before:
        reasons.append("cold_regression")
    if held_out and not live_after >= live_before:
        reasons.append("live_regression")
    return reasons


def _build_operational_frame(engine, operational_logs: list[dict], decay_rate: float, sample_decay: float):
    """Build strictly causal ranking training rows from real MySQL feedback logs."""
    catalog_by_id = {row["exercise_id"]: row for row in engine.catalog}
    config = engine.load_templates()
    by_user = defaultdict(list)
    by_session = defaultdict(list)

    for entry in operational_logs:
        if entry["exercise_id"] not in catalog_by_id:
            continue
        by_user[entry["user_id"]].append(entry)
        by_session[(entry["user_id"], int(entry["session_idx"]))].append(entry)

    queries = []
    leftovers = defaultdict(list)
    for (uid, s_idx), entries in sorted(by_session.items()):
        rels = [feedback_to_relevance(e) for e in entries]
        if len(entries) >= 2 and len(set(rels)) >= 2:
            queries.append((uid, s_idx, entries, f"live_{uid}_s{s_idx}"))
        else:
            for e in entries:
                leftovers[(uid, e.get("plan_id") or 0)].append(e)

    for (uid, plan_id), entries in sorted(leftovers.items()):
        rels = [feedback_to_relevance(e) for e in entries]
        if len(entries) >= 2 and len(set(rels)) >= 2:
            max_s = max(int(e["session_idx"]) for e in entries)
            queries.append((uid, max_s, entries, f"live_{uid}_p{plan_id}"))

    if not queries:
        return pd.DataFrame(), 0

    max_session_by_user = {
        uid: max(int(e["session_idx"]) for e in logs)
        for uid, logs in by_user.items()
    }

    rows = []
    for uid, s_idx, q_entries, req_id in queries:
        prior = [e for e in by_user[uid] if int(e["session_idx"]) < s_idx and has_preference_signal(e)]
        age = max(0, max_session_by_user[uid] - s_idx)
        weight = 3.0 * (math.exp(-sample_decay * age) if sample_decay > 0 else 1.0)
        seen_ex = set()
        for entry in q_entries:
            ex_id = entry["exercise_id"]
            if ex_id in seen_ex:
                continue
            seen_ex.add(ex_id)
            exercise = catalog_by_id[ex_id]
            profile = dict(entry["profile"])
            if isinstance(profile.get("preferred_equipment"), list):
                profile["preferred_equipment"] = (
                    profile["preferred_equipment"][0] if profile["preferred_equipment"] else None
                )
            context = {
                "target_body_groups": [exercise.get("body_group") or engine.groups[exercise["body_part"]]],
                "fatigue": int(entry.get("context_fatigue", 3)),
                "exclude_exercise_ids": [],
                "require_description": False,
            }
            feat = engine.features_with_history(
                profile,
                context,
                exercise,
                config=config,
                prior_logs=prior,
                current_session_idx=s_idx,
                decay_rate=decay_rate,
            )
            rows.append({
                "request_id": req_id,
                "user_id": uid,
                "exercise_id": ex_id,
                "session_idx": s_idx,
                "sample_weight": weight,
                **feat,
                "relevance": feedback_to_relevance(entry),
            })

    # Repeated attempts at the same exercise may leave no ranking comparison.
    frame = pd.DataFrame(rows)
    if frame.empty:
        return frame, 0
    distinct = frame.groupby("request_id")["relevance"].transform("nunique")
    frame = frame.loc[distinct >= 2]
    return frame, int(frame["request_id"].nunique())


def retrain_from_feedback(
    engine,
    operational_logs: list[dict],
    *,
    decay_rate: float = 0.5,
    sample_decay: float = 0.35,
    activate: bool = True,
    min_cold_start_ndcg5: float = 0.88,
) -> dict:
    """Retrain V3 LambdaRank model combining Lab anchor + real consented MySQL feedback logs."""
    live_frame, informative_queries = _build_operational_frame(
        engine, operational_logs, decay_rate=decay_rate, sample_decay=sample_decay
    )
    if live_frame.empty or informative_queries < 1:
        return {
            "status": "insufficient_feedback",
            "message": (
                "Cần ít nhất 1 buổi/kế hoạch đã áp dụng từ tài khoản bật đồng ý chia sẻ (training_consent) "
                "với tối thiểu 2 bài có mức đánh giá/kết quả khác nhau (ví dụ 1 bài 5★ và 1 bài 1★ hoặc bỏ qua) "
                "để tạo truy vấn xếp hạng hợp lệ."
            ),
            "received_rows": len(operational_logs),
            "informative_queries": informative_queries,
            "activated": False,
            "active_model_version": engine.version,
        }

    sim_path = engine.root / "Data/training/simulated_data.csv"
    anchor_frame = _prepare_cold_start_anchor(engine, sim_path, max_queries=1500)
    categories = engine.meta["categories"]
    features_all = engine.features_with_history_names

    anchor_users = sorted(anchor_frame["user_id"].unique())
    rng = random.Random(42)
    rng.shuffle(anchor_users)
    a_val_cut = max(1, int(len(anchor_users) * 0.15))
    a_val_users = set(anchor_users[:a_val_cut])
    a_val = anchor_frame.loc[anchor_frame["user_id"].isin(a_val_users)].copy()
    a_train = anchor_frame.loc[~anchor_frame["user_id"].isin(a_val_users)].copy()

    live_users = sorted(live_frame["user_id"].unique())
    held_out = len(live_users) >= 5
    if held_out:
        rng.shuffle(live_users)
        l_val_cut = max(1, int(len(live_users) * 0.2))
        l_val_users = set(live_users[:l_val_cut])
        live_val = live_frame.loc[live_frame["user_id"].isin(l_val_users)].copy()
        live_train = live_frame.loc[~live_frame["user_id"].isin(l_val_users)].copy()
        eval_scope = "held_out_live_users"
    else:
        live_train = live_frame.copy()
        live_val = live_frame.copy()
        eval_scope = "operational_feedback_in_sample_small_cohort"

    train_df = (
        pd.concat([a_train, live_train], ignore_index=True)
        .sort_values(["request_id", "exercise_id"])
        .reset_index(drop=True)
    )
    # Keep live evaluation users out of both fitting and early stopping.
    val_df = a_val.sort_values(["request_id", "exercise_id"]).reset_index(drop=True)

    sim_test = pd.read_csv(sim_path)
    sim_test = (
        sim_test.loc[sim_test["split"] == "test"]
        .sort_values(["request_id", "exercise_id"])
        .reset_index(drop=True)
    )
    for col, val in engine.empty_history_features().items():
        sim_test[col] = val

    x_cold = engine.encode_model_features(sim_test, features_all, categories)
    before_cold_preds = engine.model.predict(
        engine.encode_model_features(sim_test, engine.meta["features"], engine.meta["categories"]),
        num_threads=2,
    )
    before_cold_ndcg5 = _mean_grouped_ndcg(sim_test, before_cold_preds, k=5)

    eval_live = live_val.sort_values(["request_id", "exercise_id"]).reset_index(drop=True)
    rule_live_preds = np.array([engine.personalized_rule(row) for row in eval_live.to_dict("records")])
    before_live_preds = engine.model.predict(
        engine.encode_model_features(eval_live, engine.meta["features"], engine.meta["categories"]),
        num_threads=2,
    )
    rule_live_ndcg5 = _mean_grouped_ndcg(eval_live, rule_live_preds, k=5)
    before_live_ndcg5 = _mean_grouped_ndcg(eval_live, before_live_preds, k=5)

    train_ds = lgb.Dataset(
        engine.encode_model_features(train_df, features_all, categories),
        label=train_df["relevance"].to_numpy(),
        weight=train_df["sample_weight"].to_numpy(),
        group=train_df.groupby("request_id", sort=False).size().to_numpy(),
    )
    val_ds = lgb.Dataset(
        engine.encode_model_features(val_df, features_all, categories),
        label=val_df["relevance"].to_numpy(),
        group=val_df.groupby("request_id", sort=False).size().to_numpy(),
        reference=train_ds,
    )
    params = {
        "objective": "lambdarank",
        "metric": "ndcg",
        "eval_at": [5, 10],
        "learning_rate": 0.05,
        "num_leaves": 31,
        "min_data_in_leaf": 20,
        "bagging_fraction": 0.8,
        "bagging_freq": 1,
        "feature_fraction": 0.8,
        "lambda_l2": 1.5,
        "seed": 42,
        "num_threads": 2,
        "deterministic": True,
        "force_col_wise": True,
        "verbosity": -1,
    }
    booster = lgb.train(
        params,
        train_ds,
        num_boost_round=350,
        valid_sets=[val_ds],
        callbacks=[lgb.early_stopping(30, first_metric_only=True, verbose=False)],
    )
    best_iter = int(booster.best_iteration or booster.num_trees())

    after_cold_preds = booster.predict(x_cold, num_iteration=best_iter, num_threads=2)
    after_cold_ndcg5 = _mean_grouped_ndcg(sim_test, after_cold_preds, k=5)
    after_cold_ndcg10 = _mean_grouped_ndcg(sim_test, after_cold_preds, k=10)

    after_live_preds = booster.predict(
        engine.encode_model_features(eval_live, features_all, categories),
        num_iteration=best_iter,
        num_threads=2,
    )
    after_live_ndcg5 = _mean_grouped_ndcg(eval_live, after_live_preds, k=5)

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    new_version = f"v3.1-live-{stamp}"
    dest = engine.root / "models" / f"v3_live_{stamp}"
    dest.mkdir(parents=True, exist_ok=False)
    booster.save_model(str(dest / "model.txt"), num_iteration=best_iter)

    catalog_path = engine.root / "Data/processed/clean_exercises.csv"
    templates_path = engine.root / "config/workout_templates.json"
    new_meta = {
        "model_version": new_version,
        "features": list(features_all),
        "base_features": list(engine.base_features),
        "history_features": list(engine.history_features),
        "categories": categories,
        "data_source": "cold_start_anchor_plus_live_mysql_feedback",
        "live_feedback_rows": int(len(live_frame)),
        "live_feedback_users": int(len(live_users)),
        "live_informative_queries": int(informative_queries),
        "decay_rate": float(decay_rate),
        "sample_decay": float(sample_decay),
        "catalog_sha256": hashlib.sha256(catalog_path.read_bytes()).hexdigest(),
        "template_config_sha256": hashlib.sha256(templates_path.read_bytes()).hexdigest(),
        "best_iteration": best_iter,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "versions": {
            "python": platform.python_version(),
            "lightgbm": lgb.__version__,
            "pandas": pd.__version__,
            "numpy": np.__version__,
        },
    }
    (dest / "metadata.json").write_text(json.dumps(new_meta, indent=2) + "\n", encoding="utf-8")

    blockers = _activation_blockers(
        held_out=held_out, cold_before=before_cold_ndcg5, cold_after=after_cold_ndcg5,
        live_before=before_live_ndcg5, live_after=after_live_ndcg5, cold_min=min_cold_start_ndcg5,
    )
    quality_gate_passed = not blockers
    activated = False
    if activate and quality_gate_passed:
        engine.activate_model(dest, persist=True)
        activated = True

    summary = {
        "status": "retrained",
        "trained_at_utc": new_meta["trained_at_utc"],
        "previous_model_version": engine.previous_version if activated else engine.version,
        "candidate_model_version": new_version,
        "candidate_model_dir": f"models/v3_live_{stamp}",
        "active_model_version": engine.version,
        "activated": activated,
        "quality_gate_passed": quality_gate_passed,
        "activation_blockers": blockers,
        "min_cold_start_ndcg5": min_cold_start_ndcg5,
        "eval_scope": eval_scope,
        "operational_data": {
            "received_rows": len(operational_logs),
            "used_training_rows": int(len(live_train)),
            "held_out_users": int(live_val["user_id"].nunique()) if held_out else 0,
            "unique_users": int(len(live_users)),
            "informative_queries": int(informative_queries),
            "decay_rate": float(decay_rate),
            "sample_decay": float(sample_decay),
        },
        "metrics": {
            "cold_start_before_ndcg5": before_cold_ndcg5,
            "cold_start_after_ndcg5": after_cold_ndcg5,
            "cold_start_after_ndcg10": after_cold_ndcg10,
            "operational_rule_ndcg5": rule_live_ndcg5,
            "operational_before_ai_ndcg5": before_live_ndcg5,
            "operational_after_ai_ndcg5": after_live_ndcg5,
            "operational_gain_vs_rule": round(after_live_ndcg5 - rule_live_ndcg5, 4),
            "operational_gain_vs_before": round(after_live_ndcg5 - before_live_ndcg5, 4),
        },
    }
    (dest / "retrain_report.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    history_path = engine.root / "reports/live_retrain_history.json"
    history = []
    if history_path.exists():
        try:
            history = json.loads(history_path.read_text(encoding="utf-8"))
        except ValueError:
            history = []
    history.insert(0, summary)
    history_path.write_text(json.dumps(history[:25], indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return summary
