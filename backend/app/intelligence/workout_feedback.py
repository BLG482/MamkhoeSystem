"""Preference history shared by live ranking and the training feature builder."""


def has_preference_signal(entry: dict) -> bool:
    # Completed neutral ratings carry completion, fatigue and recency information.
    # An interrupted neutral attempt should not lower the completion rate.
    return bool(entry["completed"]) or entry["satisfaction"] != 3.0


def disliked_exercises(logs, user_id: str, current_session_idx: int) -> set[str]:
    """Use only the user's latest prior signal per exercise, never community ratings."""
    latest = {}
    for row in logs or ():
        idx = row["session_idx"]
        if row["user_id"] != user_id or idx >= current_session_idx:
            continue
        eid = row["exercise_id"]
        if eid not in latest or idx >= latest[eid][0]:
            latest[eid] = (idx, row["satisfaction"])
    return {eid for eid, (_, score) in latest.items() if score <= 1}
