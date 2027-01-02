import csv
import hashlib
import hmac
import json
import sys
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from threading import Lock
from typing import Any, Literal
from zipfile import ZipFile

from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import Field, StrictBool
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.intelligence.workout_feedback import disliked_exercises
from app.processors.base import ProcessorOutput
from app.schemas.health import Input, Workout
from app.schemas.exercises import CatalogRow, catalog_bytes
from workout_service.planner import plan_week, replaceable_dislikes, swap_exercise
from workout_service.retrain import retrain_from_feedback

BUNDLE = Path(__file__).with_name("model_bundle.zip")
BUNDLE_HASH = "722f743e1d475573617f7226ba83ec35f21860ab47117c013efb59543d251778"


def ensure_workout_root(root: Path, model_dir: Path = Path("models/v3_feedback")) -> Path:
    """Ensure Workout AI V3 runtime files exist in `root`, unpacking bundled artifacts when needed.

    Never overwrites existing files (preserving live retrained models, active_model.json,
    live_retrain_history.json, or edited catalog CSVs).
    """
    target_root = root.resolve()
    model_path = model_dir if model_dir.is_absolute() else target_root / model_dir
    required = (
        model_path / "model.txt",
        model_path / "metadata.json",
        target_root / "config/workout_templates.json",
        target_root / "Data/processed/clean_exercises.csv",
        target_root / "src/candidate_filter.py",
    )
    if all(p.is_file() for p in required):
        return target_root

    if not BUNDLE.is_file():
        return target_root.resolve(strict=True)

    actual_hash = hashlib.sha256(BUNDLE.read_bytes()).hexdigest()
    if actual_hash != BUNDLE_HASH:
        raise RuntimeError(f"Workout AI bundle hash mismatch: {actual_hash}")

    target_root.mkdir(parents=True, exist_ok=True)
    with ZipFile(BUNDLE, "r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            dest = (target_root / info.filename).resolve()
            if not dest.is_relative_to(target_root):
                raise RuntimeError(f"Unsafe path in workout model bundle: {info.filename}")
            if dest.exists():
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(zf.read(info))
    return target_root.resolve(strict=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    workout_ai_root: Path = Path(".local/workout-ai")
    workout_user_secret: str = ""
    workout_model_dir: Path = Path("models/v3_feedback")
    workout_decay_rate: float = 0.5


class Profile(Workout):
    user_id: str = Field(min_length=1, max_length=128)
    age: int = Field(ge=19, strict=True)
    height_cm: float = Field(gt=0, allow_inf_nan=False, strict=True)
    weight_kg: float = Field(gt=0, allow_inf_nan=False, strict=True)
    gender: Literal["male", "female"]
    goal: Literal["fat_loss", "muscle_gain", "maintenance", "endurance", "flexibility"]
    activity_level: Literal["sedentary", "light", "moderate", "high"]


class FeedbackLogItem(Input):
    user_id: str = Field(min_length=1, max_length=128)
    session_idx: int = Field(ge=0, strict=True)
    exercise_id: str = Field(min_length=1, max_length=200)
    body_group: str = Field(min_length=1, max_length=100)
    body_part: str = Field(min_length=1, max_length=100)
    equipment: str = Field(min_length=1, max_length=100)
    exercise_type: str = Field(min_length=1, max_length=100)
    completed: int = Field(ge=0, le=1, strict=True)
    skipped: int = Field(ge=0, le=1, strict=True)
    post_fatigue: float = Field(ge=1.0, le=5.0)
    satisfaction: float = Field(ge=1.0, le=5.0)


class OperationalFeedbackItem(FeedbackLogItem):
    plan_id: int | None = None
    context_fatigue: int = Field(default=3, ge=1, le=5, strict=True)
    profile: Profile


class Context(Input):
    period_start: date = Field(le=date(9999, 12, 25))
    request_id: str = Field(min_length=1, max_length=100)
    week_index: int = Field(ge=1, le=12, strict=True)
    exclude_exercise_ids: list[str] = Field(default_factory=list, max_length=1000)
    require_description: StrictBool = False
    fatigue: int = Field(default=3, ge=1, le=5, strict=True)
    decay_rate: float | None = Field(default=None, ge=0.0, le=5.0)
    current_session_idx: int = Field(default=0, ge=0, strict=True)
    user_logs: list[FeedbackLogItem] = Field(default_factory=list, max_length=2000)


class Week(Input):
    profile: Profile
    context: Context


class SwapContext(Input):
    request_id: str = Field(min_length=1, max_length=100)
    target_body_group: str = Field(min_length=1, max_length=100)
    target_body_part: str | None = Field(default=None, max_length=100)
    replace_exercise_id: str = Field(min_length=1, max_length=200)
    exercise_order: int = Field(default=1, ge=1, le=50, strict=True)
    session_exercise_ids: list[str] = Field(default_factory=list, max_length=50)
    week_exercise_ids: list[str] = Field(default_factory=list, max_length=200)
    exclude_exercise_ids: list[str] = Field(default_factory=list, max_length=200)
    session_movement_patterns: list[str] = Field(default_factory=list, max_length=50)
    preferred_exercise_id: str | None = Field(default=None, max_length=200)
    fatigue: int = Field(default=3, ge=1, le=5, strict=True)
    decay_rate: float | None = Field(default=None, ge=0.0, le=5.0)
    current_session_idx: int = Field(default=0, ge=0, strict=True)
    user_logs: list[FeedbackLogItem] = Field(default_factory=list, max_length=2000)
    require_description: StrictBool = False
    max_alternatives: int = Field(default=5, ge=1, le=10, strict=True)


class SwapRequest(Input):
    profile: Profile
    context: SwapContext


class RetrainRequest(Input):
    operational_logs: list[OperationalFeedbackItem] = Field(default_factory=list, max_length=50000)
    decay_rate: float = Field(default=0.5, ge=0.0, le=5.0)
    sample_decay: float = Field(default=0.35, ge=0.0, le=5.0)
    activate: StrictBool = True


class RollbackRequest(Input):
    model_dir: str = Field(default="models/v3_feedback", min_length=1, max_length=200)


class Engine:
    def __init__(self, root: Path, model_dir: Path | None = None, default_decay_rate: float = 0.5):
        default_rel = model_dir or Path("models/v3_feedback")
        root = ensure_workout_root(root, default_rel)
        sys.path.insert(0, str(root))
        try:
            from src.candidate_filter import BODY_GROUPS, GOAL_TYPES, ROOT, display_description, filter_candidates
            from src.ranking_features import (
                FEATURES,
                FEATURES_WITH_HISTORY,
                HISTORY_FEATURES,
                build_user_history_index,
                empty_history_features,
                features_for,
                features_with_history,
                personalized_rule,
            )
            from src.recommend import catalog_drift_status, encode_model_features, lgb, recommend
            from src.workout_builder import load_templates, movement_pattern_of, prescription_for
            from src.workout_display_vi_v3 import EQUIPMENT_VI, GROUP_VI, PART_VI, PATTERN_VI, TYPE_VI
        finally:
            if sys.path and sys.path[0] == str(root):
                sys.path.pop(0)
        if ROOT.resolve() != root:
            raise RuntimeError("Unexpected Workout AI import path")

        self.lock = Lock()
        self.root = root
        self.default_model_rel = model_dir or Path("models/v3_feedback")
        self.default_decay_rate = float(default_decay_rate)
        self.lgb = lgb
        self.groups = BODY_GROUPS
        self.goal_types = GOAL_TYPES
        self.display_description = display_description
        self.filter = filter_candidates
        self.recommend = recommend
        self.encode_model_features = encode_model_features
        self.catalog_drift_status = catalog_drift_status
        self.load_templates = load_templates
        self.prescription_for = prescription_for
        self.movement_pattern_of = movement_pattern_of
        self.build_user_history_index = build_user_history_index
        self.features_for = features_for
        self.features_with_history = features_with_history
        self.empty_history_features = empty_history_features
        self.personalized_rule = personalized_rule
        self.base_features = list(FEATURES)
        self.history_features = list(HISTORY_FEATURES)
        self.features_with_history_names = list(FEATURES_WITH_HISTORY)
        self.vi = {
            "group": GROUP_VI,
            "part": PART_VI,
            "equipment": EQUIPMENT_VI,
            "type": TYPE_VI,
            "pattern": PATTERN_VI,
        }
        self.previous_version: str | None = None
        self.active_model_dir: Path = self._resolve_startup_model_dir()
        self.load_catalog()
        self.activate_model(self.active_model_dir, persist=False)

    def _resolve_startup_model_dir(self) -> Path:
        pointer = self.root / "models/active_model.json"
        if pointer.exists():
            try:
                data = json.loads(pointer.read_text(encoding="utf-8"))
                candidate = (self.root / data["model_dir"]).resolve()
                if candidate.is_relative_to(self.root / "models") and (candidate / "model.txt").exists():
                    return candidate
            except (ValueError, KeyError, OSError):
                pass
        return (
            self.default_model_rel
            if self.default_model_rel.is_absolute()
            else self.root / self.default_model_rel
        ).resolve(strict=True)

    def load_catalog(self):
        path = self.root / "Data/processed/clean_exercises.csv"
        self.catalog_path = path
        self.data_version = hashlib.sha256(path.read_bytes()).hexdigest()
        with path.open(encoding="utf-8-sig", newline="") as stream:
            self.catalog = list(csv.DictReader(stream))
        self.display_names = {r["exercise_id"]: r["name_vi"] for r in self.catalog if r.get("name_vi")}

    def activate_model(self, model_dir: Path, *, persist: bool = False):
        resolved = model_dir.resolve(strict=True)
        meta = json.loads((resolved / "metadata.json").read_text(encoding="utf-8"))
        templates = self.root / "config/workout_templates.json"
        if hashlib.sha256(templates.read_bytes()).hexdigest() != meta["template_config_sha256"]:
            raise RuntimeError("Workout templates differ from model metadata")
        booster = self.lgb.Booster(model_file=str(resolved / "model.txt"))
        self.previous_version = getattr(self, "version", None)
        self.active_model_dir = resolved
        self.meta = meta
        self.model = booster
        self.version = meta["model_version"]
        self.uses_history = any(f in self.history_features for f in meta["features"])
        if persist:
            rel = resolved.relative_to(self.root).as_posix()
            pointer = self.root / "models/active_model.json"
            pointer.write_text(
                json.dumps({"model_dir": rel, "model_version": self.version}, indent=2) + "\n",
                encoding="utf-8",
            )

    def read_reports(self) -> dict[str, Any]:
        reports = {}
        for key, filename in (
            ("offline_metrics", "offline_metrics.json"),
            ("scenario_summary", "scenario_summary.json"),
            ("feedback_loop", "feedback_loop_report.json"),
            ("drift", "drift_report.json"),
            ("live_retrain_history", "live_retrain_history.json"),
        ):
            path = self.root / "reports" / filename
            if path.exists():
                try:
                    reports[key] = json.loads(path.read_text(encoding="utf-8"))
                except ValueError:
                    reports[key] = None
            else:
                reports[key] = [] if key == "live_retrain_history" else None
        return reports

    def candidates(self, profile, context):
        return self.filter(self.catalog, profile, context)[0]

    def rank(self, profile, context, *, user_logs=None, current_session_idx=0, decay_rate=0.0):
        def assemble(ctx):
            return self.recommend(
                profile, ctx, self.catalog, self.model, self.meta, user_logs=user_logs,
                current_session_idx=current_session_idx, decay_rate=decay_rate,
            )

        disliked = disliked_exercises(user_logs, profile["user_id"], current_session_idx)
        avoid = replaceable_dislikes(self, profile, context, disliked)
        if avoid:
            excluded = set(context.get("exclude_exercise_ids", [])) | avoid
            result = assemble(dict(context, exclude_exercise_ids=sorted(excluded)))
            if result["status"] == "assembled":
                return result
        # A substitute can push a session over budget. Retain all original hard filters.
        return assemble(context)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = Settings()
    app.state.catalog_secret = settings.workout_user_secret.encode()
    app.state.engine = Engine(
        settings.workout_ai_root,
        settings.workout_model_dir,
        settings.workout_decay_rate,
    )
    yield


app = FastAPI(title="Mầm Khỏe | Workout AI V3 Feedback", lifespan=lifespan)


@app.get("/health")
def health(request: Request):
    engine = request.app.state.engine
    with engine.lock:
        drift = engine.catalog_drift_status(engine.catalog_path, engine.meta)
        return {
            "model_version": engine.version,
            "model_dir": engine.active_model_dir.relative_to(engine.root).as_posix(),
            "feature_count": len(engine.meta["features"]),
            "uses_feedback_history": engine.uses_history,
            "default_decay_rate": engine.default_decay_rate,
            "catalog_size": len(engine.catalog),
            "catalog_version": engine.data_version,
            "catalog_drift": drift,
        }


@app.get("/catalog")
def read_catalog(request: Request):
    engine = request.app.state.engine
    with engine.lock:
        return [{k: row.get(k, "") for k in CatalogRow.model_fields if k != "is_active"}
                for row in engine.catalog]


@app.put("/catalog")
def replace_catalog(rows: list[CatalogRow], request: Request, x_catalog_signature: str = Header("")):
    engine = request.app.state.engine
    key = request.app.state.catalog_secret
    data = catalog_bytes(rows)
    if not key or not hmac.compare_digest(hmac.new(key, data, "sha256").hexdigest(), x_catalog_signature):
        raise HTTPException(403, "Chữ ký đồng bộ không hợp lệ.")
    if not rows or any(not row.is_active for row in rows) or len({r.exercise_id for r in rows}) != len(rows):
        raise HTTPException(422, "Danh mục trống, có bài ẩn hoặc trùng mã.")
    with engine.lock:
        path = engine.catalog_path
        pending = path.with_suffix(".csv.tmp")
        try:
            pending.write_bytes(data)
            pending.replace(path)
        finally:
            pending.unlink(missing_ok=True)
        engine.load_catalog()
        return {"catalog_version": engine.data_version, "catalog_size": len(engine.catalog)}


@app.get("/metrics")
def metrics(request: Request):
    engine = request.app.state.engine
    with engine.lock:
        reports = engine.read_reports()
        drift = engine.catalog_drift_status(engine.catalog_path, engine.meta)
        return {
            "active_model": {
                "model_version": engine.version,
                "model_dir": engine.active_model_dir.relative_to(engine.root).as_posix(),
                "feature_count": len(engine.meta["features"]),
                "uses_feedback_history": engine.uses_history,
                "default_decay_rate": engine.default_decay_rate,
                "catalog_size": len(engine.catalog),
                "catalog_drift": drift,
                "data_source": engine.meta.get("data_source"),
            },
            "reports": reports,
        }


@app.post("/recommend", response_model=ProcessorOutput)
def recommend_week(body: Week, request: Request):
    engine = request.app.state.engine
    with engine.lock:
        return plan_week(engine, body)


@app.post("/swap")
def swap_workout_exercise(body: SwapRequest, request: Request):
    engine = request.app.state.engine
    with engine.lock:
        return swap_exercise(engine, body)


@app.post("/retrain")
def retrain(body: RetrainRequest, request: Request):
    engine = request.app.state.engine
    with engine.lock:
        logs = [item.model_dump() for item in body.operational_logs]
        return retrain_from_feedback(
            engine,
            logs,
            decay_rate=body.decay_rate,
            sample_decay=body.sample_decay,
            activate=body.activate,
        )


@app.post("/reload")
def reload_catalog(request: Request):
    engine = request.app.state.engine
    with engine.lock:
        engine.load_catalog()
        drift = engine.catalog_drift_status(engine.catalog_path, engine.meta)
        return {
            "status": "reloaded",
            "model_version": engine.version,
            "catalog_size": len(engine.catalog),
            "catalog_drift": drift,
        }


@app.post("/rollback")
def rollback(body: RollbackRequest, request: Request):
    engine = request.app.state.engine
    with engine.lock:
        target = (engine.root / body.model_dir).resolve()
        if not target.is_relative_to(engine.root / "models") or not (target / "model.txt").exists():
            raise HTTPException(400, "Không tìm thấy thư mục model hợp lệ để khôi phục.")
        engine.activate_model(target, persist=True)
        return {
            "status": "rolled_back",
            "model_version": engine.version,
            "model_dir": engine.active_model_dir.relative_to(engine.root).as_posix(),
        }
