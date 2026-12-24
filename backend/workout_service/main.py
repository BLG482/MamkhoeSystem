import csv
import hashlib
import json
import sys
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from threading import Lock
from typing import Literal

from fastapi import FastAPI, Request
from pydantic import Field, StrictBool
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.processors.base import ProcessorOutput
from app.schemas.health import Input, Workout
from workout_service.planner import plan_week


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    workout_ai_root: Path = Path("E:/workout-AI")


class Profile(Workout):
    user_id: str = Field(min_length=1, max_length=128)
    age: int = Field(ge=19, strict=True)
    height_cm: float = Field(gt=0, allow_inf_nan=False, strict=True)
    weight_kg: float = Field(gt=0, allow_inf_nan=False, strict=True)
    gender: Literal["male", "female"]
    goal: Literal["fat_loss", "muscle_gain", "maintenance", "endurance", "flexibility"]
    activity_level: Literal["sedentary", "light", "moderate", "high"]


class Context(Input):
    period_start: date = Field(le=date(9999, 12, 25))
    request_id: str = Field(min_length=1, max_length=100)
    week_index: int = Field(ge=1, le=12, strict=True)
    exclude_exercise_ids: list[str] = Field(default_factory=list, max_length=1000)
    require_description: StrictBool = False


class Week(Input):
    profile: Profile
    context: Context


class Engine:
    def __init__(self, root):
        root = root.resolve(strict=True)
        sys.path.insert(0, str(root))
        try:
            from src.candidate_filter import BODY_GROUPS, ROOT, filter_candidates
            from src.recommend import lgb, recommend
        finally:
            sys.path.pop(0)
        if ROOT.resolve() != root:
            raise RuntimeError("Unexpected Workout AI import path")
        self.lock = Lock()
        self.groups = BODY_GROUPS
        self.filter = filter_candidates
        self.recommend = recommend
        model_dir = root / "models/v1"
        self.meta = json.loads((model_dir / "metadata.json").read_text(encoding="utf-8"))
        templates = root / "config/workout_templates.json"
        if hashlib.sha256(templates.read_bytes()).hexdigest() != self.meta["template_config_sha256"]:
            raise RuntimeError("Workout templates differ from model metadata")
        self.model = lgb.Booster(model_file=str(model_dir / "model.txt"))
        self.version = self.meta["model_version"]
        path = root / "Data/processed/clean_exercises.csv"
        self.data_version = hashlib.sha256(path.read_bytes()).hexdigest()
        with path.open(encoding="utf-8-sig", newline="") as stream:
            self.catalog = list(csv.DictReader(stream))

    def candidates(self, profile, context):
        return self.filter(self.catalog, profile, context)[0]

    def rank(self, profile, context):
        return self.recommend(profile, context, self.catalog, self.model, self.meta)


@asynccontextmanager
async def lifespan(app):
    app.state.engine = Engine(Settings().workout_ai_root)
    yield


app = FastAPI(title="Mầm Khỏe | Workout AI", lifespan=lifespan)


@app.get("/health")
def health(request: Request):
    engine = request.app.state.engine
    return {"model_version": engine.version, "catalog_size": len(engine.catalog)}


@app.post("/recommend", response_model=ProcessorOutput)
def recommend_week(body: Week, request: Request):
    engine = request.app.state.engine
    with engine.lock:
        return plan_week(engine, body)
