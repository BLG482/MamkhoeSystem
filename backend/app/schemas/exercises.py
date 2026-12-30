"""Shared contract for the admin API and the Workout AI catalog."""
import csv
import hashlib
import io

from pydantic import BaseModel, ConfigDict, Field, field_validator

PARTS = {
    "Abdominals": "Bụng", "Biceps": "Tay trước", "Chest": "Ngực", "Glutes": "Mông",
    "Hamstrings": "Đùi sau", "Lats": "Cơ xô", "Lower Back": "Lưng dưới",
    "Middle Back": "Lưng giữa", "Quadriceps": "Đùi trước", "Shoulders": "Vai", "Triceps": "Tay sau",
}
EQUIPMENT = {
    "Bands": "Dây kháng lực", "Barbell": "Tạ đòn", "Body Only": "Không dụng cụ",
    "Cable": "Máy kéo cáp", "Dumbbell": "Tạ đơn", "E-Z Curl Bar": "Thanh EZ",
    "Exercise Ball": "Bóng tập", "Foam Roll": "Con lăn", "Kettlebells": "Tạ ấm",
    "Machine": "Máy tập", "Medicine Ball": "Bóng tạ",
}
LEVELS = {"Beginner": "Cơ bản", "Intermediate": "Trung cấp", "Expert": "Nâng cao"}
TYPES = {"Cardio": "Cardio", "Plyometrics": "Sức mạnh bộc phát", "Strength": "Sức mạnh", "Stretching": "Giãn cơ"}
OPTIONS = {"body_part": PARTS, "equipment": EQUIPMENT, "level": LEVELS, "exercise_type": TYPES}
CSV_FIELDS = (
    "exercise_id", "source_id", "name", "description", "exercise_type", "body_part", "equipment",
    "level", "rating", "rating_description", "has_description", "has_rating", "body_group", "name_vi",
)


class ExerciseInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)
    name_vi: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=4000)
    body_part: str
    equipment: str
    level: str
    exercise_type: str
    is_active: bool = Field(default=True, strict=True)

    @field_validator(*OPTIONS)
    @classmethod
    def check_option(cls, value, info):
        if value not in OPTIONS[info.field_name]:
            raise ValueError("Giá trị không được Workout AI hỗ trợ.")
        return value


class ExerciseUpdate(ExerciseInput):
    revision: int = Field(ge=1)


class CatalogRow(ExerciseInput):
    exercise_id: str = Field(min_length=1, max_length=200)
    source_id: str = Field(default="", max_length=200)
    rating: str = Field(default="", pattern=r"^(?:[0-9](?:\.\d+)?|10(?:\.0+)?)?$", max_length=16)
    rating_description: str = Field(default="", max_length=200)

    def csv_row(self):
        return {
            **self.model_dump(exclude={"is_active"}),
            "body_group": "Back" if self.body_part in {"Lats", "Lower Back", "Middle Back"} else self.body_part,
            "has_description": int(bool(self.description)),
            "has_rating": int(bool(self.rating)),
        }


def catalog_bytes(rows: list[CatalogRow]) -> bytes:
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=CSV_FIELDS)
    writer.writeheader()
    writer.writerows(row.csv_row() for row in rows if row.is_active)
    return stream.getvalue().encode("utf-8-sig")


def catalog_version(rows: list[CatalogRow]) -> str:
    return hashlib.sha256(catalog_bytes(rows)).hexdigest()
