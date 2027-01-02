from datetime import datetime, timedelta

import pytest

from app.intelligence.workout_feedback import disliked_exercises, has_preference_signal
from app.repositories import health_repo as repo
from workout_service.main import Engine
from workout_service.planner import replaceable_dislikes
from workout_service.retrain import feedback_to_relevance


def feedback(outcome, reason=None, rating=None, repeat=None, equipment="Dumbbell"):
    return {
        "session_key": "recent", "updated_at": datetime(2026, 1, 10),
        "source_exercise_ref": "press", "outcome": outcome, "skip_reason": reason,
        "rating": rating, "would_repeat": repeat,
        "detail_snapshot": dict(body_group="Chest", body_part="Chest", equipment=equipment,
                                exercise_type="Strength"),
    }


@pytest.mark.parametrize("outcome", ["partial", "skipped"])
@pytest.mark.parametrize("reason", ["Không đủ thời gian", "Thiếu dụng cụ", None, "Khác"])
def test_unrated_interruption_does_not_teach_dislike(outcome, reason):
    assert repo._feedback_row_to_v3_log(feedback(outcome, reason), "alias", 0) is None


@pytest.mark.parametrize("row,signal,relevance", [
    (feedback("completed", rating=3), True, 2),
    (feedback("partial", "Không đủ thời gian", 3), False, 2),
    (feedback("partial", "Không đủ thời gian", 5), True, 3),
    (feedback("partial", "Thiếu dụng cụ", 2), True, 1),
    (feedback("completed", rating=3, repeat=True), True, 3),
    (feedback("completed", rating=3, repeat=False), True, 1),
    (feedback("skipped", "Không đủ thời gian", repeat=False), True, 0),
    (feedback("skipped", "Không thích bài này"), True, 0),
    (feedback("completed", rating=4) | {"fatigue": 5}, True, 2),
])
def test_history_and_training_use_different_neutral_semantics(row, signal, relevance):
    log = repo._feedback_row_to_v3_log(row, "alias", 0)
    assert has_preference_signal(log) is signal
    assert feedback_to_relevance(log) == relevance


def test_dislikes_are_per_user_causal_and_overridden_by_new_feedback():
    low = repo._feedback_row_to_v3_log(feedback("completed", rating=1), "a", 0)
    high = repo._feedback_row_to_v3_log(feedback("completed", rating=5), "b", 0)
    neutral = repo._feedback_row_to_v3_log(feedback("completed", rating=3), "a", 1)
    logs = [neutral, low, high]
    assert disliked_exercises(logs, "a", 1) == {"press"}
    assert disliked_exercises(logs, "b", 1) == set()
    assert disliked_exercises(logs, "a", 2) == set()
    assert disliked_exercises(logs, "a", 0) == set()


def test_dislikes_only_yield_to_valid_substitutes_within_target():
    engine = Engine.__new__(Engine)
    engine.groups = {"Chest": "Chest", "Lats": "Back", "Middle Back": "Back"}
    engine.goal_types = {"muscle_gain": {"Strength": 1}}
    engine.load_templates = lambda: {}
    engine.prescription_for = lambda ex, *_: None if ex["exercise_type"] == "Unsupported" else {}
    press = dict(exercise_id="press", body_part="Chest", exercise_type="Strength")
    row = dict(exercise_id="row", body_part="Middle Back", exercise_type="Strength")
    pool = [press, row, dict(row, exercise_id="pull", body_part="Lats"),
            dict(press, exercise_id="stretch", exercise_type="Stretching"),
            dict(press, exercise_id="invalid", exercise_type="Unsupported")]
    engine.candidates = lambda *_: pool
    profile = dict(user_id="a", goal="muscle_gain")
    context = dict(target_body_groups=["Chest", "Back"], exclude_exercise_ids=["never"])
    avoid = {"row", "press"}
    assert replaceable_dislikes(engine, profile, context, avoid) == {"row"}
    parts = dict(target_body_parts=["Chest", "Middle Back", "Lats"])
    assert replaceable_dislikes(engine, profile, parts, avoid) == set()

    calls = []
    engine.catalog, engine.model, engine.meta = pool, None, {}

    def recommend(profile, ctx, *_args, **_kwargs):
        calls.append(set(ctx["exclude_exercise_ids"]))
        return {"status": "partial" if "row" in calls[-1] else "assembled"}

    engine.recommend = recommend
    logs = [dict(exercise_id=eid, user_id="a", session_idx=0, satisfaction=1) for eid in avoid]
    result = engine.rank(profile, context, user_logs=logs, current_session_idx=1)
    assert result["status"] == "assembled"
    assert calls == [{"row", "never"}, {"never"}]
    assert context["exclude_exercise_ids"] == ["never"]


def test_constraints_are_temporary_and_not_cumulative(monkeypatch):
    short = feedback("skipped", "Không đủ thời gian")
    missing = feedback("partial", "Thiếu dụng cụ")
    now = short["updated_at"]
    monkeypatch.setattr(repo, "utcnow", lambda: now)
    base = dict(minutes_per_session=45, available_equipment=["Dumbbell", "Body Only"],
                preferred_equipment=["Dumbbell"])
    profile = dict(base)
    repo._apply_session_constraints(profile, [short, short, missing, feedback("completed"),
                                               feedback("skipped", "Thiếu dụng cụ", equipment="Body Only")])
    assert profile == base | {"minutes_per_session": 40}
    profile = base | {"minutes_per_session": 21}
    repo._apply_session_constraints(profile, [short])
    assert profile["minutes_per_session"] == 20
    profile = dict(base)
    repo._apply_session_constraints(profile, [short, missing, feedback("completed") | {"session_key": "later"}])
    assert profile == base
    monkeypatch.setattr(repo, "utcnow", lambda: now + timedelta(days=7))
    repo._apply_session_constraints(profile, [short, missing])
    assert profile == base
