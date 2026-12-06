from typing import Optional
from pydantic import BaseModel, Field


class LockAccountRequest(BaseModel):
    locked: bool
    lock_reason: Optional[str] = Field(default=None, max_length=500)
