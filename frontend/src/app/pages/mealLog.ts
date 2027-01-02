import type { RemoteFoodLog, RemoteFoodLogItem } from '../../api/health';
import type { PlannedMeal } from '../../types';

export function validMealGrams(grams: number) {
  return Number.isFinite(grams) && grams >= 10 && grams <= 2000;
}

export function plannedItem(meal: PlannedMeal, grams = meal.totalGrams): RemoteFoodLogItem {
  if (!validMealGrams(grams) || !(meal.totalGrams > 0)) {
    throw new Error('Kiểm tra khẩu phần trong nhật ký. Khối lượng bữa phải từ 10 đến 2.000 g.');
  }
  const ratio = grams / meal.totalGrams;
  const scale = (n: number) => Math.round(n * ratio * 10) / 10;
  return {
    food_name: meal.name,
    quantity: 1,
    unit_label: 'phần',
    quantity_g: grams,
    energy_kcal: scale(meal.kcal),
    protein_g: scale(meal.protein),
    carbohydrate_g: scale(meal.carbs),
    fat_g: scale(meal.fat),
    sodium_mg: Math.round(meal.sodiumMg * ratio),
    fiber_total_g: meal.fiberTotalKnown ? scale(meal.fiberVerifiedMinG) : null,
    fiber_verified_min_g: scale(meal.fiberVerifiedMinG),
    nutrition_source: 'plan_snapshot',
  };
}

export function mealConflicts(meal: PlannedMeal, logs: RemoteFoodLog[], keys: Set<string>) {
  const key = meal.mealKey.slice(0, 36);
  const prefix = meal.role.trim().toLocaleLowerCase('vi') + ':';
  return logs.filter((log) => log.planned_meal_key === key ||
    (log.planned_meal_key && !keys.has(log.planned_meal_key) &&
      log.note?.trim().toLocaleLowerCase('vi').startsWith(prefix)));
}
