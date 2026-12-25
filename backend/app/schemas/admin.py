from typing import Optional
from pydantic import BaseModel, Field


class LockAccountRequest(BaseModel):
    locked: bool
    lock_reason: Optional[str] = Field(default=None, max_length=500)


class WorkoutRetrainRequest(BaseModel):
    decay_rate: float = Field(default=0.5, ge=0.0, le=5.0)
    sample_decay: float = Field(default=0.35, ge=0.0, le=5.0)
    activate: bool = True


class WorkoutRollbackRequest(BaseModel):
    model_dir: str = Field(default="models/v3_feedback", min_length=1, max_length=200)
