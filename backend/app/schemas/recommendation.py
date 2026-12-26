from datetime import date
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.health import Input, Nutrition


class NutritionRecommendRequest(Nutrition):
    client_request_key: UUID | None = None
    target_date: date


class WorkoutRecommendRequest(Input):
    client_request_key: UUID | None = None
    period_start: date = Field(le=date(9999, 12, 25))
    week_index: int = Field(default=1, ge=1, le=12, strict=True)
    fatigue: int = Field(default=3, ge=1, le=5, strict=True)


class PlanActionRequest(BaseModel):
    expected_row_version: Optional[int] = None


class PlanFeedbackRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)


class SwapExerciseRequest(Input):
    replacement_exercise_id: Optional[str] = Field(default=None, min_length=1, max_length=200)
    exclude_exercise_ids: list[str] = Field(default_factory=list, max_length=50)
    expected_row_version: Optional[int] = None
