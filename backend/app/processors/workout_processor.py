import uuid
import httpx

from app.core.config import get_settings
from app.processors.base import ProcessorOutput


class WorkoutProcessor:
    """
    Khung bộ xử lý đề xuất bài tập (Chương 4 & Mục 5.3).
    - Nếu cấu hình WORKOUT_AI_URL trong .env: gọi sang dịch vụ Recommend.py / boostcamp_only.py của đồng đội.
    - Nếu chưa cấu hình URL: chạy bộ khung mẫu trích xuất cấu trúc Hero Build 2.0 PPL (Boostcamp)
      hoặc trả về trạng thái infeasible khi điều kiện cứng không đáp ứng.
    """

    processor_version = "workout-proc-scaffold-v1.0"
    model_version = "lgbm-ranker-42f-placeholder"
    data_version = "boostcamp-952-programs"

    def recommend(self, input_payload: dict) -> ProcessorOutput:
        days_per_week = int(input_payload.get("days_per_week", 3))
        max_minutes = int(input_payload.get("max_minutes", 60))
        equipment = input_payload.get("equipment", "Full Gym")

        if days_per_week < 2 or days_per_week > 5:
            return ProcessorOutput(
                execution_status="invalid_input",
                result_code="INVALID_DAYS_PER_WEEK",
                error_message="Số buổi tập mỗi tuần phải nằm trong phạm vi 2–5 buổi.",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

        settings = get_settings()
        if settings.WORKOUT_AI_URL:
            return self._call_external_ai(settings.WORKOUT_AI_URL, input_payload, settings.AI_TIMEOUT_SECONDS)

        # TODO: PLUG IN TEAMMATE'S BOOSTCAMP LIGHTGBM RANKER (Recommend.py / boostcamp_only.py) HERE
        return self._run_scaffold_stub(days_per_week, max_minutes, equipment, input_payload)

    def _call_external_ai(self, url: str, input_payload: dict, timeout_s: float) -> ProcessorOutput:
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
                error_message="Hết thời gian xử lý từ bộ xếp hạng bài tập.",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )
        except Exception as exc:
            return ProcessorOutput(
                execution_status="error",
                result_code="AI_SERVICE_ERROR",
                error_message=f"Lỗi gọi bộ xử lý bài tập: {exc}",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

    def _run_scaffold_stub(
        self,
        days_per_week: int,
        max_minutes: int,
        equipment: str,
        input_payload: dict,
    ) -> ProcessorOutput:
        if max_minutes < 30:
            return ProcessorOutput(
                execution_status="infeasible",
                result_code="NO_FEASIBLE_PROGRAM",
                error_message=(
                    f"Không tìm thấy chương trình đáp ứng đồng thời {days_per_week} buổi/tuần, "
                    f"tối đa {max_minutes} phút/buổi với nhóm dụng cụ '{equipment}'."
                ),
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

        week_index = int(input_payload.get("week_index", 1))
        base_sessions = [
            {
                "session_key": str(uuid.uuid4()),
                "session_order": 1,
                "session_name": "Buổi 1 – Nhóm cơ đẩy (Push)",
                "estimated_duration_minutes": 42.0,
                "exercises": [
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 1, "source_exercise_ref": "BC-101", "exercise_name": "Đẩy ngực tạ đơn ghế phẳng", "prescription_type": "reps", "sets": 3, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 90, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 2, "source_exercise_ref": "BC-102", "exercise_name": "Đẩy ngực tạ đơn ghế dốc lên", "prescription_type": "reps", "sets": 3, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 90, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 3, "source_exercise_ref": "BC-103", "exercise_name": "Xà kép có trợ lực", "prescription_type": "reps", "sets": 3, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 75, "weight_kg": None},
                ],
            },
            {
                "session_key": str(uuid.uuid4()),
                "session_order": 2,
                "session_name": "Buổi 2 – Nhóm cơ kéo (Pull)",
                "estimated_duration_minutes": 40.0,
                "exercises": [
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 1, "source_exercise_ref": "BC-201", "exercise_name": "Kéo lưng Pendlay Row", "prescription_type": "reps", "sets": 1, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 90, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 2, "source_exercise_ref": "BC-202", "exercise_name": "Kéo xô máy Lat Pulldown", "prescription_type": "reps", "sets": 3, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 75, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 3, "source_exercise_ref": "BC-204", "exercise_name": "Face Pull dây thừng", "prescription_type": "reps", "sets": 2, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 60, "weight_kg": None},
                ],
            },
            {
                "session_key": str(uuid.uuid4()),
                "session_order": 3,
                "session_name": "Buổi 3 – Nhóm cơ thân dưới (Legs)",
                "estimated_duration_minutes": 43.0,
                "exercises": [
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 1, "source_exercise_ref": "BC-301", "exercise_name": "Gánh đùi máy Hack Squat", "prescription_type": "reps", "sets": 3, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 90, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 2, "source_exercise_ref": "BC-302", "exercise_name": "Stiff Leg Deadlift", "prescription_type": "reps", "sets": 3, "reps_min": 8, "reps_max": 8, "duration_seconds": None, "rest_seconds": 90, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 3, "source_exercise_ref": "BC-303", "exercise_name": "Đạp đùi máy Leg Press", "prescription_type": "reps", "sets": 2, "reps_min": 12, "reps_max": 12, "duration_seconds": None, "rest_seconds": 75, "weight_kg": None},
                ],
            },
            {
                "session_key": str(uuid.uuid4()),
                "session_order": 4,
                "session_name": "Buổi 4 – Thân trên bổ trợ",
                "estimated_duration_minutes": 42.0,
                "exercises": [
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 1, "source_exercise_ref": "BC-401", "exercise_name": "Đẩy vai tạ đơn ngồi", "prescription_type": "reps", "sets": 3, "reps_min": 10, "reps_max": 12, "duration_seconds": None, "rest_seconds": 75, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 2, "source_exercise_ref": "BC-402", "exercise_name": "Plank giữ bụng", "prescription_type": "duration", "sets": 3, "reps_min": None, "reps_max": None, "duration_seconds": 40, "rest_seconds": 45, "weight_kg": None},
                ],
            },
            {
                "session_key": str(uuid.uuid4()),
                "session_order": 5,
                "session_name": "Buổi 5 – Thân dưới & Core",
                "estimated_duration_minutes": 44.0,
                "exercises": [
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 1, "source_exercise_ref": "BC-501", "exercise_name": "Hip Thrust", "prescription_type": "reps", "sets": 3, "reps_min": 10, "reps_max": 12, "duration_seconds": None, "rest_seconds": 90, "weight_kg": None},
                    {"exercise_key": str(uuid.uuid4()), "exercise_order": 2, "source_exercise_ref": "BC-502", "exercise_name": "Dead Bug", "prescription_type": "reps", "sets": 3, "reps_min": 10, "reps_max": 10, "duration_seconds": None, "rest_seconds": 45, "weight_kg": None},
                ],
            },
        ]

        selected_sessions = base_sessions[:days_per_week]
        return ProcessorOutput(
            execution_status="passed",
            result_code="PASSED_SCAFFOLD",
            processor_version=self.processor_version,
            model_version=self.model_version,
            data_version=self.data_version,
            target_snapshot={
                "goal": input_payload.get("goal"),
                "level": input_payload.get("level"),
                "days_per_week": days_per_week,
                "max_minutes": max_minutes,
                "equipment": equipment,
                "week_index": week_index,
            },
            validation_snapshot={
                "source_program_ref": "boostcamp-hero-build-2-ppl",
                "program_name": "Hero Build 2.0 PPL",
                "equipment_purity_pct": 100.0,
                "note": "Kết quả từ khung mẫu; thay thế bằng mô hình LightGBM Ranker 42 đặc trưng của đồng đội.",
            },
            payload={
                "source_program_ref": "boostcamp-hero-build-2-ppl",
                "program_name": "Hero Build 2.0 PPL",
                "week_index": week_index,
                "sessions": selected_sessions,
            },
        )
