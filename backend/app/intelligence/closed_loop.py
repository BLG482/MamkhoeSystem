"""Closed-loop adaptation (Context -> Action -> Outcome) & plain-Vietnamese explainability."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.intelligence.feedback_nlp import classify_feedback


def _parse_date(raw: Any) -> datetime | None:
    if not raw:
        return None
    s = str(raw)[:10]
    try:
        return datetime.strptime(s, "%Y-%m-%d")
    except ValueError:
        return None


def analyze_closed_loop_context(
    goal_type: str,
    sex_for_equation: str,
    measurements: list[dict] | None = None,
    food_logs: list[dict] | None = None,
    workout_logs: list[dict] | None = None,
    feedback_history: list[dict] | None = None,
) -> dict:
    """
    Build adaptation signals from real user history:
    - Safe kcal calibration (-150..+150 kcal) comparing weight trend against goal.
    - Meal affinity scores boosting completed meals and penalizing skipped ones.
    - Program/volume hints derived from workout completion & feedback sentiment/topic.
    """
    measurements = measurements or []
    food_logs = food_logs or []
    workout_logs = workout_logs or []
    feedback_history = feedback_history or []

    # 1. Adaptive energy calibration from weight trend
    weight_points = []
    for m in measurements:
        w = m.get("weight_kg") if m.get("weight_kg") is not None else m.get("weightKg")
        dt = _parse_date(m.get("measured_at") or m.get("measuredAt"))
        if w is not None and dt is not None:
            weight_points.append((dt, float(w)))
    weight_points.sort(key=lambda x: x[0])

    adaptive_kcal_delta = 0
    adaptive_reason: str | None = None
    weight_trend_kg_per_week = 0.0

    if len(weight_points) >= 2:
        days_span = max(1, (weight_points[-1][0] - weight_points[0][0]).days)
        delta_kg = weight_points[-1][1] - weight_points[0][1]
        weight_trend_kg_per_week = round((delta_kg / days_span) * 7.0, 2)

        if days_span >= 5:
            if goal_type == "lose":
                if weight_trend_kg_per_week > -0.1:
                    adaptive_kcal_delta = -120
                    adaptive_reason = (
                        "Cân nặng gần đây thay đổi chậm so với mục tiêu giảm cân nên hệ thống gợi ý giảm nhẹ khoảng 120 kcal/ngày."
                    )
                elif weight_trend_kg_per_week < -0.9:
                    adaptive_kcal_delta = 140
                    adaptive_reason = (
                        "Cân nặng đang giảm khá nhanh nên hệ thống nâng nhẹ khoảng 140 kcal/ngày để đảm bảo an toàn."
                    )
                else:
                    adaptive_reason = (
                        "Tiến độ giảm cân hiện tại ổn định, giữ nguyên mức năng lượng khuyến nghị."
                    )
            elif goal_type == "gain":
                if weight_trend_kg_per_week < 0.08:
                    adaptive_kcal_delta = 120
                    adaptive_reason = (
                        "Cân nặng chưa nhích rõ theo mục tiêu tăng cơ nên hệ thống cộng thêm khoảng 120 kcal/ngày."
                    )
                elif weight_trend_kg_per_week > 0.6:
                    adaptive_kcal_delta = -100
                    adaptive_reason = (
                        "Cân nặng tăng nhanh hơn dự kiến nên hệ thống điều chỉnh giảm nhẹ 100 kcal/ngày để hạn chế tích mỡ."
                    )
                else:
                    adaptive_reason = "Mức tăng cân đang phù hợp, tiếp tục duy trì khẩu phần hiện tại."
            else:
                if abs(weight_trend_kg_per_week) > 0.45:
                    adaptive_kcal_delta = -100 if weight_trend_kg_per_week > 0 else 100
                    adaptive_reason = (
                        "Cân nặng dao động nhẹ so với mục tiêu giữ cân nên hệ thống cân chỉnh nhẹ mức năng lượng hằng ngày."
                    )

    # 2. Meal habit affinity (completed vs skipped meals)
    meal_affinity: dict[str, float] = {}
    logged_meal_count = 0
    skipped_meal_count = 0
    for log in food_logs:
        result = str(log.get("result", "logged"))
        if result == "logged":
            logged_meal_count += 1
        elif result == "skipped":
            skipped_meal_count += 1
        for item in log.get("items") or []:
            name = str(item.get("name") or item.get("food_name") or "").strip().lower()
            if not name:
                continue
            delta = 0.25 if result == "logged" else -0.4
            meal_affinity[name] = round(meal_affinity.get(name, 0.0) + delta, 2)
        label = str(log.get("mealLabel") or log.get("meal_label") or "")
        if ":" in label:
            meal_name = label.split(":", 1)[1].strip().lower()
            delta = 0.35 if result == "logged" else -0.55
            meal_affinity[meal_name] = round(meal_affinity.get(meal_name, 0.0) + delta, 2)

    # 3. Workout adherence
    completed_workouts = sum(1 for w in workout_logs if str(w.get("result")) == "completed")
    skipped_workouts = sum(1 for w in workout_logs if str(w.get("result")) == "skipped")
    total_workouts = len(workout_logs)
    workout_adherence = (
        round(completed_workouts / total_workouts, 2) if total_workouts > 0 else 0.78
    )

    total_food_decisions = logged_meal_count + skipped_meal_count
    nutrition_adherence = (
        round(logged_meal_count / total_food_decisions, 2) if total_food_decisions > 0 else 0.78
    )
    overall_adherence = round((nutrition_adherence + workout_adherence) / 2.0, 2)

    # 4. Feedback NLP adaptation flags
    adaptation_flags: set[str] = set()
    classified_feedbacks: list[dict] = []
    for fb in feedback_history:
        rating = fb.get("rating")
        comment = fb.get("comment") or ""
        analysis = classify_feedback(comment, int(rating) if rating is not None else None)
        classified_feedbacks.append(analysis)
        for flag in analysis["adaptation_flags"]:
            adaptation_flags.add(flag)

    if "raise_calorie_hint" in adaptation_flags and adaptive_kcal_delta <= 0:
        adaptive_kcal_delta = min(150, adaptive_kcal_delta + 80)
        adaptive_reason = (
            "Dựa trên phản hồi trước đó rằng khẩu phần hơi ít, hệ thống tăng nhẹ năng lượng để bạn ăn dễ chịu hơn."
        )
    elif "lower_calorie_hint" in adaptation_flags and adaptive_kcal_delta >= 0:
        adaptive_kcal_delta = max(-150, adaptive_kcal_delta - 80)
        adaptive_reason = (
            "Dựa trên phản hồi trước đó rằng khẩu phần hơi nhiều, hệ thống điều chỉnh nhẹ xuống để vừa sức hơn."
        )

    safe_floor = 1500 if sex_for_equation == "male" else 1250

    return {
        "adaptive_kcal_delta": int(adaptive_kcal_delta),
        "adaptive_reason": adaptive_reason,
        "safe_kcal_floor": safe_floor,
        "weight_trend_kg_per_week": weight_trend_kg_per_week,
        "meal_affinity": meal_affinity,
        "nutrition_adherence": nutrition_adherence,
        "workout_adherence": workout_adherence,
        "overall_adherence": overall_adherence,
        "logged_meal_count": logged_meal_count,
        "skipped_meal_count": skipped_meal_count,
        "completed_workouts": completed_workouts,
        "skipped_workouts": skipped_workouts,
        "adaptation_flags": sorted(adaptation_flags),
        "classified_feedbacks": classified_feedbacks,
    }


def score_meal_candidate(
    meal: dict,
    role_target_kcal: float,
    goal_type: str,
    closed_loop: dict,
    preferred_tags: list[str] | None = None,
) -> float:
    """Rank a meal candidate balancing nutrition fit, user habits, and feedback signals."""
    kcal_gap = abs(float(meal["kcal"]) - role_target_kcal) / max(120.0, role_target_kcal)
    score = 1.0 - min(0.6, kcal_gap * 0.65)

    # Goal macro alignment
    protein_density = float(meal["protein"]) / max(100.0, float(meal["kcal"]))
    if goal_type == "lose":
        score += min(0.18, protein_density * 2.1)
        if float(meal["fiber_verified_min_g"]) >= 6.0:
            score += 0.08
    elif goal_type == "gain":
        score += min(0.2, protein_density * 1.9)
        if float(meal["kcal"]) >= role_target_kcal * 0.9:
            score += 0.07
    else:
        if float(meal["sodium_mg"]) <= 550:
            score += 0.06

    # Habit affinity from logs
    name_key = str(meal["meal_name"]).strip().lower()
    affinity = float(closed_loop.get("meal_affinity", {}).get(name_key, 0.0))
    score += max(-0.35, min(0.35, affinity * 0.3))

    # Feedback flags
    flags = set(closed_loop.get("adaptation_flags", []))
    tags = set(meal.get("tags", []))
    if "prefer_quick_prep" in flags and meal.get("prep_minutes", 15) <= 12:
        score += 0.14
    if "boost_variety" in flags and affinity > 0.4:
        # Rotate away from meals eaten very often when user says tired of repetition
        score -= 0.18
    if preferred_tags:
        overlap = len(tags.intersection(set(preferred_tags)))
        score += overlap * 0.06

    return round(score, 4)


def build_nutrition_explanation(
    total_kcal: float,
    total_protein: float,
    total_sodium_mg: float,
    total_fiber_min: float,
    targets: dict,
    goal_type: str,
    closed_loop: dict,
) -> dict:
    kcal_mid = (targets["kcal_min"] + targets["kcal_max"]) / 2.0
    kcal_err = abs(total_kcal - kcal_mid) / max(100.0, kcal_mid)
    score = 96 - int(min(18, kcal_err * 80))
    if total_sodium_mg <= targets["sodium_max_mg"]:
        score = min(98, score + 1)
    if total_protein >= targets["protein_min"]:
        score = min(99, score + 1)

    goal_text = {
        "lose": "giảm cân bền vững",
        "gain": "tăng cơ an toàn",
        "maintain": "duy trì sức khỏe",
    }.get(goal_type, "cân bằng năng lượng")

    reasons = [
        f"Năng lượng cả ngày hướng tới mục tiêu {goal_text} ({round(targets['kcal_min'])}–{round(targets['kcal_max'])} kcal).",
        f"Lượng đạm đạt {total_protein} g và lượng muối ở mức {round(total_sodium_mg)} mg (giới hạn {round(targets['sodium_max_mg'])} mg).",
    ]
    if total_fiber_min >= targets["fiber_verified_min_g"]:
        reasons.append(f"Chất xơ đã xác minh đạt tối thiểu {total_fiber_min} g, hỗ trợ no lâu và tiêu hóa tốt.")
    if "prefer_quick_prep" in closed_loop.get("adaptation_flags", []):
        reasons.append("Đã ưu tiên các món dễ chế biến hơn dựa trên nhận xét gần đây của bạn.")
    if "boost_variety" in closed_loop.get("adaptation_flags", []):
        reasons.append("Đã thay đổi khẩu vị để hạn chế lặp lại các món bạn thường ăn gần đây.")
    if closed_loop.get("logged_meal_count", 0) > 0:
        reasons.append("Đã ghi nhận thói quen ăn uống thực tế của bạn để ưu tiên những bữa dễ duy trì.")

    return {
        "match_score": max(72, min(98, score)),
        "reasons": reasons,
        "adaptive_note": closed_loop.get("adaptive_reason"),
    }


def build_workout_explanation(
    program: dict,
    days_per_week: int,
    max_minutes: int,
    equipment: str,
    closed_loop: dict,
) -> dict:
    score = int(round(min(98, max(76, float(program.get("rank_score", 1.2)) * 60))))
    reasons = [
        f"Khớp trọn vẹn {days_per_week} buổi mỗi tuần và thời lượng khoảng {round(program['estimated_minutes'])} phút (trong giới hạn {max_minutes} phút của bạn).",
        f"Phù hợp hoàn toàn với dụng cụ '{equipment}' để bạn tập mượt không phải chờ hoặc đổi máy giữa chừng.",
        f"Tỷ lệ bài tập phối hợp nhiều nhóm cơ đạt {program['compound_pct']}%, tối ưu hiệu quả trên mỗi phút tập.",
    ]
    if "reduce_workout_volume" in closed_loop.get("adaptation_flags", []):
        reasons.append("Đã cân nhắc phản hồi trước đây để ưu tiên lịch tập vừa sức và dễ hồi phục hơn.")
    if "prefer_shorter_sessions" in closed_loop.get("adaptation_flags", []):
        reasons.append("Đã ưu tiên chương trình có thời lượng buổi gọn nhẹ hơn theo lịch sinh hoạt của bạn.")

    return {
        "match_score": score,
        "reasons": reasons,
        "adaptive_note": (
            f"Tỷ lệ hoàn thành gần đây của bạn đạt {int(closed_loop.get('workout_adherence', 0.78) * 100)}%."
            if closed_loop.get("completed_workouts", 0) + closed_loop.get("skipped_workouts", 0) > 0
            else None
        ),
    }
