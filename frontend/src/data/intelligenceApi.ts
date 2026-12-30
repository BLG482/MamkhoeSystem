import {
  readFoodLogs,
  readMeasurements,
  readPlans,
  readProfile,
  readWorkoutLogs,
} from './appStore';
import { generateNutritionRecommendation } from './nutritionEngine';
import { rankWorkoutPrograms } from './programs';
import type {
  AdaptiveSummary,
  EquipmentGroup,
  ExperienceLevel,
  FeedbackInsight,
  NutritionGoalType,
  NutritionPlanData,
  NutritionTargetRange,
  PersonaInsight,
  PlanExplanation,
  PlannedExercise,
  PlannedMeal,
  PlannedMealItem,
  PlannedSession,
  SmartWarning,
  UserProfile,
  WhatIfResult,
  WorkoutGoalType,
  WorkoutPlanData,
  WorkoutProgramCandidate,
} from '../types';

export type SmartInsightsResponse = {
  persona: PersonaInsight;
  warnings: SmartWarning[];
  adaptive: AdaptiveSummary;
  source: 'backend' | 'local';
};

export type IntelligenceStatusResponse = {
  status: string;
  modules: Array<{
    name: string;
    version?: string;
    model_version?: string;
    pipeline?: string;
    artifact?: string;
    checksum?: string;
    training_samples?: { sentiment: number; topic: number };
    status: string;
  }>;
};

function buildClosedLoopPayload() {
  const measurements = readMeasurements();
  const foodLogs = readFoodLogs();
  const workoutLogs = readWorkoutLogs();
  const feedbackHistory = readPlans()
    .filter((p) => p.feedback)
    .map((p) => ({
      rating: p.feedback!.rating,
      comment: p.feedback!.comment,
      domain: p.domain,
    }));
  return { measurements, food_logs: foodLogs, workout_logs: workoutLogs, feedback_history: feedbackHistory };
}

function mapPersona(raw: Record<string, any> | undefined): PersonaInsight | undefined {
  if (!raw) return undefined;
  return {
    personaKey: String(raw.persona_key || 'balanced_health'),
    label: String(raw.persona_label || 'Cân bằng sức khỏe'),
    summary: String(raw.persona_summary || ''),
    strategy: String(raw.recommended_strategy || ''),
    peerAdherencePct: Number(raw.peer_adherence_pct || 80),
    bmi: Number(raw.bmi || 22),
  };
}

function mapExplanation(raw: Record<string, any> | undefined): PlanExplanation | undefined {
  if (!raw) return undefined;
  return {
    matchScore: Number(raw.match_score || 90),
    reasons: Array.isArray(raw.reasons) ? raw.reasons.map(String) : [],
    adaptiveNote: raw.adaptive_note ? String(raw.adaptive_note) : null,
  };
}

function mapTargets(raw: Record<string, any>): NutritionTargetRange {
  return {
    kcalMin: Math.round(Number(raw.kcal_min || 1300)),
    kcalMax: Math.round(Number(raw.kcal_max || 1800)),
    proteinMin: Math.round(Number(raw.protein_min || 80)),
    proteinMax: Math.round(Number(raw.protein_max || 120)),
    carbsMin: Math.round(Number(raw.carbs_min || 140)),
    carbsMax: Math.round(Number(raw.carbs_max || 220)),
    fatMin: Math.round(Number(raw.fat_min || 35)),
    fatMax: Math.round(Number(raw.fat_max || 60)),
    sodiumMaxMg: Math.round(Number(raw.sodium_max_mg || 2000)),
    fiberVerifiedMinG: Math.round(Number(raw.fiber_verified_min_g || 25)),
    fruitVegMinG: Math.round(Number(raw.fruit_veg_min_g || 400)),
  };
}

function mapMealItem(raw: Record<string, any>, fallbackOrder: number): PlannedMealItem {
  return {
    itemOrder: Number(raw.item_order ?? fallbackOrder),
    sourceFoodRef: String(raw.source_food_ref || ''),
    name: String(raw.food_name || raw.name || ''),
    grams: Number(raw.quantity_g ?? raw.grams ?? 0),
    kcal: Number(raw.energy_kcal ?? raw.kcal ?? 0),
    protein: Number(raw.protein_g ?? raw.protein ?? 0),
    carbs: Number(raw.carbohydrate_g ?? raw.carbs ?? 0),
    fat: Number(raw.fat_g ?? raw.fat ?? 0),
    sodiumMg: Number(raw.sodium_mg ?? raw.sodiumMg ?? 0),
    fiberVerifiedMinG: Number(raw.fiber_verified_min_g ?? raw.fiberVerifiedMinG ?? 0),
    fiberTotalKnown: raw.fiber_total_g !== null && raw.fiber_total_g !== undefined ? true : Boolean(raw.fiber_total_known ?? raw.fiberTotalKnown ?? true),
    fruitVegVerifiedMinG: Number(raw.fruit_veg_verified_min_g ?? raw.fruitVegVerifiedMinG ?? 0),
  };
}

function mapMeal(raw: Record<string, any>, fallbackKey?: string): PlannedMeal {
  const itemsRaw = Array.isArray(raw.items) ? raw.items : [];
  return {
    mealKey: String(raw.meal_key || fallbackKey || `meal-${Date.now()}`),
    role: (raw.meal_role || raw.role || 'Trưa') as PlannedMeal['role'],
    name: String(raw.meal_name || raw.name || ''),
    image: String(raw.image || '/images/meal-chicken-whitebean-salad.jpg'),
    totalGrams: Number(raw.total_grams ?? raw.totalGrams ?? 0),
    kcal: Number(raw.kcal ?? 0),
    protein: Number(raw.protein ?? 0),
    carbs: Number(raw.carbs ?? 0),
    fat: Number(raw.fat ?? 0),
    sodiumMg: Number(raw.sodium_mg ?? raw.sodiumMg ?? 0),
    fiberVerifiedMinG: Number(raw.fiber_verified_min_g ?? raw.fiberVerifiedMinG ?? 0),
    fiberTotalKnown: Boolean(raw.fiber_total_known ?? raw.fiberTotalKnown ?? true),
    items: itemsRaw.map((item: Record<string, any>, idx: number) => mapMealItem(item, idx + 1)),
  };
}

function mapWorkoutCandidate(raw: Record<string, any>): WorkoutProgramCandidate {
  const sessions: PlannedSession[] = (Array.isArray(raw.sessions) ? raw.sessions : []).map(
    (s: Record<string, any>, sIdx: number) => ({
      sessionKey: String(s.session_key || `session-${sIdx + 1}`),
      sessionOrder: Number(s.session_order ?? sIdx + 1),
      dayLabel: String(s.day_label || `Buổi ${sIdx + 1}`),
      name: String(s.session_name || s.name || ''),
      image: s.image ? String(s.image) : undefined,
      estimatedDurationMinutes: Number(s.estimated_duration_minutes ?? 45),
      exercises: (Array.isArray(s.exercises) ? s.exercises : []).map(
        (ex: Record<string, any>, eIdx: number): PlannedExercise => ({
          exerciseKey: String(ex.exercise_key || `ex-${sIdx + 1}-${eIdx + 1}`),
          name: String(ex.exercise_name || ex.name || ''),
          prescriptionType: (ex.prescription_type || 'reps') as 'reps' | 'duration',
          sets: Number(ex.sets ?? 3),
          repsText: String(ex.reps_text || '10–12 lần'),
          intensityNote: String(ex.intensity_note || 'Mức vừa sức'),
          restSeconds: Number(ex.rest_seconds ?? 75),
          weightKg: ex.weight_kg ?? null,
        })
      ),
    })
  );
  return {
    programRef: String(raw.source_program_ref || raw.programRef || ''),
    name: String(raw.program_name || raw.name || ''),
    goal: (raw.goal || 'hypertrophy') as WorkoutGoalType,
    level: (raw.level || 'beginner') as ExperienceLevel,
    equipment: (raw.equipment || 'Full Gym') as EquipmentGroup,
    daysPerWeek: Number(raw.days_per_week ?? 3),
    avgExercisesPerSession: Number(raw.avg_exercises_per_session ?? 5),
    avgSetsPerSession: Number(raw.avg_sets_per_session ?? 13),
    estimatedMinutes: Number(raw.estimated_minutes ?? 45),
    targetRepZonePct: Number(raw.target_rep_zone_pct ?? 95),
    compoundPct: Number(raw.compound_pct ?? 55),
    equipmentPurityPct: Number(raw.equipment_purity_pct ?? 100),
    rankScore: Number(raw.rank_score ?? 0.9),
    sessions,
  };
}

export async function requestSmartNutrition(params: {
  profile: UserProfile;
  goal: NutritionGoalType;
  date: string;
  snackCount: 0 | 1 | 2;
  simulateMode?: 'normal' | 'timeout';
}): Promise<{
  executionStatus: 'passed' | 'out_of_scope' | 'timeout';
  message?: string;
  plan?: NutritionPlanData;
  processorVersion: string;
  modelVersion: string;
  source: 'backend' | 'local';
}> {
  if (params.simulateMode === 'timeout') {
    const local = generateNutritionRecommendation(params);
    return {
      ...local,
      processorVersion: 'local-fallback',
      modelVersion: 'adaptive-local',
      source: 'local',
    };
  }

  try {
    const res = await fetch('/api/intelligence/recommend-nutrition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        age: params.profile.age,
        sex_for_equation: params.profile.sexForEquation,
        height_cm: params.profile.heightCm,
        weight_kg: params.profile.weightKg,
        activity_level: params.profile.activityLevel,
        goal_type: params.goal,
        snack_count: params.snackCount,
        resistance_training: params.profile.resistanceTraining,
        adult_healthy_confirmed: params.profile.adultHealthyConfirmed,
        special_condition_excluded: params.profile.specialConditionExcluded,
        target_date: params.date,
        ...buildClosedLoopPayload(),
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.execution_status !== 'passed') {
      return {
        executionStatus: data.execution_status === 'out_of_scope' ? 'out_of_scope' : 'timeout',
        message: data.error_message || 'Hồ sơ chưa phù hợp để gợi ý tự động.',
        processorVersion: data.processor_version || 'nutri-proc-adaptive-v2.1',
        modelVersion: data.model_version || 'closed-loop-adaptive-v1.0',
        source: 'backend',
      };
    }

    const vs = data.validation_snapshot || {};
    const meals: PlannedMeal[] = (data.payload?.meals || []).map((m: Record<string, any>) => mapMeal(m));
    const plan: NutritionPlanData = {
      date: params.date,
      targets: mapTargets(data.target_snapshot || {}),
      meals,
      totalKcal: Number(vs.total_kcal ?? 0),
      totalProtein: Number(vs.total_protein ?? 0),
      totalCarbs: Number(vs.total_carbs ?? 0),
      totalFat: Number(vs.total_fat ?? 0),
      totalSodiumMg: Number(vs.total_sodium_mg ?? 0),
      totalFiberVerifiedMinG: Number(vs.fiber_verified_min_g ?? 0),
      allFiberKnown: Boolean(vs.all_fiber_known ?? true),
      warnings: Array.isArray(vs.warnings) ? vs.warnings.map(String) : [],
      explanation: mapExplanation(vs.explanation),
      persona: mapPersona(vs.persona),
    };
    return {
      executionStatus: 'passed',
      plan,
      processorVersion: data.processor_version || 'nutri-proc-adaptive-v2.1',
      modelVersion: data.model_version || 'closed-loop-adaptive-v1.0',
      source: 'backend',
    };
  } catch {
    const local = generateNutritionRecommendation(params);
    return {
      ...local,
      processorVersion: 'local-fallback',
      modelVersion: 'adaptive-local',
      source: 'local',
    };
  }
}

export async function requestSmartWorkout(params: {
  goal: WorkoutGoalType;
  level: ExperienceLevel;
  daysPerWeek: number;
  maxMinutes: number;
  equipment: EquipmentGroup;
  weekIndex: number;
  periodLabel: string;
}): Promise<{
  status: 'passed' | 'infeasible';
  reason?: string;
  plan?: WorkoutPlanData;
  processorVersion: string;
  modelVersion: string;
  source: 'backend' | 'local';
}> {
  const profile = readProfile();
  try {
    const res = await fetch('/api/intelligence/recommend-workout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goal: params.goal,
        level: params.level,
        days_per_week: params.daysPerWeek,
        max_minutes: params.maxMinutes,
        equipment: params.equipment,
        week_index: params.weekIndex,
        age: profile.age,
        height_cm: profile.heightCm,
        weight_kg: profile.weightKg,
        sex_for_equation: profile.sexForEquation,
        activity_level: profile.activityLevel,
        ...buildClosedLoopPayload(),
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.execution_status !== 'passed') {
      return {
        status: 'infeasible',
        reason: data.error_message || 'Chưa tìm được lịch tập phù hợp với điều kiện hiện tại.',
        processorVersion: data.processor_version || 'workout-proc-adaptive-v2.0',
        modelVersion: data.model_version || 'closed-loop-ranker-v1.0',
        source: 'backend',
      };
    }

    const candidates = (data.payload?.top_candidates || []).map((c: Record<string, any>) => mapWorkoutCandidate(c));
    const selected = candidates[0];
    const vs = data.validation_snapshot || {};
    return {
      status: 'passed',
      plan: {
        weekIndex: params.weekIndex,
        periodLabel: params.periodLabel,
        selectedProgram: selected,
        topCandidates: candidates,
        explanation: mapExplanation(vs.explanation),
        persona: mapPersona(vs.persona),
      },
      processorVersion: data.processor_version || 'workout-proc-adaptive-v2.0',
      modelVersion: data.model_version || 'closed-loop-ranker-v1.0',
      source: 'backend',
    };
  } catch {
    const local = rankWorkoutPrograms(params);
    if (local.status === 'infeasible') {
      return {
        status: 'infeasible',
        reason: local.reason,
        processorVersion: 'local-fallback',
        modelVersion: 'adaptive-local',
        source: 'local',
      };
    }
    return {
      status: 'passed',
      plan: {
        weekIndex: params.weekIndex,
        periodLabel: params.periodLabel,
        selectedProgram: local.candidates[0],
        topCandidates: local.candidates,
        explanation: {
          matchScore: 90,
          reasons: [
            `Khớp ${params.daysPerWeek} buổi mỗi tuần và nằm trong giới hạn ${params.maxMinutes} phút/buổi.`,
            `Phù hợp hoàn toàn với dụng cụ "${params.equipment}" của bạn.`,
          ],
        },
      },
      processorVersion: 'local-fallback',
      modelVersion: 'adaptive-local',
      source: 'local',
    };
  }
}

export type RealInsightsInput = {
  age: number;
  sexForEquation: 'female' | 'male';
  heightCm: number;
  weightKg: number;
  activityLevel: 'inactive' | 'low_active' | 'active' | 'very_active';
  targetProteinMin?: number | null;
  sodiumMaxMg?: number;
  measurements: Record<string, unknown>[];
  foodLogs: Record<string, unknown>[];
  workoutLogs: Record<string, unknown>[];
};

export function normalizeNutritionGoalType(raw?: string | null): NutritionGoalType {
  if (raw === 'lose' || raw === 'lose_weight') return 'lose';
  if (raw === 'gain' || raw === 'gain_muscle') return 'gain';
  return 'maintain';
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export async function fetchSmartInsights(
  goalType: NutritionGoalType | string = 'lose',
  realData?: RealInsightsInput
): Promise<SmartInsightsResponse> {
  const normalizedGoal = normalizeNutritionGoalType(goalType);
  const profile = realData ? null : readProfile();
  const bodyPayload = realData
    ? {
        age: Math.round(clamp(realData.age, 10, 100)),
        sex_for_equation: realData.sexForEquation,
        height_cm: clamp(realData.heightCm, 100, 230),
        weight_kg: clamp(realData.weightKg, 25, 250),
        activity_level: realData.activityLevel,
        goal_type: normalizedGoal,
        target_protein_min: realData.targetProteinMin ?? null,
        sodium_max_mg: realData.sodiumMaxMg ?? 2000,
        measurements: realData.measurements,
        food_logs: realData.foodLogs,
        workout_logs: realData.workoutLogs,
        feedback_history: [],
      }
    : {
        age: Math.round(clamp(profile!.age, 10, 100)),
        sex_for_equation: profile!.sexForEquation,
        height_cm: clamp(profile!.heightCm, 100, 230),
        weight_kg: clamp(profile!.weightKg, 25, 250),
        activity_level: profile!.activityLevel,
        goal_type: normalizedGoal,
        ...buildClosedLoopPayload(),
      };
  const fallbackWeight = realData ? realData.weightKg : profile!.weightKg;
  const fallbackHeight = realData ? realData.heightCm : profile!.heightCm;
  try {
    const res = await fetch('/api/intelligence/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      persona: mapPersona(data.persona)!,
      warnings: (Array.isArray(data.warnings) ? data.warnings : []).map((w: Record<string, any>) => ({
        id: String(w.id || ''),
        severity: (w.severity || 'info') as SmartWarning['severity'],
        category: (w.category || 'habit') as SmartWarning['category'],
        title: String(w.title || ''),
        message: String(w.message || ''),
        actionLabel: String(w.action_label || 'Xem chi tiết'),
        actionRoute: String(w.action_route || '/tien-do'),
      })),
      adaptive: {
        adaptiveKcalDelta: Number(data.adaptive?.adaptive_kcal_delta ?? 0),
        adaptiveReason: data.adaptive?.adaptive_reason ?? null,
        weightTrendKgPerWeek: Number(data.adaptive?.weight_trend_kg_per_week ?? 0),
        nutritionAdherencePct: data.adaptive?.nutrition_adherence_pct ?? null,
        workoutAdherencePct: data.adaptive?.workout_adherence_pct ?? null,
        adaptationFlags: Array.isArray(data.adaptive?.adaptation_flags) ? data.adaptive.adaptation_flags : [],
      },
      source: 'backend',
    };
  } catch {
    return {
      persona: {
        personaKey: 'balanced_health',
        label: 'Cân bằng sức khỏe',
        summary: 'Ưu tiên ăn uống điều độ, đủ rau xanh chất xơ và vận động đều sức mỗi tuần.',
        strategy: 'Duy trì nhịp ghi chép bữa ăn và buổi tập để hệ thống hiểu thói quen của bạn sát hơn.',
        peerAdherencePct: 82,
        bmi: Math.round((fallbackWeight / Math.pow(fallbackHeight / 100, 2)) * 10) / 10,
      },
      warnings: [
        {
          id: 'local-tip',
          severity: 'info',
          category: 'habit',
          title: 'Tiếp tục duy trì thói quen ghi nhận',
          message: 'Hãy cập nhật bữa ăn và buổi tập thường xuyên để nhận lưu ý sát hơn với cơ thể bạn.',
          actionLabel: 'Ghi nhật ký ăn uống',
          actionRoute: '/nhat-ky/an-uong',
        },
      ],
      adaptive: {
        adaptiveKcalDelta: 0,
        adaptiveReason: null,
        weightTrendKgPerWeek: 0,
        nutritionAdherencePct: null,
        workoutAdherencePct: null,
        adaptationFlags: [],
      },
      source: 'local',
    };
  }
}

export const WHAT_IF_MIN_KG = 30;
export const WHAT_IF_MAX_KG = 250;

export async function runWhatIfSimulation(params: {
  currentWeightKg: number;
  goalType: NutritionGoalType | string;
  targetWeightKg?: number | null;
  calorieDeltaKcal: number;
  workoutsPerWeek: number;
  horizonWeeks: number;
  measurements?: Record<string, unknown>[];
}): Promise<WhatIfResult | null> {
  const currentWeight = Number(params.currentWeightKg);
  if (!Number.isFinite(currentWeight) || currentWeight < WHAT_IF_MIN_KG || currentWeight > WHAT_IF_MAX_KG) {
    return null;
  }
  const hasTarget = params.targetWeightKg != null && String(params.targetWeightKg).trim() !== '';
  const targetWeight = hasTarget ? Number(params.targetWeightKg) : null;
  if (
    targetWeight !== null &&
    (!Number.isFinite(targetWeight) || targetWeight < WHAT_IF_MIN_KG || targetWeight > WHAT_IF_MAX_KG)
  ) {
    return null;
  }
  try {
    const res = await fetch('/api/intelligence/what-if', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        current_weight_kg: currentWeight,
        goal_type: normalizeNutritionGoalType(params.goalType),
        target_weight_kg: targetWeight,
        calorie_delta_kcal: params.calorieDeltaKcal,
        workouts_per_week: params.workoutsPerWeek,
        horizon_weeks: params.horizonWeeks,
        measurements: params.measurements ?? readMeasurements(),
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      currentWeightKg: Number(data.current_weight_kg),
      targetWeightKg: data.target_weight_kg ?? null,
      horizonWeeks: Number(data.horizon_weeks),
      weeklyRateKg: Number(data.weekly_rate_kg),
      finalProjectedWeightKg: Number(data.final_projected_weight_kg),
      totalChangeKg: Number(data.total_change_kg),
      weeksToTarget: data.weeks_to_target ?? null,
      safetyLevel: (data.safety_level || 'safe') as 'safe' | 'caution',
      safetyNote: String(data.safety_note || ''),
      summary: String(data.summary || ''),
      usedHistoricalTrend: Boolean(data.used_historical_trend),
      points: (Array.isArray(data.points) ? data.points : []).map((pt: Record<string, any>) => ({
        week: Number(pt.week),
        label: String(pt.label),
        baselineWeightKg: Number(pt.baseline_weight_kg),
        projectedWeightKg: Number(pt.projected_weight_kg),
      })),
    };
  } catch {
    return null;
  }
}

export async function classifyFeedbackApi(
  comment: string,
  rating: number
): Promise<FeedbackInsight | undefined> {
  try {
    const res = await fetch('/api/intelligence/classify-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment, rating }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      sentiment: (data.sentiment || 'neutral') as FeedbackInsight['sentiment'],
      sentimentLabel: String(data.sentiment_label || 'Trung lập'),
      topic: String(data.topic || 'general_praise'),
      topicLabel: String(data.topic_label || 'Hài lòng chung'),
      confidence: Number(data.confidence ?? 0.7),
      modelVersion: String(data.model_version || 'tfidf-svm-feedback-v1.0'),
      adaptationFlags: Array.isArray(data.adaptation_flags) ? data.adaptation_flags : [],
    };
  } catch {
    return undefined;
  }
}

export async function fetchAdminIntelligenceStatus(): Promise<{
  health: Record<string, any> | null;
  status: IntelligenceStatusResponse | null;
}> {
  try {
    const [healthRes, statusRes] = await Promise.all([
      fetch('/api/health'),
      fetch('/api/intelligence/status'),
    ]);
    return {
      health: healthRes.ok ? await healthRes.json() : null,
      status: statusRes.ok ? await statusRes.json() : null,
    };
  } catch {
    return { health: null, status: null };
  }
}
