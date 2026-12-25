export type DemoUser = {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  locked?: boolean;
  lockReason?: string;
};

export type ActivityLevel = 'inactive' | 'low_active' | 'active' | 'very_active';
export type NutritionGoalType = 'maintain' | 'lose' | 'gain';
export type WorkoutGoalType = 'hypertrophy' | 'strength' | 'fitness';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type EquipmentGroup = 'Full Gym' | 'Garage Gym' | 'At Home' | 'Dumbbell Only';

export type UserProfile = {
  age: number;
  sexForEquation: 'female' | 'male';
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  resistanceTraining: boolean;
  adultHealthyConfirmed: boolean;
  specialConditionExcluded: boolean;
  updatedAt: string;
};

export type BodyMeasurement = {
  id: string;
  weightKg: number | null;
  heightCm: number | null;
  measuredAt: string;
};

export type UserGoal = {
  id: string;
  domain: 'nutrition' | 'workout';
  goalType: string;
  label: string;
  status: 'active' | 'completed' | 'stopped';
  targetWeightKg?: number | null;
  startedAt: string;
  endedAt?: string | null;
};

export type NutritionTargetRange = {
  kcalMin: number;
  kcalMax: number;
  proteinMin: number;
  proteinMax: number;
  carbsMin: number;
  carbsMax: number;
  fatMin: number;
  fatMax: number;
  sodiumMaxMg: number;
  fiberVerifiedMinG: number;
  fruitVegMinG: number;
};

export type PlannedMealItem = {
  itemOrder: number;
  sourceFoodRef: string;
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  sodiumMg: number;
  fiberVerifiedMinG: number;
  fiberTotalKnown: boolean;
  fruitVegVerifiedMinG: number;
};

export type PlannedMeal = {
  mealKey: string;
  role: 'Sáng' | 'Trưa' | 'Tối' | 'Bữa phụ';
  name: string;
  image: string;
  totalGrams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  sodiumMg: number;
  fiberVerifiedMinG: number;
  fiberTotalKnown: boolean;
  items: PlannedMealItem[];
};

export type PlanExplanation = {
  matchScore: number;
  reasons: string[];
  adaptiveNote?: string | null;
};

export type PersonaInsight = {
  personaKey: string;
  label: string;
  summary: string;
  strategy: string;
  peerAdherencePct: number;
  bmi: number;
};

export type SmartWarning = {
  id: string;
  severity: 'high' | 'medium' | 'low' | 'info';
  category: 'habit' | 'nutrition' | 'workout' | 'progress' | 'data';
  title: string;
  message: string;
  actionLabel: string;
  actionRoute: string;
};

export type AdaptiveSummary = {
  adaptiveKcalDelta: number;
  adaptiveReason?: string | null;
  weightTrendKgPerWeek: number;
  nutritionAdherencePct: number;
  workoutAdherencePct: number;
  adaptationFlags: string[];
};

export type MealSubstituteOption = {
  meal: PlannedMeal;
  similarityPct: number;
  deltaKcal: number;
  deltaProtein: number;
  newDayKcal: number;
  newDayProtein: number;
  newDaySodiumMg: number;
  newDayFiberMinG: number;
  passesConstraints: boolean;
  fitReason: string;
};

export type ExerciseSubstituteOption = {
  sourceExerciseRef: string;
  name: string;
  muscle: string;
  sets: number;
  repsText: string;
  prescriptionType: 'reps' | 'duration';
  restSeconds: number;
  intensityNote: string;
  estimatedMinutes: number;
  similarityPct: number;
  fitReason: string;
};

export type WhatIfPoint = {
  week: number;
  label: string;
  baselineWeightKg: number;
  projectedWeightKg: number;
};

export type WhatIfResult = {
  currentWeightKg: number;
  targetWeightKg?: number | null;
  horizonWeeks: number;
  weeklyRateKg: number;
  finalProjectedWeightKg: number;
  totalChangeKg: number;
  weeksToTarget?: number | null;
  safetyLevel: 'safe' | 'caution';
  safetyNote: string;
  summary: string;
  usedHistoricalTrend: boolean;
  points: WhatIfPoint[];
};

export type FeedbackInsight = {
  sentiment: 'positive' | 'neutral' | 'negative';
  sentimentLabel: string;
  topic: string;
  topicLabel: string;
  confidence: number;
  modelVersion: string;
  adaptationFlags: string[];
};

export type NutritionPlanData = {
  date: string;
  targets: NutritionTargetRange;
  meals: PlannedMeal[];
  totalKcal: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalSodiumMg: number;
  totalFiberVerifiedMinG: number;
  allFiberKnown: boolean;
  warnings: string[];
  explanation?: PlanExplanation;
  persona?: PersonaInsight;
};

export type PlannedExercise = {
  exerciseKey: string;
  name: string;
  prescriptionType: 'reps' | 'duration';
  sets: number;
  repsText: string;
  intensityNote: string;
  restSeconds: number;
  weightKg: number | null;
};

export type PlannedSession = {
  sessionKey: string;
  sessionOrder: number;
  dayLabel: string;
  name: string;
  image?: string;
  estimatedDurationMinutes: number;
  exercises: PlannedExercise[];
};

export type WorkoutProgramCandidate = {
  programRef: string;
  name: string;
  goal: WorkoutGoalType;
  level: ExperienceLevel;
  equipment: EquipmentGroup;
  daysPerWeek: number;
  avgExercisesPerSession: number;
  avgSetsPerSession: number;
  estimatedMinutes: number;
  targetRepZonePct: number;
  compoundPct: number;
  equipmentPurityPct: number;
  rankScore: number;
  sessions: PlannedSession[];
};

export type WorkoutPlanData = {
  weekIndex: number;
  periodLabel: string;
  selectedProgram: WorkoutProgramCandidate;
  topCandidates: WorkoutProgramCandidate[];
  explanation?: PlanExplanation;
  persona?: PersonaInsight;
};

export type PlanRecord = {
  planId: string;
  requestId: string;
  domain: 'nutrition' | 'workout';
  periodLabel: string;
  revision: number;
  status: 'preview' | 'applied' | 'replaced' | 'stopped';
  createdAt: string;
  appliedAt?: string;
  stoppedAt?: string;
  processorVersion: string;
  modelVersion: string;
  nutritionPlan?: NutritionPlanData;
  workoutPlan?: WorkoutPlanData;
  feedback?: {
    rating: number;
    comment: string;
    updatedAt: string;
    analysis?: FeedbackInsight;
  };
};

export type RecommendationRequestRecord = {
  requestId: string;
  accountEmail: string;
  domain: 'nutrition' | 'workout';
  createdAt: string;
  executionStatus: 'passed' | 'invalid_input' | 'out_of_scope' | 'infeasible' | 'timeout' | 'error';
  processorVersion: string;
  modelVersion: string;
  summary: string;
  inputSnapshot: Record<string, unknown>;
};

export type FoodLogItem = {
  name: string;
  grams: number;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiberVerifiedMinG: number | null;
  fiberTotalKnown: boolean;
  nutritionSource: 'plan_snapshot' | 'user_custom';
};

export type FoodLogRecord = {
  id: string;
  date: string;
  plannedMealKey?: string;
  mealLabel: string;
  eatenAt: string;
  result: 'logged' | 'skipped';
  isOffPlan: boolean;
  items: FoodLogItem[];
  note?: string;
};

export type WorkoutSetLog = {
  setOrder: number;
  reps: number | null;
  durationSeconds: number | null;
  weightKg: number | null;
  outcome: 'completed' | 'failed';
};

export type WorkoutExerciseLog = {
  name: string;
  result: 'completed' | 'partial' | 'skipped';
  sets: WorkoutSetLog[];
};

export type WorkoutLogRecord = {
  id: string;
  date: string;
  plannedSessionKey?: string;
  sessionName: string;
  result: 'in_progress' | 'completed' | 'partial' | 'skipped';
  recordingMode: 'detailed' | 'quick';
  exercises: WorkoutExerciseLog[];
  note?: string;
  updatedAt: string;
};

export type Exercise = {
  name: string;
  muscle: string;
  equipment: string;
  level: string;
  duration: string;
  description: string;
  icon: string;
};

export type Profile = {
  gender: 'female' | 'male' | 'other';
  age: number;
  height: number;
  weight: number;
  goal: string;
  activity: string;
  sessions: number;
  duration: number;
  place: string;
  equipment: string[];
  diet: string;
  avoid: string;
  meals: number;
};

export const emptyProfile: Profile = {
  gender: 'female',
  age: 28,
  height: 165,
  weight: 62,
  goal: 'maintain',
  activity: 'light',
  sessions: 3,
  duration: 45,
  place: 'home',
  equipment: [],
  diet: 'all',
  avoid: '',
  meals: 3,
};

export type WorkoutDay = {
  day: string;
  focus: string;
  rest: boolean;
  exercises: { name: string; sets: string; reps: string; rest: string }[];
};

export type Meal = {
  id?: string;
  name: string;
  kcal: number;
  grams?: number;
  protein: number;
  carbs: number;
  fat: number;
  image: string;
};

export type MenuDay = {
  day: string;
  meals: { label: string; items: Meal[] }[];
};

export type Plan = {
  bmi: number;
  calories: number;
  macros: { protein: number; carbs: number; fat: number };
  workouts: WorkoutDay[];
  menu: MenuDay[];
  caution?: string;
};
