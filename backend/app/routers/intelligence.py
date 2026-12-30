from fastapi import APIRouter

from app.core.calendar import local_today, week_logs
from app.intelligence.closed_loop import analyze_closed_loop_context
from app.intelligence.clustering import MODEL_VERSION as CLUSTERING_VERSION, predict_user_persona
from app.intelligence.feedback_nlp import classify_feedback, model_metadata
from app.intelligence.warnings_and_dss import generate_early_warnings, simulate_what_if
from app.processors import NutritionProcessor, WorkoutProcessor
from app.schemas.intelligence import (
    FeedbackClassifyRequest,
    InsightsRequest,
    SmartNutritionRequest,
    SmartWorkoutRequest,
    WhatIfRequest,
)

router = APIRouter(prefix="/api/intelligence", tags=["6. Intelligence Engine (Stateless ML)"])

_nutrition_proc = NutritionProcessor()
_workout_proc = WorkoutProcessor()


@router.get("/status")
def get_intelligence_status():
    return {
        "status": "active",
        "modules": [
            {
                "name": "Closed-Loop Adaptive Calibration",
                "version": _nutrition_proc.model_version,
                "status": "active",
            },
            {
                "name": "K-Means Wellness Persona Clustering",
                "version": CLUSTERING_VERSION,
                "status": "active",
            },
            {
                "name": "TF-IDF + SVM Feedback Classifier",
                **model_metadata(),
                "status": "active",
            },
            {
                "name": "7-Day Early Warnings & Ridge What-If DSS",
                "version": "warnings-ridge-dss-v1.0",
                "status": "active",
            },
        ],
    }


@router.post("/recommend-nutrition")
def recommend_nutrition(req: SmartNutritionRequest):
    out = _nutrition_proc.recommend(req.model_dump())
    return out.model_dump()


@router.post("/recommend-workout")
def recommend_workout(req: SmartWorkoutRequest):
    out = _workout_proc.recommend(req.model_dump())
    return out.model_dump()


@router.post("/insights")
def get_insights(req: InsightsRequest):
    today = local_today()
    food = week_logs(req.food_logs, "eaten_date", today)
    workouts = week_logs(req.workout_logs, "workout_date", today)

    def percent(rate: float | None) -> int | None:
        return round(rate * 100) if rate is not None else None

    closed_loop = analyze_closed_loop_context(
        goal_type=req.goal_type,
        sex_for_equation=req.sex_for_equation,
        measurements=req.measurements,
        food_logs=food,
        workout_logs=workouts,
        feedback_history=req.feedback_history,
    )
    persona = predict_user_persona(
        req.model_dump(),
        goal_type=req.goal_type,
        adherence_rate=closed_loop["overall_adherence"],
    )
    warnings = generate_early_warnings(
        profile=req.model_dump(),
        goal_type=req.goal_type,
        measurements=req.measurements,
        food_logs=food,
        workout_logs=workouts,
        target_protein_min=req.target_protein_min,
        sodium_max_mg=req.sodium_max_mg,
    )
    return {
        "persona": persona,
        "warnings": warnings,
        "adaptive": {
            "adaptive_kcal_delta": closed_loop["adaptive_kcal_delta"],
            "adaptive_reason": closed_loop["adaptive_reason"],
            "weight_trend_kg_per_week": closed_loop["weight_trend_kg_per_week"],
            "nutrition_adherence_pct": percent(closed_loop["nutrition_adherence"]),
            "workout_adherence_pct": percent(closed_loop["workout_adherence"]),
            "adaptation_flags": closed_loop["adaptation_flags"],
        },
    }


@router.post("/what-if")
def run_what_if(req: WhatIfRequest):
    return simulate_what_if(
        current_weight_kg=req.current_weight_kg,
        goal_type=req.goal_type,
        target_weight_kg=req.target_weight_kg,
        calorie_delta_kcal=req.calorie_delta_kcal,
        workouts_per_week=req.workouts_per_week,
        horizon_weeks=req.horizon_weeks,
        measurements=req.measurements,
    )


@router.post("/classify-feedback")
def classify_feedback_endpoint(req: FeedbackClassifyRequest):
    return classify_feedback(req.comment, req.rating)
