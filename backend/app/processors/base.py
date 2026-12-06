from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


ExecutionStatus = Literal[
    "passed",
    "invalid_input",
    "out_of_scope",
    "infeasible",
    "timeout",
    "error",
]


class ProcessorOutput(BaseModel):
    execution_status: ExecutionStatus
    result_code: str
    error_message: Optional[str] = None
    processor_version: str
    model_version: str
    data_version: str
    target_snapshot: dict[str, Any] = Field(default_factory=dict)
    validation_snapshot: dict[str, Any] = Field(default_factory=dict)
    payload: dict[str, Any] = Field(default_factory=dict)
