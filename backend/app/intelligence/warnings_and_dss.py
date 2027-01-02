"""7-day early warning system & Ridge + energy-balance What-If weight simulator."""

from __future__ import annotations

from datetime import datetime, timedelta
import numpy as np
from sklearn.linear_model import Ridge

from app.core.calendar import daily_weights, local_today, week_logs
from app.intelligence.behavior import WEEKS, unusual_point


def _parse_date(raw: object) -> datetime | None:
    if not raw:
        return None
    s = str(raw)[:10]
    try:
        return datetime.strptime(s, "%Y-%m-%d")
    except ValueError:
        return None


def generate_early_warnings(
    profile: dict,
    goal_type: str,
    measurements: list[dict] | None = None,
    food_logs: list[dict] | None = None,
    workout_logs: list[dict] | None = None,
    target_protein_min: float | None = None,
    sodium_max_mg: float = 2000.0,
) -> list[dict]:
    """Produce prioritized plain-Vietnamese health & habit warnings over the last 7 days."""
    measurements = measurements or []
    food_logs = food_logs or []
    workout_logs = workout_logs or []

    today = local_today()
    warnings: list[dict] = []
    recent_food = week_logs(food_logs, "eaten_date", today)
    recent_work = week_logs(workout_logs, "workout_date", today)

    # 1. Drop-off / habit risk
    skipped_meals = sum(1 for l in recent_food if str(l.get("result")) == "skipped")
    logged_meals = sum(1 for l in recent_food if str(l.get("result")) == "logged")
    if skipped_meals >= 2 and skipped_meals >= logged_meals * 0.4:
        warnings.append(
            {
                "id": "warn-meal-skip",
                "severity": "medium",
                "category": "habit",
                "title": "Bạn bỏ bữa hơi nhiều tuần này",
                "message": (
                    f"Trong 7 ngày qua có {skipped_meals} bữa được đánh dấu bỏ qua. "
                    "Hãy thử đổi sang món gọn hơn để dễ duy trì đều đặn."
                ),
                "action_label": "Xem gợi ý thực đơn",
                "action_route": "/de-xuat/dinh-duong",
            }
        )

    # 2. Daily protein & incomplete data checks
    daily_totals: dict[str, dict[str, float]] = {}
    has_missing_info = False
    for log in recent_food:
        if str(log.get("result")) != "logged":
            continue
        day = str(log.get("date") or log.get("eaten_date") or "")[:10]
        bucket = daily_totals.setdefault(day, {"kcal": 0.0, "protein": 0.0, "sodium": 0.0})
        if not log.get("items"):
            has_missing_info = True
        for item in log.get("items") or []:
            kcal = item.get("kcal") if "kcal" in item else item.get("energy_kcal")
            pro = item.get("protein") if "protein" in item else item.get("protein_g")
            sod = item.get("sodiumMg") if "sodiumMg" in item else item.get("sodium_mg")
            if kcal is None or pro is None:
                has_missing_info = True
            else:
                bucket["kcal"] += float(kcal)
                bucket["protein"] += float(pro)
            if sod is not None:
                bucket["sodium"] += float(sod)

    weight_kg = float(profile.get("weight_kg", 60))
    expected_protein = float(target_protein_min or round(weight_kg * 1.4))
    if daily_totals:
        avg_protein = sum(d["protein"] for d in daily_totals.values()) / len(daily_totals)
        high_sodium_days = sum(1 for d in daily_totals.values() if d["sodium"] > sodium_max_mg)

        if avg_protein < expected_protein * 0.72 and not has_missing_info:
            warnings.append(
                {
                    "id": "warn-low-protein",
                    "severity": "medium",
                    "category": "nutrition",
                    "title": "Lượng đạm trung bình đang hơi thấp",
                    "message": (
                        f"Trung bình mỗi ngày đạt khoảng {round(avg_protein)} g đạm, thấp hơn mức gợi ý {round(expected_protein)} g. "
                        "Bạn có thể thêm sữa chua Hy Lạp, trứng hoặc ức gà ở bữa phụ."
                    ),
                    "action_label": "Ghi nhật ký ăn uống",
                    "action_route": "/nhat-ky/an-uong",
                }
            )
        if high_sodium_days >= 2:
            warnings.append(
                {
                    "id": "warn-high-sodium",
                    "severity": "high",
                    "category": "nutrition",
                    "title": "Lượng muối vượt mức khuyến nghị",
                    "message": (
                        f"Có {high_sodium_days} ngày gần đây lượng muối vượt {round(sodium_max_mg)} mg. "
                        "Hạn chế nước sốt mặn và ưu tiên món hấp/nướng nhẹ sẽ dễ chịu hơn."
                    ),
                    "action_label": "Đổi sang món thanh đạm",
                    "action_route": "/de-xuat/dinh-duong",
                }
            )

    if has_missing_info:
        warnings.append(
            {
                "id": "warn-missing-food-info",
                "severity": "low",
                "category": "data",
                "title": "Một vài món ăn chưa đủ thông tin dinh dưỡng",
                "message": (
                    "Các món tự khai bỏ trống năng lượng hoặc đạm không được cộng nhầm thành 0. "
                    "Bổ sung ước lượng giúp dự đoán tiến độ sát thực tế hơn."
                ),
                "action_label": "Cập nhật nhật ký",
                "action_route": "/nhat-ky/an-uong",
            }
        )

    # 3. Consecutive workout / overtraining check
    workout_dates = sorted(
        {
            str(l.get("date") or l.get("workout_date") or "")[:10]
            for l in recent_work
            if str(l.get("result")) in ("completed", "partial")
        }
    )
    max_streak = 0
    cur_streak = 0
    prev_dt: datetime | None = None
    for d_str in workout_dates:
        dt = _parse_date(d_str)
        if dt is None:
            continue
        if prev_dt and (dt - prev_dt).days == 1:
            cur_streak += 1
        else:
            cur_streak = 1
        max_streak = max(max_streak, cur_streak)
        prev_dt = dt

    if max_streak >= 4:
        warnings.append(
            {
                "id": "warn-rest-day",
                "severity": "high",
                "category": "workout",
                "title": "Cơ thể cần một ngày nghỉ hồi phục",
                "message": (
                    f"Bạn đã tập liên tiếp {max_streak} ngày gần đây. "
                    "Thêm 1 ngày nghỉ nhẹ hoặc giãn cơ giúp tránh quá tải và duy trì sức bền tốt hơn."
                ),
                "action_label": "Xem lịch tập",
                "action_route": "/ke-hoach",
            }
        )

    # Use the same daily observations and history window as the behavior panel.
    since = today - timedelta(days=7 * WEEKS - 1)
    points = [(t.date(), kg) for t, kg in daily_weights(measurements) if since <= t.date() <= today]
    if len(points) >= 2 and (today - points[-1][0]).days <= 7:
        last_day, weight = points[-1]
        prev_day, previous = points[-2]
        days = (last_day - prev_day).days
        delta = round(weight - previous, 2)
        # Short intervals show the observed difference, never a weekly extrapolation.
        large_change = abs(delta) * 7 > max(7, days)
        if large_change or unusual_point(points, "Cân nặng", "kg"):
            warnings.append({
                "id": "warn-weight-review", "severity": "medium", "category": "progress",
                "title": "Kiểm tra lại số đo cân nặng",
                "message": (
                    f"Hai lần đo gần nhất là {previous:g} kg và {weight:g} kg, cách nhau {days} ngày. "
                    "Số đo mới khác nhiều so với lịch sử. Hãy kiểm tra lại giá trị và đơn vị đã nhập."
                ),
                "action_label": "Xem số đo", "action_route": "/tien-do#can-nang",
            })
        elif (last_day - points[0][0]).days >= 7 and (
            round(points[0][1] - weight, 2) * 7 > (last_day - points[0][0]).days
        ):
            span = (last_day - points[0][0]).days
            warnings.append({
                "id": "warn-fast-loss", "severity": "high", "category": "progress",
                "title": "Cân nặng giảm nhanh trong thời gian theo dõi",
                "message": f"Bạn đã giảm {points[0][1] - weight:g} kg trong {span} ngày. Hãy kiểm tra lại các số đo.",
                "action_label": "Xem số đo", "action_route": "/tien-do#can-nang",
            })
        elif goal_type == "lose":
            recent = [(d, kg) for d, kg in points if (last_day - d).days <= 14]
            if (len(recent) >= 3 and (last_day - recent[0][0]).days == 14
                    and max(kg for _, kg in recent) - min(kg for _, kg in recent) < 0.16):
                warnings.append({
                    "id": "warn-plateau", "severity": "low", "category": "progress",
                    "title": "Cân nặng ít thay đổi",
                    "message": "Các số đo trong 14 ngày trước lần cân gần nhất gần như không đổi.",
                    "action_label": "Xem số đo", "action_route": "/tien-do#can-nang",
                })

    if not warnings and not recent_food and not recent_work:
        warnings.append({
            "id": "no-recent-logs", "severity": "info", "category": "habit",
            "title": "Chưa có nhật ký trong 7 ngày qua",
            "message": "Ghi lại bữa ăn hoặc buổi tập để bắt đầu theo dõi thói quen.",
            "action_label": "Ghi nhật ký ăn uống", "action_route": "/nhat-ky/an-uong",
        })

    if not warnings:
        warnings.append(
            {
                "id": "warn-all-good",
                "severity": "info",
                "category": "habit",
                "title": "Nhịp sinh hoạt đang rất ổn định",
                "message": (
                    "Chưa ghi nhận dấu hiệu lệch dinh dưỡng hay quá tải nào. "
                    "Hãy tiếp tục ghi nhận bữa ăn và buổi tập để hệ thống hiểu thói quen của bạn sát hơn."
                ),
                "action_label": "Cập nhật nhật ký",
                "action_route": "/nhat-ky/an-uong",
            }
        )

    severity_rank = {"high": 0, "medium": 1, "low": 2, "info": 3}
    warnings.sort(key=lambda w: severity_rank.get(w["severity"], 9))
    return warnings


def simulate_what_if(
    current_weight_kg: float,
    goal_type: str,
    target_weight_kg: float | None,
    calorie_delta_kcal: int,
    workouts_per_week: int,
    horizon_weeks: int,
    measurements: list[dict] | None = None,
) -> dict:
    """
    Forecast weight trajectory using Ridge regression trend (when >=3 measurements exist)
    blended with energy-balance physics (~7700 kcal per kg body mass).
    """
    measurements = measurements or []
    horizon_weeks = max(4, min(12, int(horizon_weeks)))
    workouts_per_week = max(2, min(5, int(workouts_per_week)))
    calorie_delta_kcal = max(-400, min(400, int(calorie_delta_kcal)))

    # Historical slope via Ridge regression when enough points exist
    pts = daily_weights(measurements)

    historical_weekly_slope = 0.0
    used_trend_model = False
    if len(pts) >= 3:
        t0 = pts[0][0]
        x = np.array([[(dt - t0).days / 7.0] for dt, _ in pts], dtype=float)
        y = np.array([w for _, w in pts], dtype=float)
        if float(np.ptp(x)) > 0.2:
            ridge = Ridge(alpha=1.5)
            ridge.fit(x, y)
            historical_weekly_slope = float(np.clip(ridge.coef_[0], -0.9, 0.9))
            used_trend_model = True

    # Baseline rate from current goal + historical trend
    goal_base_slope = -0.35 if goal_type == "lose" else (0.22 if goal_type == "gain" else 0.0)
    if used_trend_model:
        baseline_weekly_slope = 0.55 * historical_weekly_slope + 0.45 * goal_base_slope
    else:
        baseline_weekly_slope = goal_base_slope

    # Energy balance delta relative to default 3 workouts/week (~210 kcal burn per session)
    extra_workout_kcal_per_day = ((workouts_per_week - 3) * 210.0) / 7.0
    adjusted_kcal_shift_per_day = calorie_delta_kcal - extra_workout_kcal_per_day
    adjusted_weekly_slope = baseline_weekly_slope + (adjusted_kcal_shift_per_day * 7.0) / 7700.0
    # Soft metabolic adaptation damping at extreme weeks
    adjusted_weekly_slope = float(np.clip(adjusted_weekly_slope, -1.15, 0.85))

    points: list[dict] = []
    exact_current_weight = float(current_weight_kg)
    min_floor = min(30.0, exact_current_weight)
    for wk in range(0, horizon_weeks + 1):
        if wk == 0:
            base_w = exact_current_weight
            proj_w = exact_current_weight
        else:
            damping = 1.0 - 0.015 * max(0, wk - 2)
            base_w = round(max(min_floor, exact_current_weight + baseline_weekly_slope * wk * damping), 1)
            proj_w = round(max(min_floor, exact_current_weight + adjusted_weekly_slope * wk * damping), 1)
        points.append(
            {
                "week": wk,
                "label": "Hiện tại" if wk == 0 else f"Tuần {wk}",
                "baseline_weight_kg": base_w,
                "projected_weight_kg": proj_w,
            }
        )

    final_projected = points[-1]["projected_weight_kg"]
    total_change = round(final_projected - current_weight_kg, 1)

    # Estimate weeks to target weight if provided and heading toward it
    weeks_to_target: int | None = None
    if target_weight_kg is not None and abs(adjusted_weekly_slope) >= 0.05:
        diff = target_weight_kg - current_weight_kg
        if diff * adjusted_weekly_slope > 0:
            est = int(np.ceil(abs(diff / adjusted_weekly_slope)))
            if 1 <= est <= 52:
                weeks_to_target = est

    if adjusted_weekly_slope < -0.85:
        safety_level = "caution"
        safety_note = (
            "Nhịp giảm hơi nhanh. Bạn có thể nới nhẹ lượng ăn hoặc giảm bớt độ cắt năng lượng để giữ sức và cơ bắp tốt hơn."
        )
    elif adjusted_weekly_slope > 0.6:
        safety_level = "caution"
        safety_note = (
            "Cân nặng có xu hướng tăng khá nhanh. Mức tăng gọn hơn (0.2–0.4 kg/tuần) sẽ giúp tăng cơ sạch hơn."
        )
    else:
        safety_level = "safe"
        safety_note = "Tốc độ thay đổi cân nặng nằm trong ngưỡng an toàn và dễ duy trì dài hạn."

    direction = "giảm" if total_change < -0.1 else ("tăng" if total_change > 0.1 else "ổn định quanh")
    summary = (
        f"Sau {horizon_weeks} tuần, cân nặng dự kiến {direction} còn khoảng {final_projected} kg "
        f"({'+' if total_change > 0 else ''}{total_change} kg so với hiện tại)."
    )

    return {
        "current_weight_kg": exact_current_weight,
        "target_weight_kg": target_weight_kg,
        "horizon_weeks": horizon_weeks,
        "weekly_rate_kg": round(adjusted_weekly_slope, 2),
        "final_projected_weight_kg": final_projected,
        "total_change_kg": total_change,
        "weeks_to_target": weeks_to_target,
        "safety_level": safety_level,
        "safety_note": safety_note,
        "summary": summary,
        "used_historical_trend": used_trend_model,
        "points": points,
    }
