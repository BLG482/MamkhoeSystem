from datetime import date
from typing import Optional, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool

from app.schemas.health import Input, Nutrition


class NutritionRecommendRequest(Nutrition):
    client_request_key: UUID | None = None
    target_date: date
    use_learned: StrictBool = False
    blind_evaluation: StrictBool = False
    preference_shift: StrictBool = False


class WorkoutRecommendRequest(Input):
    client_request_key: UUID | None = None
    period_start: date = Field(le=date(9999, 12, 25))
    week_index: int = Field(default=1, ge=1, le=12, strict=True)


class PlanActionRequest(BaseModel):
    expected_row_version: Optional[int] = None


class PlanFeedbackRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)


class NutritionChoiceRequest(Input):
    request_id: UUID
    a: int
    b: int
    choice: Literal["A", "B", "TIE", "NEITHER", "SKIP"]


class NutritionSwapRequest(Input):
    expected_row_version: int
    a: int
    b: int
