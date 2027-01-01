from datetime import date, datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field, StrictBool, field_validator, model_validator


class LockAccountRequest(BaseModel):
    locked: bool
    lock_reason: Optional[str] = Field(default=None, max_length=500)


class UpdateAccountRoleRequest(BaseModel):
    role: Literal["user", "admin"]


class AdminAccountCreateRequest(BaseModel):
    display_name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    role: Literal["user", "admin"] = "user"
    email_verified: bool = True

    @field_validator("email")
    @classmethod
    def validate_email_shape(cls, v: str) -> str:
        s = v.strip()
        if "@" not in s or "." not in s.split("@")[-1]:
            raise ValueError("Email không hợp lệ.")
        return s


class AdminAccountUpdateRequest(BaseModel):
    display_name: str = Field(..., min_length=2, max_length=100)
    email: Optional[str] = Field(default=None, min_length=5, max_length=254)
    role: Literal["user", "admin"]
    email_verified: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_optional_email_shape(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip()
        if "@" not in s or "." not in s.split("@")[-1]:
            raise ValueError("Email không hợp lệ.")
        return s


class AdminGoalCreateRequest(BaseModel):
    account_id: int
    domain: Literal["nutrition", "workout"]
    goal_type: str = Field(..., min_length=2, max_length=30)
    status: Literal["active", "completed", "stopped"] = "active"
    starting_weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    target_weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    target_date: Optional[date] = None
    note: Optional[str] = Field(default=None, max_length=500)


class AdminGoalUpdateRequest(BaseModel):
    domain: Literal["nutrition", "workout"]
    goal_type: str = Field(..., min_length=2, max_length=30)
    status: Literal["active", "completed", "stopped"]
    starting_weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    target_weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    target_date: Optional[date] = None
    note: Optional[str] = Field(default=None, max_length=500)


class AdminMeasurementCreateRequest(BaseModel):
    account_id: int
    weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    height_cm: Optional[float] = Field(default=None, ge=100, le=230)
    measured_at: Optional[datetime] = None
    measurements_confirmed: bool = True

    @model_validator(mode="after")
    def validate_at_least_one(self):
        if self.weight_kg is None and self.height_cm is None:
            raise ValueError("Mỗi bản đo phải có ít nhất cân nặng hoặc chiều cao.")
        return self


class AdminMeasurementUpdateRequest(BaseModel):
    weight_kg: Optional[float] = Field(default=None, ge=25, le=300)
    height_cm: Optional[float] = Field(default=None, ge=100, le=230)
    measured_at: Optional[datetime] = None
    measurements_confirmed: Optional[bool] = None

    @model_validator(mode="after")
    def validate_at_least_one(self):
        if self.weight_kg is None and self.height_cm is None:
            raise ValueError("Mỗi bản đo phải có ít nhất cân nặng hoặc chiều cao.")
        return self


class AdminPlanUpdateRequest(BaseModel):
    status: Literal["preview", "applied", "stopped", "replaced"]
    period_start: Optional[date] = None
    period_end: Optional[date] = None


class AdminFeedbackCreateRequest(BaseModel):
    account_id: int
    plan_id: int
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)


class AdminMealFeedbackModerationRequest(BaseModel):
    flag: Literal["comment_hidden", "excluded_from_learning"]
    value: StrictBool


class AdminFeedbackUpdateRequest(BaseModel):
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)
    outcome: Optional[str] = Field(default=None, max_length=40)


class WorkoutRetrainRequest(BaseModel):
    decay_rate: float = Field(default=0.5, ge=0.0, le=5.0)
    sample_decay: float = Field(default=0.35, ge=0.0, le=5.0)
    activate: bool = True


class WorkoutRollbackRequest(BaseModel):
    model_dir: str = Field(default="models/v3_feedback", min_length=1, max_length=200)
