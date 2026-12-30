import type { RemoteFoodLog, RemoteFoodLogItem } from '../../api/health';
import type { PlannedMeal } from '../../types';

export function plannedItem(meal: PlannedMeal, grams = meal.totalGrams): RemoteFoodLogItem {
  const target = Math.max(1, Math.min(5000, Math.round(grams || meal.totalGrams || 100)));
  const ratio = meal.totalGrams > 0 ? target / meal.totalGrams : 1;
  const scale = (n: number) => Math.round(n * ratio * 10) / 10;
  return {
    food_name: meal.name,
    quantity: 1,
    unit_label: 'phần',
    quantity_g: target,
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
