import { useEffect, useState } from 'react';
import { api, session, type Summary } from '../api/health';
import { today } from '../api/profile';
import { nutritionMealTitle } from '../api/nutritionTitles';
import type { NutritionPlanData, PlannedMeal, PlannedMealItem } from '../types';

type RemoteMealItem = {
  item_order: number;
  source_food_ref?: string | null;
  food_name: string;
  quantity_g: number | string;
  energy_kcal?: number | string | null;
  protein_g?: number | string | null;
  carbohydrate_g?: number | string | null;
  fat_g?: number | string | null;
  sodium_mg?: number | string | null;
  fiber_total_g?: number | string | null;
  fiber_verified_min_g?: number | string | null;
  fruit_veg_verified_min_g?: number | string | null;
};

type RemoteMeal = {
  planned_meal_id: number;
  meal_key: string;
  meal_role: string;
  meal_name: string;
  source_meal_ref?: string | null;
  nutrition_snapshot?: Record<string, unknown> | string | null;
  items: RemoteMealItem[];
};

type RemoteNutritionDetail = Summary & {
  validation_snapshot?: {
    totals?: Record<string, number>;
    targets?: Record<string, number>;
    validation?: {
      totals?: Record<string, number>;
      [key: string]: unknown;
    };
  } | null;
  meals: RemoteMeal[];
};

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

const mealPhotos: Record<string, string> = {
  'bữa sáng': '/images/meal-muesli-yogurt-apple.jpg',
  'bữa phụ sáng': '/images/meal-yogurt-banana.jpg',
  'bữa trưa': '/images/meal-grilled-chicken.jpg',
  'bữa phụ chiều': '/images/meal-avocado-toast.jpg',
  'bữa tối': '/images/meal-teriyaki-salmon.jpg',
};

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toMeal(meal: RemoteMeal): PlannedMeal {
  const snap = parseJsonObject(meal.nutrition_snapshot);
  const items: PlannedMealItem[] = meal.items.map((it) => ({
    itemOrder: it.item_order,
    sourceFoodRef: it.source_food_ref || '',
    name: it.food_name,
    grams: toNum(it.quantity_g),
    kcal: it.energy_kcal != null ? toNum(it.energy_kcal) : 0,
    protein: it.protein_g != null ? toNum(it.protein_g) : 0,
    carbs: it.carbohydrate_g != null ? toNum(it.carbohydrate_g) : 0,
    fat: it.fat_g != null ? toNum(it.fat_g) : 0,
    sodiumMg: it.sodium_mg != null ? toNum(it.sodium_mg) : 0,
    fiberVerifiedMinG: it.fiber_verified_min_g != null ? toNum(it.fiber_verified_min_g) : 0,
    fiberTotalKnown: it.fiber_total_g != null,
    fruitVegVerifiedMinG: it.fruit_veg_verified_min_g != null ? toNum(it.fruit_veg_verified_min_g) : 0,
  }));

  const title = nutritionMealTitle(
    meal.source_meal_ref,
    meal.meal_name,
    meal.meal_role,
    meal.items.map((it) => ({ id: it.source_food_ref, grams: Number(it.quantity_g) })),
  );
  const photoKey = meal.meal_role.trim().toLocaleLowerCase('vi');
  const totalGrams = Math.round(items.reduce((s, it) => s + it.grams, 0));

  const kcal = Math.round(toNum(snap.energy_kcal ?? snap.kcal, items.reduce((s, it) => s + it.kcal, 0)) * 10) / 10;
  const protein = Math.round(toNum(snap.protein_g ?? snap.protein, items.reduce((s, it) => s + it.protein, 0)) * 10) / 10;
  const carbs = Math.round(toNum(snap.carbs_g ?? snap.carbohydrate_g ?? snap.carbs, items.reduce((s, it) => s + it.carbs, 0)) * 10) / 10;
  const fat = Math.round(toNum(snap.fat_g ?? snap.fat, items.reduce((s, it) => s + it.fat, 0)) * 10) / 10;
  const sodiumMg = Math.round(toNum(snap.sodium_mg, items.reduce((s, it) => s + it.sodiumMg, 0)));
  const fiberTotalKnown = snap.fiber_total_g != null || items.every((it) => it.fiberTotalKnown);
  const fiberVerifiedMinG =
    Math.round(
      toNum(
        snap.fiber_total_g ?? snap.fiber_g ?? snap.fiber_lower_bound_g ?? snap.fiber_verified_min_g,
        items.reduce((s, it) => s + it.fiberVerifiedMinG, 0),
      ) * 10,
    ) / 10;

  return {
    mealKey: meal.meal_key || String(meal.planned_meal_id),
    role: meal.meal_role,
    name: title,
    image: mealPhotos[photoKey] || '/images/meal-wildrice-mushroom-broccoli.jpg',
    totalGrams,
    kcal,
    protein,
    carbs,
    fat,
    sodiumMg,
    fiberVerifiedMinG,
    fiberTotalKnown,
    items,
  };
}

function toNutritionData(plan: RemoteNutritionDetail): NutritionPlanData {
  const meals = (plan.meals || []).map(toMeal);
  const valObj = parseJsonObject(plan.validation_snapshot);
  const nestedVal = parseJsonObject(valObj.validation);
  const totals = {
    ...parseJsonObject(nestedVal.totals),
    ...parseJsonObject(valObj.totals),
  };
  const targetsRaw = parseJsonObject(valObj.targets);

  const totalKcal = Math.round(toNum(totals.kcal ?? totals.energy_kcal ?? nestedVal.total_kcal, meals.reduce((s, m) => s + m.kcal, 0)) * 10) / 10;
  const totalProtein = Math.round(toNum(totals.protein_g ?? totals.protein, meals.reduce((s, m) => s + m.protein, 0)) * 10) / 10;
  const totalCarbs = Math.round(toNum(totals.carbs_g ?? totals.carbohydrate_g, meals.reduce((s, m) => s + m.carbs, 0)) * 10) / 10;
  const totalFat = Math.round(toNum(totals.fat_g ?? totals.fat, meals.reduce((s, m) => s + m.fat, 0)) * 10) / 10;
  const totalSodiumMg = Math.round(toNum(totals.sodium_mg, meals.reduce((s, m) => s + m.sodiumMg, 0)));
  const totalFiberVerifiedMinG =
    Math.round(
      toNum(
        totals.fiber_g ?? totals.fiber_lower_bound_g ?? totals.fiber_verified_min_g,
        meals.reduce((s, m) => s + m.fiberVerifiedMinG, 0),
      ) * 10,
    ) / 10;
  const allFiberKnown = meals.every((m) => m.fiberTotalKnown);

  const kcalCenter = totalKcal || 1800;
  return {
    date: plan.period_start,
    targets: {
      kcalMin: Math.round(toNum(targetsRaw.kcal_min ?? targetsRaw.energy_min_kcal, kcalCenter * 0.92)),
      kcalMax: Math.round(toNum(targetsRaw.kcal_max ?? targetsRaw.energy_max_kcal, kcalCenter * 1.08)),
      proteinMin: Math.round(toNum(targetsRaw.protein_min ?? targetsRaw.protein_min_g, totalProtein * 0.85)),
      proteinMax: Math.round(toNum(targetsRaw.protein_max ?? targetsRaw.protein_max_g, totalProtein * 1.15)),
      carbsMin: Math.round(toNum(targetsRaw.carbs_min ?? targetsRaw.carbs_min_g, totalCarbs * 0.8)),
      carbsMax: Math.round(toNum(targetsRaw.carbs_max ?? targetsRaw.carbs_max_g, totalCarbs * 1.2)),
      fatMin: Math.round(toNum(targetsRaw.fat_min ?? targetsRaw.fat_min_g, totalFat * 0.8)),
      fatMax: Math.round(toNum(targetsRaw.fat_max ?? targetsRaw.fat_max_g, totalFat * 1.2)),
      sodiumMaxMg: Math.round(toNum(targetsRaw.sodium_max_mg, 2000)),
      fiberVerifiedMinG: Math.round(toNum(targetsRaw.fiber_min_g ?? targetsRaw.fiber_verified_min_g, 25)),
      fruitVegMinG: Math.round(toNum(targetsRaw.fruit_veg_min_g, 400)),
    },
    meals,
    totalKcal,
    totalProtein,
    totalCarbs,
    totalFat,
    totalSodiumMg,
    totalFiberVerifiedMinG,
    allFiberKnown,
    warnings: [],
  };
}

function selectMenu(rows: Summary[], day: string, exact: boolean) {
  const menus = rows.filter((p) => p.status === 'applied' && p.period_start);
  const match = menus.find((p) => p.period_start === day);
  if (match || exact) return match;
  // The home and diary cards can also link to a clearly dated alternative.
  menus.sort((a, b) => a.period_start.localeCompare(b.period_start));
  return menus.find((p) => p.period_start > day) ?? menus[menus.length - 1];
}

export function useNutrition(day = today(), { exact = false } = {}) {
  const token = session()?.token;
  const [result, setResult] = useState<{
    day: string;
    token: string;
    exact: boolean;
    current?: NutritionPlanData;
    planId?: number;
    error?: string;
  }>();

  useEffect(() => {
    let live = true;
    if (!token) return;
    const key = { day, token, exact };
    setResult(undefined);
    api<Summary[]>('/plans?domain=nutrition')
      .then(async (rows) => {
        if (!live || session()?.token !== token) return;
        const applied = selectMenu(rows, day, exact);
        if (!applied) {
          setResult(key);
          return;
        }
        const detail = await api<RemoteNutritionDetail>('/plans/' + applied.plan_id);
        if (!live || session()?.token !== token) return;
        if (detail.status !== 'applied' || detail.period_start !== applied.period_start) {
          throw new Error('Thực đơn đã thay đổi. Vui lòng tải lại trang.');
        }
        setResult({ ...key, planId: detail.plan_id, current: toNutritionData(detail) });
      })
      .catch((err) => {
        if (live) setResult({ ...key, error: (err as Error).message });
      });
    return () => {
      live = false;
    };
  }, [day, token, exact]);

  const selected = result?.day === day && result.token === token && result.exact === exact ? result : undefined;
  return {
    current: selected?.current,
    planId: selected?.planId,
    periodStart: selected?.current?.date,
    error: selected?.error ?? '',
    loading: Boolean(token && !selected),
  };
}
