from datetime import date
from typing import Optional, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, StrictInt, model_validator

from app.schemas.health import Input, Nutrition, Workout


class NutritionRecommendRequest(Nutrition):
    client_request_key: UUID | None = None
    target_date: date
    use_learned: StrictBool = False
    blind_evaluation: StrictBool = False
    preference_shift: StrictBool = False
    temporary_goal: Literal['maintain', 'lose_weight', 'gain_muscle'] | None = None
    temporary_resistance_training: StrictBool | None = None
    remember_trial_feedback: StrictBool = False


class WorkoutProgramRequest(Input):
    goal: Literal["muscle_gain", "fat_loss", "maintenance", "endurance", "flexibility"]
    weeks: Literal[4, 8, 12] = 8
    settings: Workout


class WorkoutRecommendRequest(Input):
    client_request_key: UUID | None = None
    period_start: date = Field(le=date(9999, 12, 25))
    week_index: int = Field(default=1, ge=1, le=12, strict=True)
    fatigue: int = Field(default=3, ge=1, le=5, strict=True)
    program: WorkoutProgramRequest | None = None
    continue_from_plan_id: int | None = Field(default=None, gt=0, strict=True)

    @model_validator(mode="after")
    def program_mode(self):
        if self.program and self.continue_from_plan_id:
            raise ValueError("Chỉ chọn tạo chương trình hoặc tiếp tục tuần sau.")
        if (self.program or self.continue_from_plan_id) and self.week_index != 1:
            raise ValueError("Hệ thống tự tính tuần trong chương trình.")
        return self


class PlanActionRequest(BaseModel):
    expected_row_version: Optional[int] = None
    confirm_goal_change: StrictBool = False
    complete_program: StrictBool = False


class RescheduleSessionRequest(Input):
    target_date: date
    expected_row_version: int = Field(ge=1, strict=True)


class PlanFeedbackRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)


class SwapExerciseRequest(Input):
    replacement_exercise_id: Optional[str] = Field(default=None, min_length=1, max_length=200)
    exclude_exercise_ids: list[str] = Field(default_factory=list, max_length=50)
    expected_row_version: Optional[int] = None


class NutritionChoiceRequest(Input):
    request_id: UUID
    a: int
    b: int
    choice: Literal["A", "B", "TIE", "NEITHER", "SKIP"]
    reason_food_id: StrictInt | None = None
    reason_food_ids: list[StrictInt] | None = Field(default=None, max_length=100)


class NutritionSwapRequest(Input):
    expected_row_version: int
    a: int
    b: int
