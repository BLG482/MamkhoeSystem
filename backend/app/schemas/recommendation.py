from datetime import date
from typing import Literal, Optional
from pydantic import BaseModel, Field


class NutritionRecommendRequest(BaseModel):
    client_request_key: Optional[str] = None
    target_date: date
    goal_type: Literal["maintain", "lose", "gain"] = "maintain"
    snack_count: int = Field(default=0, ge=0, le=2)
    resistance_training: bool = True
    adult_healthy_confirmed: bool = True
    special_condition_excluded: bool = True


class WorkoutRecommendRequest(BaseModel):
    client_request_key: Optional[str] = None
    goal: Literal["hypertrophy", "strength", "fitness"] = "hypertrophy"
    level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    days_per_week: int = Field(..., ge=2, le=5)
    max_minutes: int = Field(..., ge=20, le=120)
    equipment: Literal["Full Gym", "Garage Gym", "At Home", "Dumbbell Only"] = "Full Gym"
    week_index: int = Field(default=1, ge=1, le=12)
    period_start: Optional[date] = None
    period_end: Optional[date] = None


class PlanActionRequest(BaseModel):
    expected_row_version: Optional[int] = None


class PlanFeedbackRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)
