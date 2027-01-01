"""Vietnamese feedback sentiment & topic classification using TF-IDF + SVM."""

from __future__ import annotations

import hashlib
from pathlib import Path
from functools import lru_cache
import joblib
from sklearn.feature_extraction.text import CountVectorizer, TfidfTransformer
from sklearn.pipeline import Pipeline
from sklearn.svm import SVC

MODEL_VERSION = "tfidf-svm-feedback-v1.0"
ARTIFACT_PATH = Path(__file__).resolve().parent / "artifacts" / "feedback_svm.joblib"

TOPIC_LABELS = {
    "general_praise": "Hài lòng chung",
    "taste_variety": "Khẩu vị & đa dạng món",
    "portion_calorie": "Khẩu phần & năng lượng",
    "prep_convenience": "Độ tiện khi chế biến",
    "workout_intensity": "Mức độ nặng khi tập",
    "schedule_time": "Thời lượng & lịch tập",
}

SENTIMENT_LABELS = {
    "positive": "Tích cực",
    "neutral": "Trung lập",
    "negative": "Cần cải thiện",
}

# Curated Vietnamese training corpus for fitness & nutrition plan feedback
_SENTIMENT_SAMPLES: list[tuple[str, str]] = [
    # Positive
    ("Thực đơn ngon dễ ăn rất hợp khẩu vị", "positive"),
    ("Lịch tập vừa sức tập xong thấy khỏe", "positive"),
    ("Món ăn đa dạng dễ nấu không tốn thời gian", "positive"),
    ("Rất hài lòng với thực đơn tuần này", "positive"),
    ("Ăn đủ no mà cân nặng vẫn giảm đều", "positive"),
    ("Các bài tập rất rõ ràng dễ theo dõi", "positive"),
    ("Thực đơn thanh đạm ít dầu mỡ rất thích", "positive"),
    ("Lịch tập 3 buổi rất vừa với lịch làm việc", "positive"),
    ("Đủ đạm năng lượng ổn định cả ngày", "positive"),
    ("Chuẩn bị món sáng nhanh gọn rất tiện", "positive"),
    ("Bữa trưa ngon miệng nguyên liệu dễ mua", "positive"),
    ("Tuyệt vời rất phù hợp với mục tiêu tăng cơ", "positive"),
    ("Dễ duy trì lâu dài không bị áp lực", "positive"),
    ("Phối hợp món hợp lý màu sắc hấp dẫn", "positive"),
    ("Tập tại nhà vẫn thấy vào cơ rất tốt", "positive"),
    ("Cảm thấy ngủ ngon và nhẹ bụng hơn hẳn", "positive"),
    ("Rất thích món cá hồi và salad ức gà", "positive"),
    ("Mức nghỉ giữa các hiệp hợp lý dễ theo", "positive"),
    ("Khẩu phần vừa vặn không bị đói chiều", "positive"),
    ("Thực đơn rất dễ áp dụng cho sinh viên", "positive"),
    ("Đổi món nhanh gọn rất hài lòng", "positive"),
    ("Rất tốt nên giữ cấu trúc này", "positive"),
    ("Dễ hiểu dễ làm theo từng bước", "positive"),
    ("Lịch tập không quá dài rất hiệu quả", "positive"),
    # Neutral
    ("Thực đơn tạm ổn ăn được bình thường", "neutral"),
    ("Chưa có nhận xét gì nhiều cần thử thêm", "neutral"),
    ("Các món ăn ở mức chấp nhận được", "neutral"),
    ("Lịch tập bình thường không quá khó không quá dễ", "neutral"),
    ("Vẫn đang theo dõi thêm vài ngày nữa", "neutral"),
    ("Khẩu phần tạm được nhưng chưa đặc sắc", "neutral"),
    ("Cần thêm thời gian để đánh giá hiệu quả", "neutral"),
    ("Tạm ổn phù hợp dùng thử giai đoạn đầu", "neutral"),
    ("Mức độ vừa phải không có gì nổi bật", "neutral"),
    ("Ổn áp nhưng có thể thêm lựa chọn khác", "neutral"),
    ("Cũng ổn cho ngày bận rộn", "neutral"),
    ("Đang làm quen với thực đơn mới", "neutral"),
    ("Bình thường dễ ăn nhưng chưa thích lắm", "neutral"),
    ("Cơ bản đáp ứng nhu cầu hằng ngày", "neutral"),
    ("Tập được nửa tuần chưa rõ kết quả", "neutral"),
    ("Hôm nay mới áp dụng ngày đầu tiên", "neutral"),
    # Negative
    ("Thực đơn hơi ít ăn bị đói nhanh quá", "negative"),
    ("Khó nấu quá tốn nhiều thời gian chuẩn bị", "negative"),
    ("Ngán món lặp lại không muốn ăn tiếp", "negative"),
    ("Bài tập quá nặng tập xong đau mỏi nhiều", "negative"),
    ("Không có đủ dụng cụ theo lịch tập này", "negative"),
    ("Khẩu phần quá nhiều ăn không hết được", "negative"),
    ("Món ăn nhạt khó ăn không hợp khẩu vị", "negative"),
    ("Buổi tập quá dài không đủ thời gian đi tập", "negative"),
    ("Nguyên liệu đắt khó tìm mua ở chợ gần nhà", "negative"),
    ("Ăn không no buổi chiều hay mệt mỏi", "negative"),
    ("Quá nhiều hiệp tập bị đuối sức giữa buổi", "negative"),
    ("Không thích món này muốn đổi món khác", "negative"),
    ("Hơi chán vì tuần nào cũng giống nhau", "negative"),
    ("Mệt quá không theo kịp cường độ hiện tại", "negative"),
    ("Bị thiếu năng lượng khi tập nặng", "negative"),
    ("Mất nhiều công sơ chế buổi sáng rất vội", "negative"),
    ("Quá nhiều bữa trong ngày khó ăn đúng giờ", "negative"),
    ("Bài tập gây căng khớp vai khó chịu", "negative"),
    ("Khẩu vị không hợp quá nhạt và khô", "negative"),
    ("Lịch dày quá khó sắp xếp đi tập đều", "negative"),
    ("Ăn mãi ức gà thấy ngán lắm", "negative"),
    ("Thực đơn chưa sát với cân nặng hiện tại", "negative"),
    ("Chưa hiệu quả cân nặng vẫn đứng yên", "negative"),
    ("Rất khó duy trì mỗi ngày quá phiền", "negative"),
]

_TOPIC_SAMPLES: list[tuple[str, str]] = [
    # general_praise
    ("Rất hài lòng tuyệt vời tiếp tục giữ nhé", "general_praise"),
    ("Rất tốt dễ duy trì lâu dài", "general_praise"),
    ("Cảm thấy khỏe hơn ngủ ngon hơn", "general_praise"),
    ("Rất phù hợp với mục tiêu cá nhân", "general_praise"),
    ("Dễ hiểu dễ áp dụng mỗi ngày", "general_praise"),
    ("Tạm ổn chưa có vấn đề gì", "general_praise"),
    ("Hiệu quả tốt đáng để theo tiếp", "general_praise"),
    ("Rất thích trải nghiệm tổng thể", "general_praise"),
    # taste_variety
    ("Món ăn ngon hợp khẩu vị rất thích", "taste_variety"),
    ("Ngán món lặp lại ăn mãi ức gà chán", "taste_variety"),
    ("Đa dạng món ăn hấp dẫn không bị ngán", "taste_variety"),
    ("Món nhạt khô khó ăn không hợp vị", "taste_variety"),
    ("Thích cá hồi salad rau củ tươi ngon", "taste_variety"),
    ("Cần thêm nhiều lựa chọn món mới đỡ chán", "taste_variety"),
    ("Không thích mùi vị món đậu và nấm này", "taste_variety"),
    ("Hương vị thanh đạm vừa miệng", "taste_variety"),
    # portion_calorie
    ("Ăn bị đói nhanh quá khẩu phần hơi ít", "portion_calorie"),
    ("Khẩu phần quá nhiều ăn không hết no quá", "portion_calorie"),
    ("Đủ no cả ngày không bị đói buổi chiều", "portion_calorie"),
    ("Thiếu năng lượng nên hay mệt mỏi hoa mắt", "portion_calorie"),
    ("Cân nặng giảm đều calo tính hợp lý", "portion_calorie"),
    ("Cân nặng đứng yên có lẽ hơi nhiều calo", "portion_calorie"),
    ("Lượng đạm nhiều quá khó ăn đủ", "portion_calorie"),
    ("Cần tăng thêm khẩu phần bữa tối", "portion_calorie"),
    # prep_convenience
    ("Dễ nấu nhanh gọn không tốn thời gian", "prep_convenience"),
    ("Khó nấu quá mất nhiều công sơ chế buổi sáng", "prep_convenience"),
    ("Nguyên liệu dễ mua ở chợ siêu thị gần nhà", "prep_convenience"),
    ("Nguyên liệu khó tìm đắt đỏ không tiện mua", "prep_convenience"),
    ("Bữa sáng không cần nấu rất tiện mang đi", "prep_convenience"),
    ("Chuẩn bị phức tạp quá nhiều bước nấu", "prep_convenience"),
    ("Tiện lợi cho người đi làm và sinh viên", "prep_convenience"),
    ("Mất thời gian chế biến mỗi ngày quá phiền", "prep_convenience"),
    # workout_intensity
    ("Bài tập quá nặng tập xong đau mỏi đuối sức", "workout_intensity"),
    ("Lịch tập vừa sức vào cơ tốt không quá mệt", "workout_intensity"),
    ("Quá nhiều hiệp tập cường độ cao quá", "workout_intensity"),
    ("Bài tập nhẹ quá muốn tăng độ khó lên chút", "workout_intensity"),
    ("Bị căng vai và đau mỏi khớp khi tập", "workout_intensity"),
    ("Không có đủ dụng cụ máy móc theo bài tập", "workout_intensity"),
    ("Tập tại nhà với tạ đơn rất ổn áp", "workout_intensity"),
    ("Nghỉ giữa các hiệp hợp lý dễ hồi sức", "workout_intensity"),
    # schedule_time
    ("Buổi tập quá dài không đủ thời gian đi tập", "schedule_time"),
    ("Lịch 3 buổi mỗi tuần rất hợp lịch làm việc", "schedule_time"),
    ("Quá nhiều bữa trong ngày khó ăn đúng giờ", "schedule_time"),
    ("Lịch tập dày quá khó sắp xếp thời gian", "schedule_time"),
    ("Thời lượng 40 phút gọn nhẹ dễ duy trì", "schedule_time"),
    ("Ngày bận rộn vẫn sắp xếp tập kịp", "schedule_time"),
    ("Nên giảm số buổi trong tuần cho đỡ gấp", "schedule_time"),
    ("Giờ ăn và buổi tập phân bổ rất hợp lý", "schedule_time"),
]


def _build_pipeline() -> Pipeline:
    return Pipeline(
        [
            ("vect", CountVectorizer(ngram_range=(1, 2), lowercase=True)),
            ("tfidf", TfidfTransformer()),
            ("clf", SVC(kernel="linear", C=1.5, probability=True, random_state=42)),
        ]
    )


def _train_and_persist() -> dict:
    sent_texts, sent_labels = zip(*_SENTIMENT_SAMPLES)
    sent_model = _build_pipeline()
    sent_model.fit(list(sent_texts), list(sent_labels))

    topic_texts, topic_labels = zip(*_TOPIC_SAMPLES)
    topic_model = _build_pipeline()
    topic_model.fit(list(topic_texts), list(topic_labels))

    bundle = {
        "model_version": MODEL_VERSION,
        "sentiment_model": sent_model,
        "topic_model": topic_model,
        "sentiment_classes": list(sent_model.classes_),
        "topic_classes": list(topic_model.classes_),
    }
    ARTIFACT_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, ARTIFACT_PATH)
    return bundle


def _artifact_checksum() -> str:
    if not ARTIFACT_PATH.exists():
        return ""
    return hashlib.sha256(ARTIFACT_PATH.read_bytes()).hexdigest()[:16]


@lru_cache(maxsize=1)
def get_feedback_models() -> dict:
    if ARTIFACT_PATH.exists():
        try:
            loaded = joblib.load(ARTIFACT_PATH)
            if loaded.get("model_version") == MODEL_VERSION:
                return loaded
        except Exception:
            pass
    return _train_and_persist()


def model_metadata() -> dict:
    get_feedback_models()
    return {
        "model_version": MODEL_VERSION,
        "artifact": ARTIFACT_PATH.name,
        "checksum": _artifact_checksum(),
        "pipeline": "CountVectorizer(1-2gram) -> TfidfTransformer -> Linear SVC",
        "training_samples": {
            "sentiment": len(_SENTIMENT_SAMPLES),
            "topic": len(_TOPIC_SAMPLES),
        },
    }


def classify_feedback(comment: str | None, rating: int | None = None) -> dict:
    """Classify Vietnamese plan feedback text into sentiment, topic, and adaptation flags."""
    text = (comment or "").strip()
    models = get_feedback_models()

    if not text:
        if rating is not None and rating <= 2:
            sentiment, confidence = "negative", 0.72
        elif rating is not None and rating >= 4:
            sentiment, confidence = "positive", 0.78
        else:
            sentiment, confidence = "neutral", 0.65
        topic = "general_praise" if sentiment == "positive" else "taste_variety"
        return {
            "sentiment": sentiment,
            "sentiment_label": SENTIMENT_LABELS[sentiment],
            "topic": topic,
            "topic_label": TOPIC_LABELS[topic],
            "confidence": confidence,
            "model_version": MODEL_VERSION,
            "adaptation_flags": _build_flags(sentiment, topic, text),
        }

    sent_probs = models["sentiment_model"].predict_proba([text])[0]
    sent_idx = int(sent_probs.argmax())
    sentiment = str(models["sentiment_classes"][sent_idx])
    confidence = round(float(sent_probs[sent_idx]), 3)

    topic_probs = models["topic_model"].predict_proba([text])[0]
    topic_idx = int(topic_probs.argmax())
    topic = str(models["topic_classes"][topic_idx])

    # Gentle consistency calibration when user gives an extreme explicit star rating
    if rating is not None:
        if rating <= 2 and sentiment == "neutral" and confidence < 0.62:
            sentiment = "negative"
        elif rating == 5 and sentiment == "neutral" and confidence < 0.62:
            sentiment = "positive"

    return {
        "sentiment": sentiment,
        "sentiment_label": SENTIMENT_LABELS.get(sentiment, "Trung lập"),
        "topic": topic,
        "topic_label": TOPIC_LABELS.get(topic, "Hài lòng chung"),
        "confidence": confidence,
        "model_version": MODEL_VERSION,
        "adaptation_flags": _build_flags(sentiment, topic, text),
    }


def classify_meal_review(row: dict) -> dict:
    """Summarize explicit meal ratings for moderation."""
    rating = row.get("rating")
    reason = row.get("reject_reason")
    portion = row.get("outcome")
    reason_sentiment = {
        "taste_like": "positive",
        "taste_dislike": "negative",
        "preparation": "negative",
    }.get(reason)
    if rating is None and reason_sentiment is None and portion is None:
        return classify_feedback(row.get("comment"))

    if rating is not None:
        sentiment = "positive" if rating >= 4 else "negative" if rating <= 2 else "neutral"
    else:
        sentiment = reason_sentiment or ("neutral" if portion == "enough" else "negative")

    topic = {
        "taste_like": "taste_variety",
        "taste_dislike": "taste_variety",
        "preparation": "prep_convenience",
    }.get(reason)
    if topic is None and portion is not None:
        topic = "portion_calorie"

    return {
        "sentiment": sentiment,
        "sentiment_label": SENTIMENT_LABELS[sentiment],
        "topic_label": TOPIC_LABELS[topic] if topic else "Đánh giá chung",
        "confidence": None,
    }


def _build_flags(sentiment: str, topic: str, text: str) -> list[str]:
    lower = text.lower()
    flags: list[str] = []
    if sentiment == "negative":
        if topic == "taste_variety" or any(w in lower for w in ("ngán", "chán", "lặp lại")):
            flags.append("boost_variety")
        if topic == "prep_convenience" or any(w in lower for w in ("khó nấu", "tốn thời gian", "sơ chế")):
            flags.append("prefer_quick_prep")
        if topic == "portion_calorie":
            if any(w in lower for w in ("đói", "ít", "thiếu")):
                flags.append("raise_calorie_hint")
            elif any(w in lower for w in ("no quá", "nhiều", "ăn không hết")):
                flags.append("lower_calorie_hint")
        if topic == "workout_intensity" or any(w in lower for w in ("quá nặng", "đau mỏi", "đuối")):
            flags.append("reduce_workout_volume")
        if topic == "schedule_time" or any(w in lower for w in ("quá dài", "không đủ thời gian")):
            flags.append("prefer_shorter_sessions")
    return flags
