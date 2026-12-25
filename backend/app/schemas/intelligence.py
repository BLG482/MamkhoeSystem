from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class SmartNutritionRequest(BaseModel):
    age: int = Field(..., ge=10, le=100)
    sex_for_equation: Literal["female", "male"] = "female"
    height_cm: float = Field(..., ge=100, le=230)
    weight_kg: float = Field(..., ge=25, le=250)
    activity_level: Literal["inactive", "low_active", "active", "very_active"] = "low_active"
    goal_type: Literal["maintain", "lose", "gain"] = "lose"
    snack_count: int = Field(default=0, ge=0, le=2)
    resistance_training: bool = True
    adult_healthy_confirmed: bool = True
    special_condition_excluded: bool = True
    target_date: Optional[str] = None
    measurements: list[dict[str, Any]] = Field(default_factory=list)
    food_logs: list[dict[str, Any]] = Field(default_factory=list)
    workout_logs: list[dict[str, Any]] = Field(default_factory=list)
    feedback_history: list[dict[str, Any]] = Field(default_factory=list)


class SmartWorkoutRequest(BaseModel):
    goal: Literal["hypertrophy", "strength", "fitness"] = "hypertrophy"
    level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    days_per_week: int = Field(..., ge=2, le=5)
    max_minutes: int = Field(..., ge=20, le=120)
    equipment: Literal["Full Gym", "Garage Gym", "At Home", "Dumbbell Only"] = "Full Gym"
    week_index: int = Field(default=1, ge=1, le=12)
    age: int = Field(default=26, ge=10, le=100)
    height_cm: float = Field(default=165, ge=100, le=230)
    weight_kg: float = Field(default=60, ge=25, le=250)
    sex_for_equation: Literal["female", "male"] = "female"
    activity_level: Literal["inactive", "low_active", "active", "very_active"] = "low_active"
    measurements: list[dict[str, Any]] = Field(default_factory=list)
    food_logs: list[dict[str, Any]] = Field(default_factory=list)
    workout_logs: list[dict[str, Any]] = Field(default_factory=list)
    feedback_history: list[dict[str, Any]] = Field(default_factory=list)


class MealSwapRequest(BaseModel):
    current_meals: list[dict[str, Any]]
    target_meal_key: str
    targets: dict[str, Any] = Field(default_factory=dict)
    food_logs: list[dict[str, Any]] = Field(default_factory=list)
    top_k: int = Field(default=3, ge=1, le=5)


class ExerciseSwapRequest(BaseModel):
    exercise_name: str
    equipment: Literal["Full Gym", "Garage Gym", "At Home", "Dumbbell Only"] = "Full Gym"
    existing_names: list[str] = Field(default_factory=list)
    top_k: int = Field(default=3, ge=1, le=5)


class InsightsRequest(BaseModel):
    age: int = Field(default=26, ge=10, le=100)
    sex_for_equation: Literal["female", "male"] = "female"
    height_cm: float = Field(default=162, ge=100, le=230)
    weight_kg: float = Field(default=58, ge=25, le=250)
    activity_level: Literal["inactive", "low_active", "active", "very_active"] = "low_active"
    goal_type: Literal["maintain", "lose", "gain"] = "lose"
    target_protein_min: Optional[float] = None
    sodium_max_mg: float = 2000.0
    measurements: list[dict[str, Any]] = Field(default_factory=list)
    food_logs: list[dict[str, Any]] = Field(default_factory=list)
    workout_logs: list[dict[str, Any]] = Field(default_factory=list)
    feedback_history: list[dict[str, Any]] = Field(default_factory=list)


class WhatIfRequest(BaseModel):
    current_weight_kg: float = Field(..., ge=30, le=250)
    goal_type: Literal["maintain", "lose", "gain"] = "lose"
    target_weight_kg: Optional[float] = Field(default=None, ge=30, le=250)
    calorie_delta_kcal: int = Field(default=0, ge=-400, le=400)
    workouts_per_week: int = Field(default=3, ge=2, le=5)
    horizon_weeks: int = Field(default=8, ge=4, le=12)
    measurements: list[dict[str, Any]] = Field(default_factory=list)


class FeedbackClassifyRequest(BaseModel):
    comment: Optional[str] = Field(default="", max_length=1000)
    rating: Optional[int] = Field(default=None, ge=1, le=5)
