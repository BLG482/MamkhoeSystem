from datetime import date
import uuid
from typing import Literal
import httpx
from pydantic import BaseModel, Field, PositiveInt

from app.core.config import get_settings
from app.processors.base import ProcessorOutput


class Exercise(BaseModel):
    exercise_key: uuid.UUID
    exercise_order: PositiveInt
    exercise_name: str = Field(min_length=1, max_length=200)
    source_exercise_ref: str = Field(min_length=1, max_length=200)
    prescription_type: Literal["reps", "duration"]
    sets: PositiveInt
    reps_min: PositiveInt | None = None
    reps_max: PositiveInt | None = None
    duration_seconds: PositiveInt | None = None
    rest_seconds: int = Field(ge=0)


class Session(BaseModel):
    session_key: uuid.UUID
    session_name: str = Field(min_length=1, max_length=200)
    session_order: PositiveInt
    scheduled_date: date
    estimated_duration_minutes: PositiveInt
    exercises: list[Exercise] = Field(min_length=1)


def validate_week(payload, request):
    start = date.fromisoformat(request["context"]["period_start"])
    profile = request["profile"]
    sessions = payload["sessions"]
    if len(sessions) != profile["days_per_week"]:
        raise ValueError("Incomplete week")
    previous = -1
    for index, raw in enumerate(sessions, 1):
        session = Session.model_validate(raw)
        day = (session.scheduled_date - start).days
        if not previous < day < 7 or session.session_order != index:
            raise ValueError("Invalid session order")
        previous = day
        if session.estimated_duration_minutes > profile["minutes_per_session"]:
            raise ValueError("Session over budget")
        seen = set(request["context"]["exclude_exercise_ids"])
        for order, ex in enumerate(session.exercises, 1):
            if ex.source_exercise_ref in seen or ex.exercise_order != order:
                raise ValueError("Invalid exercise selection")
            seen.add(ex.source_exercise_ref)
            if ex.prescription_type == "duration":
                if not ex.duration_seconds:
                    raise ValueError("Missing duration")
            elif not ex.reps_min or not ex.reps_max or ex.reps_min > ex.reps_max:
                raise ValueError("Invalid reps")


class WorkoutProcessor:
    """Forward normalized inputs to HTTP. Flat inputs are only for legacy demo tests."""

    processor_version = "workout-proc-scaffold-v1.0"
    model_version = "lgbm-ranker-42f-placeholder"
    data_version = "boostcamp-952-programs"

    def recommend(self, input_payload: dict) -> ProcessorOutput:
        if "profile" in input_payload:
            settings = get_settings()
            if not settings.WORKOUT_AI_URL:
                return ProcessorOutput(
                    execution_status="error", result_code="AI_NOT_CONFIGURED",
                    error_message="Chưa cấu hình WORKOUT_AI_URL.",
                    processor_version=self.processor_version, model_version="unavailable", data_version="unavailable",
                )
            return self._call_external_ai(settings.WORKOUT_AI_URL, input_payload, settings.AI_TIMEOUT_SECONDS)

        # Legacy flat fixtures are local demos only. Never forward them to an AI service.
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

        return self._run_scaffold_stub(days_per_week, max_minutes, equipment, input_payload)

    def _call_external_ai(self, url: str, input_payload: dict, timeout_s: float) -> ProcessorOutput:
        try:
            with httpx.Client(timeout=timeout_s) as client:
                resp = client.post(url, json=input_payload)
                resp.raise_for_status()
                data = resp.json()
            output = ProcessorOutput(**data)
            if output.execution_status == "passed":
                validate_week(output.payload, input_payload)
            return output
        except httpx.TimeoutException:
            return ProcessorOutput(
                execution_status="timeout",
                result_code="AI_TIMEOUT",
                error_message="Hết thời gian xử lý từ bộ xếp hạng bài tập.",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )
        except (ValueError, KeyError, TypeError, httpx.HTTPError, AttributeError):
            return ProcessorOutput(
                execution_status="error",
                result_code="AI_SERVICE_ERROR",
                error_message="Dịch vụ lịch tập không khả dụng hoặc trả về lịch không hợp lệ.",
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
