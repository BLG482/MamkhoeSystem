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


class PlanActionRequest(BaseModel):
    expected_row_version: Optional[int] = None


class PlanFeedbackRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)
