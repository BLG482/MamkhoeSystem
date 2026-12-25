import uuid
import httpx

from app.core.config import get_settings
from app.intelligence.catalog import EQUIPMENT_COMPATIBILITY, WORKOUT_PROGRAMS
from app.intelligence.closed_loop import (
    analyze_closed_loop_context,
    build_workout_explanation,
)
from app.intelligence.clustering import predict_user_persona
from app.processors.base import ProcessorOutput


class WorkoutProcessor:
    """
    Bộ xử lý xếp hạng lịch tập theo tuần tích hợp phản hồi khép kín:
    - Nếu cấu hình WORKOUT_AI_URL trong .env: gọi sang dịch vụ bên ngoài.
    - Ngược lại: lọc điều kiện cứng (số buổi, thời lượng tối đa, dụng cụ) rồi chấm điểm
      ưu tiên theo mục tiêu, trình độ, thói quen hoàn thành và phản hồi người dùng.
    """

    processor_version = "workout-proc-adaptive-v2.0"
    model_version = "closed-loop-ranker-v1.0"
    data_version = "workout-catalog-v1.2"

    def recommend(self, input_payload: dict) -> ProcessorOutput:
        days_per_week = int(input_payload.get("days_per_week", 3))
        max_minutes = int(input_payload.get("max_minutes", 60))
        equipment = str(input_payload.get("equipment", "Full Gym"))

        if days_per_week < 2 or days_per_week > 5:
            return ProcessorOutput(
                execution_status="invalid_input",
                result_code="INVALID_DAYS_PER_WEEK",
                error_message="Số buổi tập mỗi tuần cần nằm trong khoảng 2 đến 5 buổi.",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

        settings = get_settings()
        if settings.WORKOUT_AI_URL:
            return self._call_external_ai(
                settings.WORKOUT_AI_URL, input_payload, settings.AI_TIMEOUT_SECONDS
            )

        return self._run_adaptive_ranker(days_per_week, max_minutes, equipment, input_payload)

    def _call_external_ai(
        self, url: str, input_payload: dict, timeout_s: float
    ) -> ProcessorOutput:
        try:
            with httpx.Client(timeout=timeout_s) as client:
                resp = client.post(url, json=input_payload)
                resp.raise_for_status()
                data = resp.json()
            return ProcessorOutput(**data)
        except httpx.TimeoutException:
            return ProcessorOutput(
                execution_status="timeout",
                result_code="AI_TIMEOUT",
                error_message="Quá thời gian tìm lịch tập phù hợp. Vui lòng thử lại.",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )
        except Exception as exc:
            return ProcessorOutput(
                execution_status="error",
                result_code="AI_SERVICE_ERROR",
                error_message=f"Lỗi gọi dịch vụ xếp hạng bài tập: {exc}",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

    def _run_adaptive_ranker(
        self,
        days_per_week: int,
        max_minutes: int,
        equipment: str,
        input_payload: dict,
    ) -> ProcessorOutput:
        allowed_equipment = set(EQUIPMENT_COMPATIBILITY.get(equipment, [equipment]))
        strict_matches = [
            p
            for p in WORKOUT_PROGRAMS
            if p["equipment"] in allowed_equipment
            and p["days_per_week"] == days_per_week
            and p["estimated_minutes"] <= max_minutes
        ]

        if not strict_matches:
            return ProcessorOutput(
                execution_status="infeasible",
                result_code="NO_FEASIBLE_PROGRAM",
                error_message=(
                    f"Chưa tìm được lịch tập phù hợp đồng thời {days_per_week} buổi/tuần, "
                    f"tối đa {max_minutes} phút/buổi với dụng cụ '{equipment}'. Bạn thử tăng thời lượng hoặc đổi nhóm dụng cụ nhé."
                ),
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

        goal = str(input_payload.get("goal", "hypertrophy"))
        level = str(input_payload.get("level", "beginner"))
        week_index = int(input_payload.get("week_index", 1))

        closed_loop = analyze_closed_loop_context(
            goal_type="gain" if goal == "hypertrophy" else "maintain",
            sex_for_equation=str(input_payload.get("sex_for_equation", "female")),
            measurements=input_payload.get("measurements"),
            food_logs=input_payload.get("food_logs"),
            workout_logs=input_payload.get("workout_logs"),
            feedback_history=input_payload.get("feedback_history"),
        )
        flags = set(closed_loop.get("adaptation_flags", []))

        scored_candidates: list[dict] = []
        for prog in strict_matches:
            score = float(prog["base_score"])
            if prog["goal"] == goal:
                score += 0.25
            if prog["level"] == level:
                score += 0.20
            if prog["equipment"] == equipment:
                score += 0.12
            if "prefer_shorter_sessions" in flags and prog["estimated_minutes"] <= 42:
                score += 0.10
            if "reduce_workout_volume" in flags and prog["avg_sets_per_session"] <= 13:
                score += 0.08
            if (
                prog["source_program_ref"] == "boostcamp-hero-build-2-ppl"
                and goal == "hypertrophy"
                and level == "beginner"
            ):
                score += 0.08

            sessions_out = []
            for s in prog["sessions"]:
                exercises_out = [
                    {
                        "exercise_key": str(uuid.uuid4()),
                        "exercise_order": idx,
                        "source_exercise_ref": ex["source_exercise_ref"],
                        "exercise_name": ex["exercise_name"],
                        "prescription_type": ex["prescription_type"],
                        "sets": ex["sets"],
                        "reps_min": ex["reps_min"],
                        "reps_max": ex["reps_max"],
                        "reps_text": ex["reps_text"],
                        "intensity_note": ex["intensity_note"],
                        "duration_seconds": ex["duration_seconds"],
                        "rest_seconds": ex["rest_seconds"],
                        "weight_kg": ex["weight_kg"],
                    }
                    for idx, ex in enumerate(s["exercises"], start=1)
                ]
                sessions_out.append(
                    {
                        "session_key": f"session-{s['session_order']}",
                        "session_order": s["session_order"],
                        "day_label": s["day_label"],
                        "session_name": s["session_name"],
                        "image": s["image"],
                        "estimated_duration_minutes": s["estimated_duration_minutes"],
                        "exercises": exercises_out,
                    }
                )

            scored_candidates.append(
                {
                    "source_program_ref": prog["source_program_ref"],
                    "program_name": prog["program_name"],
                    "goal": prog["goal"],
                    "level": prog["level"],
                    "equipment": prog["equipment"],
                    "days_per_week": prog["days_per_week"],
                    "avg_exercises_per_session": prog["avg_exercises_per_session"],
                    "avg_sets_per_session": prog["avg_sets_per_session"],
                    "estimated_minutes": prog["estimated_minutes"],
                    "target_rep_zone_pct": prog["target_rep_zone_pct"],
                    "compound_pct": prog["compound_pct"],
                    "equipment_purity_pct": prog["equipment_purity_pct"],
                    "rank_score": round(score, 3),
                    "sessions": sessions_out,
                }
            )

        scored_candidates.sort(key=lambda c: c["rank_score"], reverse=True)
        top = scored_candidates[0]
        persona = predict_user_persona(
            input_payload,
            goal_type="gain" if goal == "hypertrophy" else "maintain",
            adherence_rate=closed_loop["overall_adherence"],
        )
        explanation = build_workout_explanation(
            top, days_per_week, max_minutes, equipment, closed_loop
        )

        return ProcessorOutput(
            execution_status="passed",
            result_code="PASSED_ADAPTIVE",
            processor_version=self.processor_version,
            model_version=self.model_version,
            data_version=self.data_version,
            target_snapshot={
                "goal": goal,
                "level": level,
                "days_per_week": days_per_week,
                "max_minutes": max_minutes,
                "equipment": equipment,
                "week_index": week_index,
            },
            validation_snapshot={
                "source_program_ref": top["source_program_ref"],
                "program_name": top["program_name"],
                "equipment_purity_pct": top["equipment_purity_pct"],
                "explanation": explanation,
                "persona": persona,
            },
            payload={
                "source_program_ref": top["source_program_ref"],
                "program_name": top["program_name"],
                "week_index": week_index,
                "sessions": top["sessions"],
                "top_candidates": scored_candidates[:5],
            },
        )
