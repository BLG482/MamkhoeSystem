from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    MYSQL_HOST: str = "127.0.0.1"
    MYSQL_PORT: int = 3306
    MYSQL_USER: str = "root"
    MYSQL_PASSWORD: str = ""
    MYSQL_DATABASE: str = "mam_khoe"

    CORS_ORIGINS: str = "http://localhost:5173"
    SESSION_TTL_HOURS: int = 168

    # Optional external HTTP endpoints for the 2 teammate AI recommendation services.
    # Missing URLs disable real plan generation.
    AI_TIMEOUT_SECONDS: float = 15.0
    WORKOUT_RETRAIN_TIMEOUT_SECONDS: float = 120.0
    WORKOUT_DECAY_RATE: float = 0.5
    NUTRITION_AI_URL: str = ""
    NUTRITION_AI_TIMEOUT_SECONDS: float = 90.0
    WORKOUT_AI_URL: str = ""
    WORKOUT_USER_SECRET: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def workout_ai_base_url(self) -> str:
        url = self.WORKOUT_AI_URL.rstrip("/")
        if url.endswith("/recommend"):
            return url[: -len("/recommend")]
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()
