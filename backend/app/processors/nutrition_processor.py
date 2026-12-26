import uuid
import httpx

from app.core.config import get_settings
from app.processors.base import ProcessorOutput


ACTIVITY_MULTIPLIER = {
    "inactive": 1.2,
    "low_active": 1.375,
    "active": 1.55,
    "very_active": 1.725,
}


class NutritionProcessor:
    """Forward normalized inputs to HTTP. Flat inputs are only for legacy demo tests."""

    processor_version = "nutri-proc-scaffold-v1.0"
    model_version = "lgbm-nutrition-placeholder"
    data_version = "protein-nap-1.1"

    def recommend(self, input_payload: dict) -> ProcessorOutput:
        if "profile" in input_payload:
            settings = get_settings()
            if not settings.NUTRITION_AI_URL:
                return ProcessorOutput(
                    execution_status="error", result_code="AI_NOT_CONFIGURED",
                    error_message="Chưa cấu hình NUTRITION_AI_URL.",
                    processor_version=self.processor_version, model_version="unavailable", data_version="unavailable",
                )
            return self._call_external_ai(settings.NUTRITION_AI_URL, input_payload, settings.NUTRITION_AI_TIMEOUT_SECONDS)

        # Legacy flat fixtures are local demos only. Never forward them to an AI service.
        age = input_payload.get("age", 0)
        if age < 19 or not input_payload.get("adult_healthy_confirmed") or not input_payload.get("special_condition_excluded"):
            return ProcessorOutput(
                execution_status="out_of_scope",
                result_code="OUT_OF_SCOPE_HEALTH",
                error_message=(
                    "Hồ sơ ngoài phạm vi hỗ trợ: chỉ đề xuất cho người trưởng thành khỏe mạnh (>= 19 tuổi) "
                    "và không thuộc tình trạng đặc biệt."
                ),
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

        return self._run_scaffold_stub(input_payload)

    def _call_external_ai(self, url: str, input_payload: dict, timeout_s: float) -> ProcessorOutput:
        try:
            with httpx.Client(timeout=timeout_s) as client:
                resp = client.post(url, json=input_payload)
                resp.raise_for_status()
                data = resp.json()
            return ProcessorOutput(**data)
        except httpx.TimeoutException:
            return ProcessorOutput(
                execution_status="timeout",
                result_code="AI_TIMEOUT",
                error_message="Hết thời gian tìm kiếm trong ngân sách bộ xử lý dinh dưỡng (chưa kết luận).",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )
        except Exception as exc:
            return ProcessorOutput(
                execution_status="error",
                result_code="AI_SERVICE_ERROR",
                error_message=f"Lỗi gọi bộ xử lý dinh dưỡng: {exc}",
                processor_version=self.processor_version,
                model_version=self.model_version,
                data_version=self.data_version,
            )

    def _run_scaffold_stub(self, input_payload: dict) -> ProcessorOutput:
        age = int(input_payload["age"])
        weight_kg = float(input_payload["weight_kg"])
        height_cm = float(input_payload["height_cm"])
        sex = input_payload["sex_for_equation"]
        activity = input_payload["activity_level"]
        goal = input_payload.get("goal_type", "maintain")
        snack_count = int(input_payload.get("snack_count", 0))
        resistance = bool(input_payload.get("resistance_training", True))

        bmr = (
            10 * weight_kg + 6.25 * height_cm - 5 * age + 5
            if sex == "male"
            else 10 * weight_kg + 6.25 * height_cm - 5 * age - 161
        )
        eer = bmr * ACTIVITY_MULTIPLIER.get(activity, 1.375)
        adj = -300 if goal == "lose" else (220 if goal == "gain" else 0)
        center = max(1350, round(eer + (70 if resistance else 0) + adj))

        targets = {
            "kcal_min": round(center * 0.95, 2),
            "kcal_max": round(center * 1.05, 2),
            "protein_min": round(center * 0.95 * 0.25 / 4, 2),
            "protein_max": round(center * 1.05 * 0.25 / 4, 2),
            "carbs_min": round(center * 0.95 * 0.48 / 4, 2),
            "carbs_max": round(center * 1.05 * 0.48 / 4, 2),
            "fat_min": round(center * 0.95 * 0.27 / 9, 2),
            "fat_max": round(center * 1.05 * 0.27 / 9, 2),
            "sodium_max_mg": 2000,
            "fiber_verified_min_g": 25,
        }

        meals = [
            {
                "meal_key": str(uuid.uuid4()),
                "meal_role": "Sáng",
                "meal_name": "Muesli, sữa chua giàu đạm, táo & hạnh nhân",
                "source_meal_ref": "PN-MEAL-BREAKFAST-01",
                "items": [
                    {
                        "item_order": 1,
                        "source_food_ref": "PN-101",
                        "food_name": "Muesli Swiss style",
                        "quantity_g": 50.0,
                        "energy_kcal": 188.0,
                        "protein_g": 5.5,
                        "carbohydrate_g": 32.0,
                        "fat_g": 3.8,
                        "sodium_mg": 38.0,
                        "fiber_total_g": 4.5,
                        "fiber_verified_min_g": 4.5,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                    {
                        "item_order": 2,
                        "source_food_ref": "PN-102",
                        "food_name": "Yogurt giàu đạm có trái cây",
                        "quantity_g": 125.0,
                        "energy_kcal": 124.0,
                        "protein_g": 13.8,
                        "carbohydrate_g": 10.2,
                        "fat_g": 2.5,
                        "sodium_mg": 72.0,
                        "fiber_total_g": 0.0,
                        "fiber_verified_min_g": 0.0,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                    {
                        "item_order": 3,
                        "source_food_ref": "PN-103",
                        "food_name": "Táo tươi có vỏ",
                        "quantity_g": 150.0,
                        "energy_kcal": 78.0,
                        "protein_g": 0.4,
                        "carbohydrate_g": 20.7,
                        "fat_g": 0.3,
                        "sodium_mg": 2.0,
                        "fiber_total_g": 3.6,
                        "fiber_verified_min_g": 3.6,
                        "fruit_veg_verified_min_g": 150.0,
                    },
                    {
                        "item_order": 4,
                        "source_food_ref": "PN-104",
                        "food_name": "Hạnh nhân rang không muối",
                        "quantity_g": 20.0,
                        "energy_kcal": 119.5,
                        "protein_g": 5.1,
                        "carbohydrate_g": 3.3,
                        "fat_g": 9.8,
                        "sodium_mg": 30.0,
                        "fiber_total_g": 1.7,
                        "fiber_verified_min_g": 1.7,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                ],
            },
            {
                "meal_key": str(uuid.uuid4()),
                "meal_role": "Trưa",
                "meal_name": "Salad xà lách, ức gà nướng, đậu trắng & bánh mì",
                "source_meal_ref": "PN-MEAL-LUNCH-01",
                "items": [
                    {
                        "item_order": 1,
                        "source_food_ref": "PN-201",
                        "food_name": "Xà lách sống",
                        "quantity_g": 200.0,
                        "energy_kcal": 34.0,
                        "protein_g": 2.6,
                        "carbohydrate_g": 6.2,
                        "fat_g": 0.4,
                        "sodium_mg": 56.0,
                        "fiber_total_g": 3.8,
                        "fiber_verified_min_g": 3.8,
                        "fruit_veg_verified_min_g": 200.0,
                    },
                    {
                        "item_order": 2,
                        "source_food_ref": "PN-203",
                        "food_name": "Ức gà nướng bỏ da",
                        "quantity_g": 130.0,
                        "energy_kcal": 214.0,
                        "protein_g": 32.0,
                        "carbohydrate_g": 0.0,
                        "fat_g": 6.9,
                        "sodium_mg": 102.0,
                        "fiber_total_g": 0.0,
                        "fiber_verified_min_g": 0.0,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                    {
                        "item_order": 3,
                        "source_food_ref": "PN-205",
                        "food_name": "Đậu trắng luộc không muối",
                        "quantity_g": 100.0,
                        "energy_kcal": 84.0,
                        "protein_g": 6.8,
                        "carbohydrate_g": 17.0,
                        "fat_g": 0.7,
                        "sodium_mg": 5.0,
                        "fiber_total_g": 5.4,
                        "fiber_verified_min_g": 5.4,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                    {
                        "item_order": 4,
                        "source_food_ref": "PN-202",
                        "food_name": "Bánh mì nguyên cám",
                        "quantity_g": 36.0,
                        "energy_kcal": 88.4,
                        "protein_g": 3.6,
                        "carbohydrate_g": 14.4,
                        "fat_g": 1.3,
                        "sodium_mg": 142.0,
                        "fiber_total_g": 2.0,
                        "fiber_verified_min_g": 2.0,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                ],
            },
            {
                "meal_key": str(uuid.uuid4()),
                "meal_role": "Tối",
                "meal_name": "Wild rice, nấm hầm, Parmesan & broccoli hấp",
                "source_meal_ref": "PN-MEAL-DINNER-01",
                "items": [
                    {
                        "item_order": 1,
                        "source_food_ref": "PN-301",
                        "food_name": "Wild rice luộc không muối",
                        "quantity_g": 100.0,
                        "energy_kcal": 101.0,
                        "protein_g": 4.0,
                        "carbohydrate_g": 21.3,
                        "fat_g": 0.3,
                        "sodium_mg": 3.0,
                        "fiber_total_g": 1.8,
                        "fiber_verified_min_g": 1.8,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                    {
                        "item_order": 2,
                        "source_food_ref": "PN-302",
                        "food_name": "Phô mai Parmesan",
                        "quantity_g": 30.0,
                        "energy_kcal": 129.0,
                        "protein_g": 11.5,
                        "carbohydrate_g": 1.0,
                        "fat_g": 8.6,
                        "sodium_mg": 460.0,
                        "fiber_total_g": 0.0,
                        "fiber_verified_min_g": 0.0,
                        "fruit_veg_verified_min_g": 0.0,
                    },
                    {
                        "item_order": 3,
                        "source_food_ref": "PN-303",
                        "food_name": "Nấm hầm không muối",
                        "quantity_g": 56.0,
                        "energy_kcal": 24.4,
                        "protein_g": 2.1,
                        "carbohydrate_g": 3.8,
                        "fat_g": 0.3,
                        "sodium_mg": 7.0,
                        "fiber_total_g": None,  # Minh họa dữ liệu khuyết thiếu NULL (Mục 5.4.3)
                        "fiber_verified_min_g": 1.2,
                        "fruit_veg_verified_min_g": 56.0,
                    },
                    {
                        "item_order": 4,
                        "source_food_ref": "PN-305",
                        "food_name": "Broccoli hấp",
                        "quantity_g": 150.0,
                        "energy_kcal": 51.0,
                        "protein_g": 4.2,
                        "carbohydrate_g": 10.5,
                        "fat_g": 0.6,
                        "sodium_mg": 45.0,
                        "fiber_total_g": 4.4,
                        "fiber_verified_min_g": 4.4,
                        "fruit_veg_verified_min_g": 150.0,
                    },
                ],
            },
        ]

        if snack_count >= 1:
            meals.append(
                {
                    "meal_key": str(uuid.uuid4()),
                    "meal_role": "Bữa phụ",
                    "meal_name": "Sữa chua Hy Lạp & chuối",
                    "source_meal_ref": "PN-MEAL-SNACK-01",
                    "items": [
                        {
                            "item_order": 1,
                            "source_food_ref": "PN-401",
                            "food_name": "Sữa chua Hy Lạp không đường",
                            "quantity_g": 180.0,
                            "energy_kcal": 120.0,
                            "protein_g": 16.0,
                            "carbohydrate_g": 7.0,
                            "fat_g": 2.5,
                            "sodium_mg": 70.0,
                            "fiber_total_g": 0.0,
                            "fiber_verified_min_g": 0.0,
                            "fruit_veg_verified_min_g": 0.0,
                        },
                        {
                            "item_order": 2,
                            "source_food_ref": "PN-402",
                            "food_name": "Chuối chín",
                            "quantity_g": 110.0,
                            "energy_kcal": 98.0,
                            "protein_g": 1.2,
                            "carbohydrate_g": 25.0,
                            "fat_g": 0.3,
                            "sodium_mg": 1.0,
                            "fiber_total_g": 2.8,
                            "fiber_verified_min_g": 2.8,
                            "fruit_veg_verified_min_g": 110.0,
                        },
                    ],
                }
            )

        if snack_count >= 2:
            meals.append(
                {
                    "meal_key": str(uuid.uuid4()),
                    "meal_role": "Bữa phụ",
                    "meal_name": "Táo & hạnh nhân",
                    "source_meal_ref": "PN-MEAL-SNACK-02",
                    "items": [
                        {
                            "item_order": 1,
                            "source_food_ref": "PN-403",
                            "food_name": "Táo tươi",
                            "quantity_g": 140.0,
                            "energy_kcal": 72.8,
                            "protein_g": 0.4,
                            "carbohydrate_g": 19.3,
                            "fat_g": 0.2,
                            "sodium_mg": 2.0,
                            "fiber_total_g": 3.4,
                            "fiber_verified_min_g": 3.4,
                            "fruit_veg_verified_min_g": 140.0,
                        },
                    ],
                }
            )

        all_items = [item for meal in meals for item in meal["items"]]
        total_kcal = round(sum(i["energy_kcal"] or 0 for i in all_items), 2)
        all_fiber_known = all(i["fiber_total_g"] is not None for i in all_items)
        verified_fiber_min = round(sum(i["fiber_verified_min_g"] or 0 for i in all_items), 2)

        return ProcessorOutput(
            execution_status="passed",
            result_code="PASSED_SCAFFOLD",
            processor_version=self.processor_version,
            model_version=self.model_version,
            data_version=self.data_version,
            target_snapshot=targets,
            validation_snapshot={
                "total_kcal": total_kcal,
                "all_fiber_known": all_fiber_known,
                "fiber_verified_min_g": verified_fiber_min,
                "note": "Kết quả từ khung mẫu; thay thế bằng model LightGBM thực tế của nhóm.",
            },
            payload={"meals": meals},
        )
