from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, model_validator


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Consent(Input):
    training_consent: StrictBool


class Nutrition(Input):
    healthy_adult_confirmed: StrictBool
    pregnant_or_breastfeeding: StrictBool
    eating_disorder_or_unexplained_weight_change: StrictBool


Code = Annotated[str, Field(pattern=r"^(food|dish):[^\s:]+$", max_length=100)]


class Preferences(Input):
    liked_items: list[Code] = Field(max_length=500)
    excluded_items: list[Code] = Field(max_length=500)

    @model_validator(mode="after")
    def normalize(self):
        self.liked_items = sorted(set(self.liked_items))
        self.excluded_items = sorted(set(self.excluded_items))
        if set(self.liked_items).intersection(self.excluded_items):
            raise ValueError("Một mã không thể vừa được thích vừa bị loại.")
        return self


Equipment = Literal["Body Only", "Dumbbell", "Barbell", "Cable", "Machine", "Kettlebells",
                    "Bands", "Medicine Ball", "Exercise Ball", "E-Z Curl Bar", "Foam Roll"]
Group = Literal["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Quadriceps",
                "Hamstrings", "Glutes", "Abdominals"]


class Workout(Input):
    experience_level: Literal["Beginner", "Intermediate", "Expert"]
    days_per_week: int = Field(strict=True, ge=2, le=5)
    minutes_per_session: int = Field(strict=True, ge=20, le=120)
    available_equipment: list[Equipment] = Field(max_length=11)
    preferred_equipment: list[Equipment] = Field(max_length=11)
    preferred_body_groups: list[Group] = Field(max_length=9)
    injuries: list[Literal["knee", "lower_back", "shoulder", "elbow_wrist", "ankle"]] = Field(max_length=5)


Score = Annotated[int, Field(strict=True, ge=1, le=5)]
Reason = Annotated[str, Field(min_length=1, max_length=100)]


class Feedback(Input):
    rating: Score | None = None
    would_repeat: StrictBool | None = None
    comment: str | None = Field(None, min_length=1, max_length=1000)

    @model_validator(mode="after")
    def not_empty(self):
        if not self.model_dump(exclude_none=True):
            raise ValueError("Cần ít nhất một nội dung đánh giá.")
        return self


class MealFeedback(Feedback):
    portion_rating: Literal["small", "enough", "large"] | None = None
    reject_reason: Reason | None = None


class ExerciseFeedback(Feedback):
    outcome: Literal["completed", "partial", "skipped"] | None = None
    difficulty: Score | None = None
    fatigue: Score | None = None
    skip_reason: Reason | None = None

    @model_validator(mode="after")
    def check_outcome(self):
        if self.outcome == "skipped" and any(
            x is not None for x in (self.rating, self.difficulty, self.fatigue)
        ):
            raise ValueError("Không chấm điểm bài chưa tập.")
        if self.outcome == "completed" and self.skip_reason:
            raise ValueError("Bài đã hoàn thành không có lý do bỏ qua.")
        return self


class Display(Input):
    position: int = Field(ge=1, le=1000, strict=True)


class Event(Input):
    client_event_key: UUID
    request_id: UUID
    plan_id: int = Field(gt=0)
    event_type: Literal["displayed", "rejected", "regenerated"]
    occurred_at: AwareDatetime
    event_data: Display
