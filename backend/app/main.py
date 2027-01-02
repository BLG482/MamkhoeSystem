from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import admin, auth, exercise_media, health, intelligence, logs, nutrition_media, plans, profile

from app.core.database import db_connection
from app.repositories.otp_repo import ensure_otp_limits
from app.repositories.plan_repo import ensure_meal_feedback_moderation

settings = get_settings()


@asynccontextmanager
async def lifespan(_app):
    with db_connection() as cur:
        ensure_meal_feedback_moderation(cur)
        ensure_otp_limits(cur)
    yield


app = FastAPI(
    lifespan=lifespan,
    title="Mầm Khỏe API — Hệ thống đề xuất bài tập & dinh dưỡng",
    version="1.1.0",
    description=(
        "Backend RESTful API theo kiến trúc 3 tầng (Routers -> Services -> Repositories) "
        "kết nối MySQL, 2 bộ xử lý đề xuất thông minh và các mô-đun học máy không trạng thái."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(health.router)
app.include_router(plans.router)
app.include_router(logs.router)
app.include_router(admin.router)
app.include_router(exercise_media.router)
app.include_router(nutrition_media.router)
app.include_router(intelligence.router)


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "ok",
        "service": "mam-khoe-backend",
        "database": settings.MYSQL_DATABASE,
        "intelligence_engine": "active",
        "nutrition_ai_mode": "external_http" if settings.NUTRITION_AI_URL else "not_configured",
        "workout_ai_mode": (
            "external_http"
            if settings.WORKOUT_AI_URL and settings.WORKOUT_USER_SECRET
            else "not_configured"
        ),
    }
