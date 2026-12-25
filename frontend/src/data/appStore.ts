import { session } from '../api/health';
import type {
  BodyMeasurement,
  DemoUser,
  FeedbackInsight,
  FoodLogRecord,
  NutritionPlanData,
  PlanRecord,
  RecommendationRequestRecord,
  UserGoal,
  UserProfile,
  WorkoutLogRecord,
  WorkoutPlanData,
} from '../types';

const KEYS = {
  user: 'mamkhoe-user',
  accounts: 'mamkhoe-admin-accounts',
  profile: 'mamkhoe-profile-v2',
  measurements: 'mamkhoe-measurements',
  goals: 'mamkhoe-goals',
  requests: 'mamkhoe-requests',
  plans: 'mamkhoe-plans',
  foodLogs: 'mamkhoe-food-logs',
  workoutLogs: 'mamkhoe-workout-logs',
} as const;

const DEFAULT_PROFILE: UserProfile = {
  age: 26,
  sexForEquation: 'female',
  heightCm: 162,
  weightKg: 58,
  activityLevel: 'low_active',
  resistanceTraining: true,
  adultHealthyConfirmed: true,
  specialConditionExcluded: true,
  updatedAt: new Date().toISOString(),
};

const SEED_ACCOUNTS: DemoUser[] = [
  {
    id: 'acc-1',
    name: 'Lưu Văn Gia Bảo',
    email: 'giabao@ptit.edu.vn',
    role: 'user',
    emailVerified: true,
    locked: false,
  },
  {
    id: 'acc-2',
    name: 'Phạm Đình Gia Nguyên',
    email: 'gianguyen@ptit.edu.vn',
    role: 'user',
    emailVerified: true,
    locked: false,
  },
  {
    id: 'acc-admin',
    name: 'Quản trị viên hệ thống',
    email: 'admin@mamkhoe.vn',
    role: 'admin',
    emailVerified: true,
    locked: false,
  },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event('mamkhoe:store'));
}

export function readCurrentUser(): DemoUser | null {
  return session()?.user ?? readJson<DemoUser | null>(KEYS.user, null);
}

export function loginOrRegisterDemoUser(params: {
  name: string;
  email: string;
  role: 'user' | 'admin';
}): DemoUser {
  const normalizedEmail = params.email.trim().toLowerCase();
  const accounts = readAdminAccounts();
  const existing = accounts.find((a) => a.email.toLowerCase() === normalizedEmail);
  if (existing && existing.locked) {
    throw new Error(`Tài khoản đang bị khóa (${existing.lockReason || 'vi phạm chính sách'}).`);
  }

  const user: DemoUser = {
    id: existing?.id || `acc-${Date.now()}`,
    name: params.name.trim() || normalizedEmail.split('@')[0] || 'Người dùng',
    email: normalizedEmail,
    role: params.role,
    emailVerified: true,
    locked: false,
  };

  if (!existing) {
    writeJson(KEYS.accounts, [user, ...accounts]);
  }
  writeJson(KEYS.user, user);
  return user;
}

export function logoutDemoUser(): void {
  localStorage.removeItem(KEYS.user);
  window.dispatchEvent(new Event('mamkhoe:store'));
}

export function readAdminAccounts(): DemoUser[] {
  const list = readJson<DemoUser[] | null>(KEYS.accounts, null);
  if (!list) {
    localStorage.setItem(KEYS.accounts, JSON.stringify(SEED_ACCOUNTS));
    return SEED_ACCOUNTS;
  }
  return list;
}

export function toggleAccountLock(accountId: string, reason?: string): DemoUser[] {
  const next = readAdminAccounts().map((acc) => {
    if (acc.id !== accountId) return acc;
    const locked = !acc.locked;
    return {
      ...acc,
      locked,
      lockReason: locked ? reason?.trim() || 'Tạm khóa bởi quản trị viên' : undefined,
    };
  });
  writeJson(KEYS.accounts, next);
  return next;
}

export function readProfile(): UserProfile {
  return readJson<UserProfile>(KEYS.profile, DEFAULT_PROFILE);
}

export function saveProfile(profile: UserProfile): UserProfile {
  const next = { ...profile, updatedAt: new Date().toISOString() };
  writeJson(KEYS.profile, next);
  return next;
}

export function readMeasurements(): BodyMeasurement[] {
  return readJson<BodyMeasurement[]>(KEYS.measurements, []);
}

export function addMeasurement(entry: Omit<BodyMeasurement, 'id'>): BodyMeasurement[] {
  const next = [{ ...entry, id: `bm-${Date.now()}` }, ...readMeasurements()];
  writeJson(KEYS.measurements, next);
  return next;
}

export function deleteMeasurement(id: string): BodyMeasurement[] {
  const next = readMeasurements().filter((m) => m.id !== id);
  writeJson(KEYS.measurements, next);
  return next;
}

export function readGoals(): UserGoal[] {
  return readJson<UserGoal[]>(KEYS.goals, []);
}

export function getActiveGoal(domain: 'nutrition' | 'workout'): UserGoal | undefined {
  return readGoals().find((g) => g.domain === domain && g.status === 'active');
}

export function setActiveGoal(
  domain: 'nutrition' | 'workout',
  goalType: string,
  label: string,
  targetWeightKg?: number | null
): UserGoal[] {
  const now = new Date().toISOString();
  const current = readGoals().map((g) =>
    g.domain === domain && g.status === 'active'
      ? { ...g, status: 'stopped' as const, endedAt: now }
      : g
  );
  const newGoal: UserGoal = {
    id: `goal-${domain}-${Date.now()}`,
    domain,
    goalType,
    label,
    status: 'active',
    targetWeightKg: targetWeightKg ?? null,
    startedAt: now,
    endedAt: null,
  };
  const next = [newGoal, ...current];
  writeJson(KEYS.goals, next);
  return next;
}

export function finishOrStopGoal(goalId: string, status: 'completed' | 'stopped'): UserGoal[] {
  const now = new Date().toISOString();
  const next = readGoals().map((g) =>
    g.id === goalId ? { ...g, status, endedAt: now } : g
  );
  writeJson(KEYS.goals, next);
  return next;
}

export function readRequests(): RecommendationRequestRecord[] {
  return readJson<RecommendationRequestRecord[]>(KEYS.requests, []);
}

export function appendRequest(req: RecommendationRequestRecord): RecommendationRequestRecord[] {
  const next = [req, ...readRequests()].slice(0, 60);
  writeJson(KEYS.requests, next);
  return next;
}

export function readPlans(): PlanRecord[] {
  return readJson<PlanRecord[]>(KEYS.plans, []);
}

export function getAppliedPlan(domain: 'nutrition' | 'workout'): PlanRecord | undefined {
  return readPlans().find((p) => p.domain === domain && p.status === 'applied');
}

export function createPreviewPlan(params: {
  requestId: string;
  domain: 'nutrition' | 'workout';
  periodLabel: string;
  processorVersion: string;
  modelVersion: string;
  nutritionPlan?: NutritionPlanData;
  workoutPlan?: WorkoutPlanData;
}): PlanRecord {
  const existing = readPlans();
  const maxRev = existing
    .filter((p) => p.domain === params.domain)
    .reduce((max, p) => Math.max(max, p.revision), 0);

  const preview: PlanRecord = {
    planId: `plan-${params.domain}-${Date.now()}`,
    requestId: params.requestId,
    domain: params.domain,
    periodLabel: params.periodLabel,
    revision: maxRev + 1,
    status: 'preview',
    createdAt: new Date().toISOString(),
    processorVersion: params.processorVersion,
    modelVersion: params.modelVersion,
    nutritionPlan: params.nutritionPlan,
    workoutPlan: params.workoutPlan,
  };

  writeJson(KEYS.plans, [preview, ...existing]);
  return preview;
}

export function applyPreviewPlan(planId: string): PlanRecord[] {
  const existing = readPlans();
  const target = existing.find((p) => p.planId === planId);
  if (!target) return existing;

  const now = new Date().toISOString();
  const next = existing.map((p) => {
    if (p.planId === planId) {
      return { ...p, status: 'applied' as const, appliedAt: now };
    }
    if (p.domain === target.domain && p.status === 'applied') {
      return { ...p, status: 'replaced' as const };
    }
    return p;
  });

  writeJson(KEYS.plans, next);
  return next;
}

export function stopPlan(planId: string): PlanRecord[] {
  const now = new Date().toISOString();
  const next = readPlans().map((p) =>
    p.planId === planId ? { ...p, status: 'stopped' as const, stoppedAt: now } : p
  );
  writeJson(KEYS.plans, next);
  return next;
}

export function savePlanFeedback(
  planId: string,
  rating: number,
  comment: string,
  analysis?: FeedbackInsight
): PlanRecord[] {
  const now = new Date().toISOString();
  const next = readPlans().map((p) =>
    p.planId === planId
      ? {
          ...p,
          feedback: {
            rating,
            comment: comment.trim(),
            updatedAt: now,
            ...(analysis ? { analysis } : {}),
          },
        }
      : p
  );
  writeJson(KEYS.plans, next);
  return next;
}

export function readFoodLogs(): FoodLogRecord[] {
  return readJson<FoodLogRecord[]>(KEYS.foodLogs, []);
}

export function saveFoodLog(entry: Omit<FoodLogRecord, 'id'>): FoodLogRecord[] {
  const existing = readFoodLogs();
  // Enforce max 1 active log per plannedMealKey on the same date
  const filtered = entry.plannedMealKey
    ? existing.filter(
        (l) => !(l.date === entry.date && l.plannedMealKey === entry.plannedMealKey)
      )
    : existing;
  const next = [{ ...entry, id: `fl-${Date.now()}` }, ...filtered];
  writeJson(KEYS.foodLogs, next);
  return next;
}

export function deleteFoodLog(id: string): FoodLogRecord[] {
  const next = readFoodLogs().filter((l) => l.id !== id);
  writeJson(KEYS.foodLogs, next);
  return next;
}

function workoutLogKey() {
  const id = session()?.user.id;
  return id ? KEYS.workoutLogs + ':' + id : KEYS.workoutLogs;
}

export function readWorkoutLogs(): WorkoutLogRecord[] {
  return readJson<WorkoutLogRecord[]>(workoutLogKey(), []);
}

export function saveWorkoutLog(entry: Omit<WorkoutLogRecord, 'id' | 'updatedAt'>): WorkoutLogRecord[] {
  const existing = readWorkoutLogs();
  const filtered = entry.plannedSessionKey
    ? existing.filter(
        (l) => !(l.date === entry.date && l.plannedSessionKey === entry.plannedSessionKey)
      )
    : existing;
  const next = [
    { ...entry, id: `wl-${Date.now()}`, updatedAt: new Date().toISOString() },
    ...filtered,
  ];
  writeJson(workoutLogKey(), next);
  return next;
}

export function deleteWorkoutLog(id: string): WorkoutLogRecord[] {
  const next = readWorkoutLogs().filter((l) => l.id !== id);
  writeJson(workoutLogKey(), next);
  return next;
}
