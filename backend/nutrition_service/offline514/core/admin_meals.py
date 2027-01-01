"""Compute admin-entered meals from the verified per-100 g inventory."""
from pathlib import Path
from math import fsum
import json

from fastapi import HTTPException


FOODS = json.loads(Path(__file__).with_name("admin_foods.json").read_bytes())["foods"]
MACROS = ("kcal", "protein_g", "carbs_g", "fat_g", "sodium_mg")


def ingredient_catalog():
    return [dict(food_id=int(fid), name=food["name"], source_name=food["source_name"],
                 per_100g=food["per_100g"], source_id=food["source_id"]) for fid, food in FOODS.items()]


def build_meal(meal_id, body, model):
    parts = sorted((entry.food_id, entry.grams) for entry in body.ingredients)
    codes = {fid for fid, _ in parts}
    if len(codes) != len(parts):
        raise HTTPException(422, "Mỗi nguyên liệu chỉ nhập một dòng. Hãy cộng gram nếu dùng nhiều lần.")
    if any(str(fid) not in FOODS or str(fid) not in model.food_labels_vi for fid in codes):
        raise HTTPException(422, "Có nguyên liệu chưa có dữ liệu đã đối chiếu theo 100 g.")

    composition = [(fid, FOODS[str(fid)], grams) for fid, grams in parts]
    nutrients = {
        key: fsum(food["per_100g"][key] * grams / 100 for _, food, grams in composition)
        for key in MACROS
    }
    if not nutrients["kcal"]:
        raise HTTPException(422, "Bữa ăn cần có năng lượng lớn hơn 0.")
    if nutrients["sodium_mg"] >= model.config["sodium_strict_upper_mg"]:
        raise HTTPException(422, "Natri riêng bữa này đã chạm giới hạn kiểm tra của cả ngày.")

    unknown_fiber = [fid for fid, food, _ in composition if food["per_100g"]["fiber_g"] is None]
    fiber_lower = fsum((food["per_100g"]["fiber_g"] or 0) * grams / 100 for _, food, grams in composition)
    nutrients.update(fiber_lower_bound_g=fiber_lower,
                     fruit_veg_lower_bound_g=fsum(grams for _, food, grams in composition if food["fruit_veg"]))
    total_mass = fsum(grams for _, grams in parts)
    same_foods = [meal for meal in model.items if {fid for fid, _ in meal["complete_recipe_signature"]} == codes]
    if any(meal["slot"] == body.slot and sorted(map(tuple, meal["complete_recipe_signature"])) == parts
           for meal in same_foods):
        raise HTTPException(409, "Đã có bữa cùng loại, cùng nguyên liệu và khẩu phần.")
    group = same_foods[0]["main_recipe_group"] if same_foods else f"admin-{meal_id}"
    item = dict(meal_id=meal_id, slot=body.slot, source="admin_catalog", nutrients=nutrients,
                fiber_total_g=None if unknown_fiber else fiber_lower, fiber_unknown_food_ids=unknown_fiber,
                solid_reference_g=fsum(grams for _, food, grams in composition if not food["liquid"]),
                total_ingredient_g=total_mass, P=0.0, main_recipe_group=group,
                repeat_food_ids=[fid for fid, food, _ in composition if food["repeat"]],
                complete_recipe_signature=[list(part) for part in parts])

    semantic = json.loads((model.p / "semantic_groups.json").read_bytes())["groups"]
    groups = [group["group"] for group in semantic if any(x["food_id"] in codes for x in group["food_ids"])]
    return dict(item=item, title=body.title, groups=groups, components=[], source="PROTEIN NAP",
                liquids=[dict(id=fid) for fid, food, _ in composition if food["drink"]])
