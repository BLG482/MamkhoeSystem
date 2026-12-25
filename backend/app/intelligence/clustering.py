"""K-Means wellness persona clustering for preference-aware recommendations."""

from __future__ import annotations

from functools import lru_cache
import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler

MODEL_VERSION = "kmeans-persona-v1.0"

ACTIVITY_INDEX = {
    "inactive": 0.0,
    "low_active": 1.0,
    "active": 2.0,
    "very_active": 3.0,
}

GOAL_INDEX = {
    "lose": 0.0,
    "maintain": 1.0,
    "gain": 2.0,
}

PERSONA_PROFILES = [
    {
        "key": "steady_fat_loss",
        "label": "Giảm mỡ bền vững",
        "summary": "Ưu tiên bữa ăn no lâu, giàu đạm, ít dầu mỡ và lịch tập đều sức mỗi tuần.",
        "strategy": "Duy trì mức thâm hụt năng lượng vừa phải, kết hợp 3 buổi tập kháng lực để giữ cơ.",
        "peer_adherence_pct": 81,
        "center": [26.0, 24.5, 1.0, 0.0, 0.78],
    },
    {
        "key": "muscle_builder",
        "label": "Tăng cơ kỷ luật",
        "summary": "Chú trọng lượng đạm đủ cao mỗi ngày và tăng dần mức tạ theo từng tuần.",
        "strategy": "Phân bổ đạm đều 3–4 bữa và giữ lịch tập 3–5 buổi kèm ngày nghỉ hồi phục.",
        "peer_adherence_pct": 86,
        "center": [24.0, 21.8, 2.4, 2.0, 0.85],
    },
    {
        "key": "busy_minimalist",
        "label": "Nhịp sống bận rộn",
        "summary": "Cần món dễ chuẩn bị dưới 15 phút và buổi tập gọn 30–45 phút dễ duy trì.",
        "strategy": "Chọn thực đơn ít bước chế biến và chương trình toàn thân 2–3 buổi gọn nhẹ.",
        "peer_adherence_pct": 74,
        "center": [33.0, 23.0, 0.3, 0.5, 0.56],
    },
    {
        "key": "balanced_health",
        "label": "Cân bằng sức khỏe",
        "summary": "Tập trung ăn uống điều độ, đủ rau xanh chất xơ và vận động nhẹ nhàng bền bỉ.",
        "strategy": "Giữ năng lượng ổn định quanh mức duy trì, ưu tiên đa dạng thực phẩm tươi.",
        "peer_adherence_pct": 84,
        "center": [29.0, 21.2, 1.3, 1.0, 0.76],
    },
]


@lru_cache(maxsize=1)
def _fit_cluster_model() -> tuple[StandardScaler, KMeans, dict[int, dict]]:
    rng = np.random.default_rng(42)
    rows: list[list[float]] = []
    # 20 synthetic cohort members per persona (80 total)
    spread = np.array([4.5, 2.0, 0.45, 0.35, 0.08])
    for persona in PERSONA_PROFILES:
        center = np.array(persona["center"], dtype=float)
        samples = rng.normal(loc=center, scale=spread, size=(20, 5))
        rows.extend(samples.tolist())

    matrix = np.array(rows, dtype=float)
    scaler = StandardScaler()
    scaled = scaler.fit_transform(matrix)

    model = KMeans(n_clusters=4, random_state=42, n_init=10)
    model.fit(scaled)

    # Map each learned cluster centroid to its closest canonical persona definition
    centers_orig = scaler.inverse_transform(model.cluster_centers_)
    cluster_map: dict[int, dict] = {}
    used_keys: set[str] = set()
    for cluster_id, centroid in enumerate(centers_orig):
        best = min(
            (p for p in PERSONA_PROFILES if p["key"] not in used_keys),
            key=lambda p: float(np.linalg.norm(scaler.transform([centroid])[0] - scaler.transform([p["center"]])[0])),
        )
        used_keys.add(best["key"])
        cluster_map[cluster_id] = best

    return scaler, model, cluster_map


def predict_user_persona(profile: dict, goal_type: str = "maintain", adherence_rate: float = 0.75) -> dict:
    scaler, model, cluster_map = _fit_cluster_model()
    age = float(profile.get("age", 26))
    height_m = max(1.2, float(profile.get("height_cm", 165)) / 100.0)
    weight_kg = float(profile.get("weight_kg", 60))
    bmi = weight_kg / (height_m * height_m)
    act = ACTIVITY_INDEX.get(str(profile.get("activity_level", "low_active")), 1.0)
    goal_val = GOAL_INDEX.get(goal_type, 1.0)
    adh = float(np.clip(adherence_rate, 0.2, 1.0))

    vec = scaler.transform([[age, bmi, act, goal_val, adh]])
    cluster_id = int(model.predict(vec)[0])
    persona = cluster_map[cluster_id]

    return {
        "cluster_id": cluster_id,
        "persona_key": persona["key"],
        "persona_label": persona["label"],
        "persona_summary": persona["summary"],
        "recommended_strategy": persona["strategy"],
        "peer_adherence_pct": persona["peer_adherence_pct"],
        "bmi": round(bmi, 1),
        "model_version": MODEL_VERSION,
    }
