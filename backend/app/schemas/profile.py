from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Optional
from pydantic import BaseModel, Field, StrictBool, model_validator


ActivityLevel = Literal["inactive", "low_active", "active", "very_active"]
SexForEquation = Literal["female", "male"]
DomainType = Literal["nutrition", "workout"]
GoalStatus = Literal["active", "completed", "stopped"]


class ProfileUpsertRequest(BaseModel):
    resistance_training: StrictBool | None = None
    date_of_birth: date
    sex_for_equation: SexForEquation
    activity_level: ActivityLevel
    expected_row_version: Optional[int] = None


class MeasurementCreateRequest(BaseModel):
    measurements_confirmed: StrictBool | None = None
    weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    height_cm: Optional[float] = Field(default=None, ge=100, le=230)
    measured_at: Optional[datetime] = None

    @model_validator(mode="after")
    def validate_at_least_one(self):
        if self.weight_kg is None and self.height_cm is None:
            raise ValueError("Mỗi lần đo phải có ít nhất weight_kg hoặc height_cm.")
        return self


class GoalCreateRequest(BaseModel):
    domain: DomainType
    goal_type: str = Field(..., min_length=2, max_length=30)
    starting_weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    target_weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    target_date: Optional[date] = None
    note: Optional[str] = Field(default=None, max_length=500)


class GoalStatusUpdateRequest(BaseModel):
    status: Literal["completed", "stopped"]
    expected_row_version: Optional[int] = None


class TargetWeightUpdateRequest(BaseModel):
    # Null explicitly clears a target. Omitting the field must never clear it.
    target_weight_kg: Decimal | None = Field(..., ge=25, le=300, decimal_places=2)
    expected_row_version: int = Field(..., ge=1)
