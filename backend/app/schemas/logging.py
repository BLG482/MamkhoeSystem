from datetime import date, datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field


class FoodLogItemInput(BaseModel):
    planned_meal_item_id: Optional[int] = None
    source_food_ref: Optional[str] = Field(default=None, max_length=200)
    food_name: str = Field(..., min_length=1, max_length=200)
    quantity: float = Field(default=1, gt=0)
    unit_label: str = Field(default="g", max_length=30)
    grams_per_unit: Optional[float] = Field(default=None, gt=0)
    quantity_g: float = Field(..., gt=0, le=5000)
    # Nullable nutrition fields: None means unknown (NULL in MySQL), never coerce to 0
    energy_kcal: Optional[float] = Field(default=None, ge=0)
    protein_g: Optional[float] = Field(default=None, ge=0)
    carbohydrate_g: Optional[float] = Field(default=None, ge=0)
    fat_g: Optional[float] = Field(default=None, ge=0)
    sodium_mg: Optional[float] = Field(default=None, ge=0)
    fiber_total_g: Optional[float] = Field(default=None, ge=0)
    fiber_verified_min_g: Optional[float] = Field(default=None, ge=0)
    fruit_veg_verified_min_g: Optional[float] = Field(default=None, ge=0)
    nutrition_source: Literal["plan_snapshot", "catalog", "user_custom"] = "user_custom"


class FoodLogCreateRequest(BaseModel):
    planned_meal_id: Optional[int] = None
    planned_meal_key: Optional[str] = Field(default=None, max_length=36)
    eaten_date: date
    eaten_at: Optional[datetime] = None
    result: Literal["logged", "skipped"] = "logged"
    note: Optional[str] = Field(default=None, max_length=500)
    items: list[FoodLogItemInput] = Field(default_factory=list)
    replace_food_log_ids: list[int] = Field(default_factory=list, max_length=5000)
    # IDs shown when explicitly confirming an extra portion.
    extra_for_log_ids: list[int] = Field(default_factory=list, max_length=5000)


class FoodLogBatchDeleteRequest(BaseModel):
    eaten_date: date
    food_log_ids: list[int] = Field(min_length=1, max_length=5000)
    clear_day: bool = False


class WorkoutSetInput(BaseModel):
    set_order: int = Field(..., ge=1)
    set_type: str = Field(default="working", max_length=20)
    outcome: Literal["completed", "failed", "skipped"] = "completed"
    reps: Optional[int] = Field(default=None, ge=0)
    duration_seconds: Optional[int] = Field(default=None, ge=0)
    weight_kg: Optional[float] = Field(default=None, ge=0)


class WorkoutExerciseLogInput(BaseModel):
    planned_exercise_id: Optional[int] = None
    source_exercise_ref: Optional[str] = Field(default=None, max_length=200)
    exercise_name: str = Field(..., min_length=1, max_length=200)
    prescription_type: Literal["reps", "duration"] = "reps"
    result: Literal["completed", "partial", "skipped"] = "completed"
    note: Optional[str] = Field(default=None, max_length=500)
    sets: list[WorkoutSetInput] = Field(default_factory=list)


class WorkoutDurationRequest(BaseModel):
    minutes: Optional[int] = Field(..., ge=1, le=1440, strict=True)
    expected_row_version: int = Field(..., ge=1, strict=True)


class WorkoutLogCreateRequest(BaseModel):
    planned_session_id: Optional[int] = None
    planned_session_key: Optional[str] = Field(default=None, max_length=36)
    workout_date: date
    result: Literal["in_progress", "completed", "partial", "skipped"] = "completed"
    recording_mode: Literal["detailed", "quick"] = "detailed"
    actual_duration_seconds: Optional[int] = Field(default=None, ge=0)
    note: Optional[str] = Field(default=None, max_length=500)
    exercises: list[WorkoutExerciseLogInput] = Field(default_factory=list)
    on_existing_detailed: Literal["reject", "update_status"] = "reject"
    write_mode: Literal["upsert", "create_only", "update_existing"] = "upsert"
    expected_workout_log_id: Optional[int] = Field(default=None, gt=0)
    expected_row_version: Optional[int] = Field(default=None, ge=1)
