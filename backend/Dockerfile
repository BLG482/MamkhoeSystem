FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY requirements-media.txt ./
RUN pip install --no-cache-dir -r requirements-media.txt

COPY app ./app
COPY sql/05_exercises.sql ./sql/05_exercises.sql
COPY sql/06_exercise_media.sql ./sql/06_exercise_media.sql
COPY sql/07_exercise_media_sources.sql ./sql/07_exercise_media_sources.sql
COPY sql/08_nutrition_meal_media.sql ./sql/08_nutrition_meal_media.sql

# Rebuild sklearn artifact inside the Linux container to match installed library versions
RUN python -c "from app.intelligence.feedback_nlp import _train_and_persist; _train_and_persist()"

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
