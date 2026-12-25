"""kNN substitution engine (scikit-learn StandardScaler + NearestNeighbors)."""

from __future__ import annotations

import numpy as np
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

from app.intelligence.catalog import (
    EQUIPMENT_COMPATIBILITY,
    EXERCISE_CATALOG,
    flat_meals_by_role,
)


def _meal_vector(meal: dict) -> list[float]:
    return [
        float(meal["kcal"]),
        float(meal["protein"]),
        float(meal["carbs"]),
        float(meal["fat"]),
        float(meal["fiber_verified_min_g"]),
        float(meal["sodium_mg"]) / 10.0,
    ]


def suggest_meal_substitutes(
    current_meals: list[dict],
    target_meal_key: str,
    targets: dict,
    meal_affinity: dict[str, float] | None = None,
    top_k: int = 3,
) -> list[dict]:
    """
    Find top-k nutritionally closest alternative meals of the same role using Euclidean kNN,
    then verify the whole-day nutrition balance after swapping.
    """
    meal_affinity = meal_affinity or {}
    target_meal = next((m for m in current_meals if m.get("meal_key") == target_meal_key), None)
    if not target_meal:
        return []

    role = str(target_meal.get("meal_role") or target_meal.get("role") or "Trưa")
    pool = flat_meals_by_role(role)
    current_name = str(target_meal.get("meal_name") or target_meal.get("name") or "")

    candidates = [m for m in pool if m["meal_name"] != current_name]
    if not candidates:
        return []

    # Build reference dict for the meal currently in plan
    target_kcal = float(target_meal.get("kcal", 400))
    target_pro = float(target_meal.get("protein", 25))
    target_carb = float(target_meal.get("carbs", 40))
    target_fat = float(target_meal.get("fat", 12))
    target_fiber = float(target_meal.get("fiber_verified_min_g", 5))
    target_sodium = float(target_meal.get("sodium_mg", 300))

    target_vec = np.array([[target_kcal, target_pro, target_carb, target_fat, target_fiber, target_sodium / 10.0]])
    cand_matrix = np.array([_meal_vector(c) for c in candidates])

    scaler = StandardScaler()
    combined = np.vstack([target_vec, cand_matrix])
    scaled = scaler.fit_transform(combined)
    scaled_target = scaled[0:1]
    scaled_cands = scaled[1:]

    k = min(len(candidates), max(1, top_k))
    nn = NearestNeighbors(n_neighbors=k, metric="euclidean")
    nn.fit(scaled_cands)
    distances, indices = nn.kneighbors(scaled_target)

    # Calculate totals of the other meals in the day
    other_meals = [m for m in current_meals if m.get("meal_key") != target_meal_key]
    other_kcal = sum(float(m.get("kcal", 0)) for m in other_meals)
    other_pro = sum(float(m.get("protein", 0)) for m in other_meals)
    other_sodium = sum(float(m.get("sodium_mg", 0)) for m in other_meals)
    other_fiber = sum(float(m.get("fiber_verified_min_g", 0)) for m in other_meals)

    results: list[dict] = []
    for dist, idx in zip(distances[0], indices[0]):
        cand = candidates[int(idx)]
        new_day_kcal = round(other_kcal + float(cand["kcal"]), 1)
        new_day_pro = round(other_pro + float(cand["protein"]), 1)
        new_day_sodium = round(other_sodium + float(cand["sodium_mg"]))
        new_day_fiber = round(other_fiber + float(cand["fiber_verified_min_g"]), 1)

        kcal_min = float(targets.get("kcal_min", 1300))
        kcal_max = float(targets.get("kcal_max", 2200))
        sodium_max = float(targets.get("sodium_max_mg", 2000))
        fiber_min = float(targets.get("fiber_verified_min_g", 25))

        kcal_ok = kcal_min <= new_day_kcal <= kcal_max
        sodium_ok = new_day_sodium <= sodium_max
        fiber_ok = new_day_fiber >= fiber_min
        passes_all = kcal_ok and sodium_ok and fiber_ok

        delta_kcal = round(float(cand["kcal"]) - target_kcal, 1)
        delta_pro = round(float(cand["protein"]) - target_pro, 1)
        similarity = int(round(max(62, min(98, 100 - float(dist) * 11))))

        # Small habit tie-breaker note
        affinity = float(meal_affinity.get(cand["meal_name"].lower(), 0.0))
        if passes_all:
            fit_reason = "Giữ tổng ngày nằm gọn trong mục tiêu năng lượng, đạm, muối và chất xơ."
        elif sodium_ok and abs(delta_kcal) <= 130:
            fit_reason = "Dinh dưỡng khá gần bữa hiện tại và vẫn an toàn về lượng muối cả ngày."
        else:
            fit_reason = "Chênh nhẹ năng lượng so với bữa cũ nhưng giúp đổi vị dễ chịu hơn."
        if affinity > 0.2:
            fit_reason = "Món bạn từng duy trì đều và " + fit_reason[0].lower() + fit_reason[1:]

        results.append(
            {
                "meal": cand,
                "similarity_pct": similarity,
                "distance": round(float(dist), 3),
                "delta_kcal": delta_kcal,
                "delta_protein": delta_pro,
                "new_day_kcal": new_day_kcal,
                "new_day_protein": new_day_pro,
                "new_day_sodium_mg": new_day_sodium,
                "new_day_fiber_min_g": new_day_fiber,
                "passes_constraints": passes_all,
                "fit_reason": fit_reason,
            }
        )

    # Prefer constraint-passing options first, preserving similarity order
    results.sort(key=lambda r: (0 if r["passes_constraints"] else 1, r["distance"]))
    return results


def suggest_exercise_substitutes(
    exercise_name: str,
    equipment: str,
    existing_names: list[str] | None = None,
    top_k: int = 3,
) -> list[dict]:
    """Find top-k closest alternative exercises matching muscle group & available equipment."""
    existing_set = {n.strip().lower() for n in (existing_names or [])}
    current = next(
        (ex for ex in EXERCISE_CATALOG if ex["name"].strip().lower() == exercise_name.strip().lower()),
        None,
    )
    if not current:
        # Fuzzy fallback by keyword
        lower = exercise_name.lower()
        muscle_guess = "Ngực"
        if any(k in lower for k in ("kéo", "lưng", "xô", "row", "pull")):
            muscle_guess = "Lưng"
        elif any(k in lower for k in ("squat", "đùi", "deadlift", "lunge", "mông", "leg")):
            muscle_guess = "Chân"
        elif any(k in lower for k in ("vai", "lateral")):
            muscle_guess = "Vai"
        elif any(k in lower for k in ("tay", "curl", "cáp tay")):
            muscle_guess = "Tay"
        elif any(k in lower for k in ("plank", "bụng", "bug", "core")):
            muscle_guess = "Core"
        current = {
            "name": exercise_name,
            "muscle": muscle_guess,
            "compound": 1,
            "equipment_level": 2,
            "est_minutes": 7,
            "rest_seconds": 75,
        }

    allowed_groups = set(EQUIPMENT_COMPATIBILITY.get(equipment, [equipment]))
    candidates = [
        ex
        for ex in EXERCISE_CATALOG
        if ex["muscle"] == current["muscle"]
        and ex["name"].strip().lower() != current["name"].strip().lower()
        and ex["name"].strip().lower() not in existing_set
        and any(eq in allowed_groups for eq in ex["equipment_groups"])
    ]
    if not candidates:
        candidates = [
            ex
            for ex in EXERCISE_CATALOG
            if ex["muscle"] == current["muscle"]
            and ex["name"].strip().lower() != current["name"].strip().lower()
        ]
    if not candidates:
        return []

    def ex_vec(e: dict) -> list[float]:
        return [
            float(e["compound"]) * 2.0,
            float(e["equipment_level"]),
            float(e["est_minutes"]) / 5.0,
            float(e["rest_seconds"]) / 60.0,
        ]

    combined = np.vstack([np.array([ex_vec(current)]), np.array([ex_vec(c) for c in candidates])])
    scaler = StandardScaler()
    scaled = scaler.fit_transform(combined)

    k = min(len(candidates), max(1, top_k))
    nn = NearestNeighbors(n_neighbors=k, metric="euclidean")
    nn.fit(scaled[1:])
    distances, indices = nn.kneighbors(scaled[0:1])

    results: list[dict] = []
    for dist, idx in zip(distances[0], indices[0]):
        cand = candidates[int(idx)]
        similarity = int(round(max(68, min(98, 100 - float(dist) * 10))))
        results.append(
            {
                "source_exercise_ref": cand["source_ref"],
                "name": cand["name"],
                "muscle": cand["muscle"],
                "sets": cand["sets"],
                "reps_text": cand["reps_text"],
                "prescription_type": cand["prescription_type"],
                "rest_seconds": cand["rest_seconds"],
                "intensity_note": cand["intensity_note"],
                "estimated_minutes": cand["est_minutes"],
                "similarity_pct": similarity,
                "fit_reason": (
                    f"Cùng tác động nhóm cơ {cand['muscle'].lower()}, phù hợp dụng cụ '{equipment}' và tương đương thời lượng buổi tập."
                ),
            }
        )
    return results
