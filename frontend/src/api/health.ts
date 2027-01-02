import type { DemoUser } from '../types';

const key = 'mamkhoe-health-session';
const base = import.meta.env.VITE_HEALTH_API || '/api';
type Session = { token: string; user: DemoUser };
export function session(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
export function updateSessionUser(patch: Partial<DemoUser>) {
  const current = session();
  if (!current) return;
  publish({ ...current, user: { ...current.user, ...patch } });
}
function publish(value?: Session) {
  if (value) sessionStorage.setItem(key, JSON.stringify(value));
  else sessionStorage.removeItem(key);
  window.dispatchEvent(new Event('mamkhoe:store'));
}

export class EmailNotVerifiedError extends Error {}

export class OtpLimitError extends Error {
  constructor(message: string, readonly resendAfter: number, readonly locked: boolean) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  optional = false,
  timeoutMs = path.startsWith('/recommendations/nutrition') ? 120000 : 30000,
  headers: Record<string, string> = {},
): Promise<T> {
  const token = session()?.token;
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': body instanceof File ? body.type : 'application/json',
      ...headers,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body instanceof File ? body : body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => {
    throw new Error('Không kết nối được máy chủ. Vui lòng thử lại.');
  });
  if (optional && response.status === 404) return null as T;
  if (response.status === 413) throw new Error('Tệp quá lớn. Dung lượng tối đa là 5 MB.');
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401 && token && session()?.token === token) publish();
    const detail = data?.detail;
    if (path === '/auth/login' && detail?.code === 'EMAIL_NOT_VERIFIED') {
      throw new EmailNotVerifiedError(detail.message);
    }
    if (path.startsWith('/auth/') && response.status === 429 &&
        (detail?.code === 'OTP_LOCKED' || detail?.code === 'OTP_SEND_LIMIT')) {
      throw new OtpLimitError(detail.message, detail.resend_after_seconds, detail.code === 'OTP_LOCKED');
    }
    const messages: Record<string, string> = {
      OUT_OF_SCOPE_AGE: 'Tính năng này dành cho người từ đủ 19 tuổi.',
      MEASUREMENT_CONFIRMATION_REQUIRED: 'Vui lòng xác nhận lại chiều cao và cân nặng.',
      UNSUPPORTED_WORKOUT_GOAL: 'Hãy chọn mục tiêu tập luyện.',
    };
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as {
        type?: string;
        loc?: (string | number)[];
        msg?: string;
        ctx?: { ge?: number; le?: number };
      };
      const fieldMap: Record<string, string> = {
        target_weight_kg: 'Cân nặng đích',
        starting_weight_kg: 'Cân nặng ban đầu',
        weight_kg: 'Cân nặng',
        height_cm: 'Chiều cao',
        date_of_birth: 'Ngày sinh',
        goal_type: 'Loại mục tiêu',
      };
      const rawField = Array.isArray(first.loc)
        ? String(first.loc[first.loc.length - 1] ?? '')
        : '';
      const fieldLabel = fieldMap[rawField] || rawField || 'Giá trị';
      if (first.type === 'greater_than_equal' && first.ctx?.ge !== undefined) {
        throw new Error(`${fieldLabel} phải từ ${first.ctx.ge} trở lên.`);
      }
      if (first.type === 'less_than_equal' && first.ctx?.le !== undefined) {
        throw new Error(`${fieldLabel} phải nhỏ hơn hoặc bằng ${first.ctx.le}.`);
      }
      throw new Error(first.msg || 'Dữ liệu không hợp lệ. Hãy kiểm tra lại biểu mẫu.');
    }
    if (detail?.code === 'INVALID_PROFILE' && detail?.field === 'resistance_training')
      throw new Error('Vui lòng chọn Có hoặc Không ở mục Tập kháng lực.');
    if (response.status === 503 || response.status >= 500)
      throw new Error(typeof detail === 'string' ? detail : 'Máy chủ chưa sẵn sàng. Hãy thử lại sau.');
    throw new Error(
      typeof detail === 'string'
        ? detail
        : messages[detail?.code] || 'Dữ liệu không hợp lệ. Hãy kiểm tra lại biểu mẫu.',
    );
  }
  return data;
}

export async function signIn(email: string, password: string) {
  const { token, account } = await api<{
    token: string;
    account: {
      account_id: number;
      display_name: string;
      email: string;
      role: DemoUser['role'];
      email_verified: boolean;
    };
  }>('/auth/login', 'POST', { email, password });
  publish({
    token,
    user: {
      id: String(account.account_id),
      name: account.display_name,
      email: account.email,
      role: account.role,
      emailVerified: account.email_verified,
    },
  });
}

export function signOut() {
  if (session()) void api('/auth/logout', 'POST').catch(() => {});
  publish();
}

export type Summary = {
  plan_id: number;
  period_start: string;
  period_end: string;
  status: 'preview' | 'applied' | 'stopped' | 'replaced';
  row_version: number;
  revision: number;
};

export type ExerciseRating = {
  outcome: 'completed' | 'partial' | 'skipped' | null;
  rating: number | null;
  fatigue: number | null;
  difficulty: number | null;
  would_repeat: boolean | null;
  skip_reason: string | null;
  comment: string | null;
};

export type WeekValidationSnapshot = {
  program?: {
    weeks: number;
    goal: string;
    continuing: boolean;
    base_plan_id: number | null;
    base_goal_id: number | null;
    base_goal: string | null;
    settings?: Workout;
  };
  model_version?: string;
  uses_feedback_history?: boolean;
  adaptation_mode?: 'cold_start' | 'personalized_with_feedback';
  feedback_history_sessions?: number;
  feedback_history_rows?: number;
  decay_rate?: number;
  unavailable_preferences?: string[];
  limitations?: string[];
};

export type Week = Summary & {
  goal_id?: number | null;
  program_week_index?: number | null;
  workout_progress?: { total: number; completed: number; week_completed: number; goal_status: string };
  feedback?: { rating: number; comment: string | null } | null;
  validation_snapshot?: WeekValidationSnapshot | null;
  sessions: {
    session_key: string;
    scheduled_date: string;
    session_name: string;
    estimated_duration_minutes: number;
    exercises: {
      planned_exercise_id: number;
      source_exercise_ref?: string | null;
      feedback?: ExerciseRating | null;
      exercise_name: string;
      sets: number;
      prescription_type: 'reps' | 'duration';
      duration_seconds: number;
      reps_min: number;
      reps_max: number;
      rest_seconds: number;
      detail_snapshot?: {
        description_display?: { status: string; text: string };
        equipment?: string;
        equipment_vi?: string;
        body_group?: string;
        body_group_vi?: string;
        body_part?: string;
        body_part_vi?: string;
        exercise_type?: string;
        exercise_type_vi?: string;
        ranking_score?: number;
      };
    }[];
  }[];
};

export type Workout = {
  experience_level: string;
  days_per_week: number;
  minutes_per_session: number;
  available_equipment: string[];
  injuries: string[];
  preferred_body_groups: string[];
  preferred_equipment: string[];
};

export type Bundle = {
  profile: {
    date_of_birth: string;
    sex_for_equation: string;
    activity_level: string;
    resistance_training?: boolean | null;
    training_consent: boolean;
    row_version: number;
  } | null;
  goals: {
    goal_id: number;
    domain: string;
    status: string;
    goal_type: string;
    starting_weight_kg?: number | null;
    target_weight_kg?: number | null;
    target_date?: string | null;
    started_at?: string;
    ended_at?: string | null;
    note?: string | null;
    row_version?: number;
  }[];
  measurements: {
    measurement_id: number;
    height_cm: number | null;
    weight_kg: number | null;
    measurements_confirmed: boolean | null;
    measured_at: string;
    created_at?: string;
  }[];
};

export type RemoteFoodLogItem = {
  food_log_item_id?: number;
  item_order?: number;
  planned_meal_item_id?: number | null;
  source_food_ref?: string | null;
  food_name: string;
  quantity?: number;
  unit_label?: string;
  grams_per_unit?: number | null;
  quantity_g: number;
  energy_kcal: number | null;
  protein_g: number | null;
  carbohydrate_g: number | null;
  fat_g: number | null;
  sodium_mg?: number | null;
  fiber_total_g?: number | null;
  fiber_verified_min_g?: number | null;
  fruit_veg_verified_min_g?: number | null;
  nutrition_source?: 'plan_snapshot' | 'catalog' | 'user_custom';
};

export type MealReview = {
  rating: number | null;
  portion_rating: 'small' | 'enough' | 'large' | null;
  reject_reason: string | null;
  comment: string | null;
};

export type RemoteFoodLog = {
  food_log_id: number;
  account_id: number;
  planned_meal_id?: number | null;
  planned_meal_key?: string | null;
  eaten_date: string;
  eaten_at: string;
  result: 'logged' | 'skipped';
  note?: string | null;
  items: RemoteFoodLogItem[];
  review_meal_id?: number | null;
  review_rating?: MealReview['rating'];
  review_portion?: MealReview['portion_rating'];
  review_reason?: MealReview['reject_reason'];
  review_comment?: MealReview['comment'];
};

export type RemoteFoodSummary = {
  energy_kcal: number;
  protein_g: number;
  carbohydrate_g: number;
  fat_g: number;
  sodium_mg: number;
  fiber_verified_min_g: number;
  has_unknown_nutrition: boolean;
  all_fiber_known: boolean;
};

export type RemoteFoodLogsResponse = {
  summary: RemoteFoodSummary;
  logs: RemoteFoodLog[];
};

export type RemoteWorkoutSet = {
  workout_set_id?: number;
  set_order: number;
  set_type?: string;
  outcome: 'completed' | 'failed' | 'skipped';
  reps: number | null;
  duration_seconds: number | null;
  weight_kg: number | null;
};

export type RemoteWorkoutExercise = {
  workout_exercise_id?: number;
  planned_exercise_id?: number | null;
  exercise_order?: number;
  source_exercise_ref?: string | null;
  exercise_name: string;
  prescription_type: 'reps' | 'duration';
  result: 'completed' | 'partial' | 'skipped';
  note?: string | null;
  sets: RemoteWorkoutSet[];
};

export type RemoteWorkoutLog = {
  workout_log_id: number;
  account_id: number;
  planned_session_id?: number | null;
  planned_session_key?: string | null;
  workout_date: string;
  result: 'in_progress' | 'completed' | 'partial' | 'skipped';
  recording_mode: 'detailed' | 'quick';
  actual_duration_seconds?: number | null;
  note?: string | null;
  row_version?: number;
  exercises: RemoteWorkoutExercise[];
};

export type RetrainReport = {
  status: 'retrained' | 'insufficient_feedback';
  message?: string;
  trained_at_utc?: string;
  previous_model_version?: string;
  candidate_model_version?: string;
  candidate_model_dir?: string;
  active_model_version?: string;
  activated?: boolean;
  quality_gate_passed?: boolean;
  activation_blockers?: string[];
  eval_scope?: string;
  received_rows?: number;
  informative_queries?: number;
  operational_data?: {
    received_rows: number;
    used_training_rows: number;
    held_out_users?: number;
    unique_users: number;
    informative_queries: number;
    decay_rate: number;
    sample_decay: number;
  };
  metrics?: {
    cold_start_before_ndcg5: number;
    cold_start_after_ndcg5: number;
    cold_start_after_ndcg10: number;
    operational_rule_ndcg5: number;
    operational_before_ai_ndcg5: number;
    operational_after_ai_ndcg5: number;
    operational_gain_vs_rule: number;
    operational_gain_vs_before: number;
  };
};

export type AdminAiStatus = {
  service_base_url: string;
  operational_feedback: {
    total_workout_feedback_rows: number;
    consented_eligible_rows: number;
    consented_users: number;
    consented_sessions: number;
  };
  active_model: {
    model_version: string;
    model_dir: string;
    feature_count: number;
    uses_feedback_history: boolean;
    default_decay_rate: number;
    catalog_size: number;
    data_source?: string;
    catalog_drift?: {
      catalog_changed: boolean;
      zero_shot_supported: boolean;
    };
  };
  reports: {
    offline_metrics?: {
      test_queries: number;
      metrics: Record<string, { 'ndcg@5': number; 'ndcg@10': number }>;
    } | null;
    scenario_summary?: {
      profile_count: number;
      status_counts: Record<string, number>;
      violation_counts: Record<string, number>;
      selected_catalog_exercises: number;
      catalog_size: number;
      swap_availability?: { availability_rate: number };
    } | null;
    feedback_loop?: {
      operational_users: number;
      rounds: number;
      total_logged_interactions: number;
      round_progression: {
        round: number;
        active_feedback_model: string;
        rule_based: { 'ndcg@5': number; completion_rate: number };
        static_cold_start_ai: { 'ndcg@5': number; completion_rate: number };
        feedback_loop_ai: {
          'ndcg@5': number;
          completion_rate: number;
          mean_satisfaction: number;
          back_to_back_repeat_rate: number;
        };
      }[];
      cold_start_retention: {
        'static_v2_ndcg@5': number;
        'feedback_v3_ndcg@5': number;
      };
    } | null;
    drift?: {
      scenario_1_environment_drift: {
        post_drift_home: { 'rule_ndcg@5': number; 'ai_v3_ndcg@5': number; equipment_violations: number };
      };
      scenario_2_body_state_and_injury_drift: {
        bmi_and_goal_shift: {
          post_healthy_bmi_muscle_gain: { 'rule_ndcg@5': number; 'ai_v3_ndcg@5': number };
        };
        sudden_injury: {
          knee: { 'rule_ndcg@5': number; 'ai_v3_ndcg@5': number; contraindicated_part_violations: number };
          lower_back: { 'rule_ndcg@5': number; 'ai_v3_ndcg@5': number; contraindicated_part_violations: number };
        };
      };
      scenario_3_concept_drift_time_decay: {
        recovery_summary: {
          'time_decay_ndcg@5_shock': number;
          'time_decay_ndcg@5_final': number;
          time_decay_recovery_gain: number;
          'time_decay_vs_rule_final_ndcg@5': number;
        };
      };
      scenario_4_catalog_drift_zero_shot: {
        new_unseen_exercises_added: number;
        'rule_ndcg@5': number;
        'ai_v3_zero_shot_ndcg@5': number;
        zero_shot_errors: number;
      };
    } | null;
    live_retrain_history?: RetrainReport[];
  };
};

export type AdminAccountRow = {
  account_id: number;
  display_name: string;
  email: string;
  role: 'user' | 'admin';
  email_verified_at?: string | null;
  locked_at: string | null;
  lock_reason: string | null;
  created_at?: string;
  training_consent?: boolean;
  plans_count?: number;
  requests_count?: number;
};

export type AdminPlanRow = {
  plan_id: number;
  account_id: number;
  account_email: string;
  account_name: string;
  domain: 'nutrition' | 'workout';
  status: 'preview' | 'applied' | 'stopped' | 'replaced';
  is_current: boolean;
  revision: number;
  period_start: string;
  period_end: string;
  applied_at: string | null;
  stopped_at: string | null;
  created_at: string;
  meal_count: number;
  session_count: number;
};

export type AdminFeedbackRow = {
  kind: 'plan' | 'exercise' | 'meal';
  feedback_id: number;
  account_id: number;
  account_email: string;
  account_name: string;
  plan_id: number;
  domain: 'nutrition' | 'workout';
  item_name: string;
  rating: number | null;
  comment: string | null;
  outcome: string | null;
  reject_reason?: string | null;
  comment_hidden?: boolean;
  excluded_from_learning?: boolean;
  test_account?: boolean;
  created_at: string;
  analysis?: {
    sentiment: 'positive' | 'neutral' | 'negative';
    sentiment_label: string;
    topic?: string;
    topic_label: string;
    confidence: number | null;
  };
};

export type AdminFeedbackResponse = {
  summary: {
    total: number;
    positive: number;
    neutral: number;
    negative: number;
    avg_rating: number | null;
  };
  items: AdminFeedbackRow[];
};

export type AdminServiceHealth = {
  name: string;
  status: 'online' | 'offline' | 'not_configured';
  url?: string;
  database?: string;
  modules?: number;
  error?: string;
  detail?: Record<string, unknown>;
};

export type AdminOverviewResponse = {
  counts: {
    accounts: { total: number; active: number; locked: number; admins: number; verified: number; consented: number };
    requests: {
      total: number;
      nutrition: number;
      workout: number;
      passed: number;
      out_of_scope: number;
      infeasible: number;
      failed: number;
      pass_rate_pct: number;
    };
    plans: { total: number; applied: number; applied_nutrition: number; applied_workout: number; preview: number };
    logs: { food_logs: number; workout_logs: number; total: number };
    goals?: { total: number; active: number };
    measurements?: { total: number };
    feedbacks: { plan: number; exercise: number; meal: number; total: number; avg_rating: number | null };
    daily_requests: { day: string; domain: 'nutrition' | 'workout'; count: number }[];
  };
  workout_consent: {
    total_workout_feedback_rows: number;
    consented_eligible_rows: number;
    consented_users: number;
    consented_sessions: number;
  };
  services: {
    mysql: AdminServiceHealth;
    nutrition_ai: AdminServiceHealth;
    workout_ai: AdminServiceHealth;
    intelligence_engine: AdminServiceHealth;
    smtp?: AdminServiceHealth;
  };
};

export type AdminRequestRow = {
  request_id: string;
  account_email: string;
  domain: 'nutrition' | 'workout';
  execution_status: string;
  result_code: string;
  processor_version: string;
  model_version: string;
  error_message: string | null;
  input_snapshot?: unknown;
  created_at: string;
};

export type SwapAlternative = {
  exercise_key: string;
  exercise_order: number;
  source_exercise_ref: string;
  exercise_name: string;
  prescription_type: 'reps' | 'duration';
  sets: number;
  reps_min: number | null;
  reps_max: number | null;
  duration_seconds: number | null;
  rest_seconds: number;
  detail_snapshot?: {
    equipment?: string;
    equipment_vi?: string;
    body_group?: string;
    body_group_vi?: string;
    body_part?: string;
    body_part_vi?: string;
    exercise_type?: string;
    exercise_type_vi?: string;
    ranking_score?: number;
    in_other_week_day?: boolean;
    swap_rank?: number;
  };
};

export type SwapOptionsResponse = {
  planned_exercise_id: number;
  current_exercise_name: string;
  current_exercise_ref: string;
  body_group?: string;
  body_group_vi?: string;
  model_version?: string;
  status: 'swapped' | 'no_alternative' | 'invalid_choice';
  alternatives: SwapAlternative[];
  total_eligible: number;
  error_message?: string | null;
};

export type SwapExerciseResponse = {
  swapped_from: string;
  swapped_to: string;
  model_version?: string;
  cycled_reset?: boolean;
  plan: Week;
};

export const listWeeks = () => api<Summary[]>('/plans?domain=workout');
export const getWeek = (id: number) => api<Week>('/plans/' + id);

export const getFoodLogs = (eatenDate?: string) =>
  api<RemoteFoodLogsResponse>(eatenDate ? `/food-logs?eaten_date=${encodeURIComponent(eatenDate)}` : '/food-logs');
export const createFoodLog = (body: {
  planned_meal_id?: number | null;
  planned_meal_key?: string | null;
  eaten_date: string;
  eaten_at?: string;
  result: 'logged' | 'skipped';
  note?: string | null;
  items: RemoteFoodLogItem[];
  replace_food_log_ids?: number[];
  extra_for_log_ids?: number[];
}) => api<RemoteFoodLogsResponse & { food_log_id: number }>('/food-logs', 'POST', body);
export const deleteFoodLogBatch = (date: string, ids: number[], clearDay: boolean) =>
  api<{ withdrawn: number }>('/food-logs/batch-delete', 'POST', {
    eaten_date: date, food_log_ids: ids, clear_day: clearDay,
  });
export const deleteRemoteFoodLog = (foodLogId: number, date: string) =>
  api<{ withdrawn: boolean; food_log_id: number }>(`/food-logs/${foodLogId}?eaten_date=${encodeURIComponent(date)}`, 'DELETE');

export class WorkoutLogApiError extends Error {
  status: number;
  code?: string;
  reason?: string;

  constructor(message: string, status: number, code?: string, reason?: string) {
    super(message);
    this.name = 'WorkoutLogApiError';
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

export const getWorkoutLogs = (params?: { workoutDate?: string; plannedSessionKey?: string }) => {
  const qs = new URLSearchParams();
  if (params?.workoutDate) qs.set('workout_date', params.workoutDate);
  if (params?.plannedSessionKey) qs.set('planned_session_key', params.plannedSessionKey);
  const query = qs.toString();
  return api<RemoteWorkoutLog[]>(query ? `/workout-logs?${query}` : '/workout-logs');
};
export const createWorkoutLog = async (body: {
  planned_session_id?: number | null;
  planned_session_key?: string | null;
  workout_date: string;
  result: 'in_progress' | 'completed' | 'partial' | 'skipped';
  recording_mode: 'detailed' | 'quick';
  actual_duration_seconds?: number | null;
  note?: string | null;
  exercises: RemoteWorkoutExercise[];
  on_existing_detailed?: 'reject' | 'update_status';
  write_mode?: 'upsert' | 'create_only' | 'update_existing';
  expected_workout_log_id?: number | null;
  expected_row_version?: number | null;
}): Promise<{
  workout_log_id: number;
  logs: RemoteWorkoutLog[];
  day_logs?: RemoteWorkoutLog[];
  preserved_detailed?: boolean;
}> => {
  const token = session()?.token;
  const response = await fetch(base + '/workout-logs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  }).catch(() => {
    throw new WorkoutLogApiError('Không kết nối được máy chủ. Vui lòng thử lại.', 0);
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401 && token && session()?.token === token) publish();
    const detail = data?.detail;
    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      throw new WorkoutLogApiError(
        String(detail.message || 'Xung đột dữ liệu buổi tập. Vui lòng tải bản mới để đối chiếu.'),
        response.status,
        typeof detail.code === 'string' ? detail.code : undefined,
        typeof detail.reason === 'string' ? detail.reason : undefined,
      );
    }
    const msg =
      typeof detail === 'string'
        ? detail
        : response.status >= 500
          ? 'Máy chủ chưa sẵn sàng. Hãy thử lại sau.'
          : 'Không lưu được nhật ký buổi tập. Vui lòng thử lại.';
    throw new WorkoutLogApiError(msg, response.status);
  }
  return data;
};
export const deleteRemoteWorkoutLog = (workoutLogId: number) =>
  api<{ withdrawn: boolean; workout_log_id: number }>(`/workout-logs/${workoutLogId}`, 'DELETE');

export const createRemoteMeasurement = (body: {
  weight_kg?: number | null;
  height_cm?: number | null;
  measured_at?: string;
  measurements_confirmed?: boolean | null;
}) => api<{ measurement: Bundle['measurements'][number]; measurements: Bundle['measurements'] }>('/measurements', 'POST', body);
export const deleteRemoteMeasurement = (measurementId: number) =>
  api<{ deleted: boolean; measurement_id: number }>(`/measurements/${measurementId}`, 'DELETE');

export const createRemoteGoal = (body: {
  domain: 'nutrition' | 'workout';
  goal_type: string;
  starting_weight_kg?: number | null;
  target_weight_kg?: number | null;
  target_date?: string | null;
  note?: string | null;
}) => api<Bundle['goals'][number]>('/goals', 'POST', body);
export const updateRemoteGoalStatus = (
  goalId: number,
  status: 'completed' | 'stopped',
  expected_row_version?: number,
) => api<Bundle['goals'][number]>(`/goals/${goalId}`, 'PATCH', { status, expected_row_version });
export const getExerciseSwapOptions = (planId: number, plannedExerciseId: number) =>
  api<SwapOptionsResponse>(`/plans/${planId}/exercises/${plannedExerciseId}/swap-options`);
export const swapPlanExercise = (
  planId: number,
  plannedExerciseId: number,
  body: { replacement_exercise_id?: string; exclude_exercise_ids?: string[]; expected_row_version?: number },
) => api<SwapExerciseResponse>(`/plans/${planId}/exercises/${plannedExerciseId}/swap`, 'POST', body);
export const getAdminAiStatus = () => api<AdminAiStatus>('/admin/ai/status');
export const retrainWorkoutAi = (body: { decay_rate: number; sample_decay: number; activate: boolean }) =>
  api<RetrainReport>('/admin/ai/retrain', 'POST', body, false, 125000);
export const reloadWorkoutCatalog = () =>
  api<{ status: string; model_version: string; catalog_size: number }>('/admin/ai/reload', 'POST');
export const rollbackWorkoutAi = (model_dir = 'models/v3_feedback') =>
  api<{ status: string; model_version: string; model_dir: string }>('/admin/ai/rollback', 'POST', {
    model_dir,
  });
function toQuery(params: Record<string, string | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, v);
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export type AdminGoalRow = {
  goal_id: number;
  account_id: number;
  account_email: string;
  account_name: string;
  domain: 'nutrition' | 'workout';
  goal_type: string;
  status: 'active' | 'completed' | 'stopped';
  starting_weight_kg: number | null;
  target_weight_kg: number | null;
  target_date: string | null;
  started_at: string;
  ended_at: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminMeasurementRow = {
  measurement_id: number;
  account_id: number;
  account_email: string;
  account_name: string;
  weight_kg: number | null;
  height_cm: number | null;
  measured_at: string;
  measurements_confirmed: boolean | null;
  created_at: string;
};

export type AdminPlanDetail = {
  plan_id: number;
  account_id: number;
  account_email: string;
  account_name: string;
  domain: 'nutrition' | 'workout';
  status: 'preview' | 'applied' | 'stopped' | 'replaced';
  revision: number;
  period_start: string;
  period_end: string;
  meals?: {
    planned_meal_id: number;
    meal_role: string;
    meal_name: string;
    items?: { food_name: string; quantity_g: number; energy_kcal: number | null }[];
  }[];
  sessions?: {
    planned_session_id: number;
    session_name: string;
    scheduled_date: string | null;
    estimated_duration_minutes: number | null;
    exercises?: {
      exercise_name: string;
      sets: number;
      reps_min: number | null;
      reps_max: number | null;
      duration_seconds: number | null;
      prescription_type: string;
    }[];
  }[];
};

export const getAdminOverview = () => api<AdminOverviewResponse>('/admin/overview');
export const getAdminAccounts = (params: { search?: string; role?: string; locked?: string } = {}) =>
  api<AdminAccountRow[]>('/admin/accounts' + toQuery(params));
export const createAdminAccount = (body: {
  display_name: string;
  email: string;
  password: string;
  role: 'user' | 'admin';
  email_verified: boolean;
}) => api<{ account_id: number; display_name: string; email: string; role: 'user' | 'admin'; email_verified: boolean }>('/admin/accounts', 'POST', body);
export const updateAdminAccount = (
  accountId: number,
  body: {
    display_name: string;
    email?: string;
    role: 'user' | 'admin';
    email_verified?: boolean;
    new_password?: string;
  },
) =>
  api<{ account_id: number; display_name: string; email: string; role: 'user' | 'admin'; email_verified: boolean }>(
    `/admin/accounts/${accountId}`,
    'PUT',
    body,
  );
export const deleteAdminAccount = (accountId: number) =>
  api<{ deleted: boolean; account_id: number }>(`/admin/accounts/${accountId}`, 'DELETE');
export const setAdminAccountLock = (accountId: number, locked: boolean, lock_reason?: string) =>
  api('/admin/accounts/' + accountId + '/lock', 'PATCH', { locked, lock_reason });
export const setAdminAccountRole = (accountId: number, role: 'user' | 'admin') =>
  api<{ account_id: number; email: string; role: 'user' | 'admin' }>(`/admin/accounts/${accountId}/role`, 'PATCH', {
    role,
  });
export const verifyAdminAccount = (accountId: number) =>
  api<{ account_id: number; email: string; email_verified: boolean }>(`/admin/accounts/${accountId}/verify`, 'POST');

export const getAdminGoals = (params: { domain?: string; status?: string; search?: string } = {}) =>
  api<AdminGoalRow[]>('/admin/goals' + toQuery(params));
export const createAdminGoal = (body: {
  account_id: number;
  domain: 'nutrition' | 'workout';
  goal_type: string;
  status: 'active' | 'completed' | 'stopped';
  starting_weight_kg?: number | null;
  target_weight_kg?: number | null;
  target_date?: string | null;
  note?: string | null;
}) => api<AdminGoalRow>('/admin/goals', 'POST', body);
export const updateAdminGoal = (
  goalId: number,
  body: {
    domain: 'nutrition' | 'workout';
    goal_type: string;
    status: 'active' | 'completed' | 'stopped';
    starting_weight_kg?: number | null;
    target_weight_kg?: number | null;
    target_date?: string | null;
    note?: string | null;
  },
) => api<AdminGoalRow>(`/admin/goals/${goalId}`, 'PUT', body);
export const deleteAdminGoal = (goalId: number) =>
  api<{ deleted: boolean; goal_id: number }>(`/admin/goals/${goalId}`, 'DELETE');

export const getAdminMeasurements = (params: { confirmed?: string; search?: string } = {}) =>
  api<AdminMeasurementRow[]>('/admin/measurements' + toQuery(params));
export const createAdminMeasurement = (body: {
  account_id: number;
  weight_kg?: number | null;
  height_cm?: number | null;
  measured_at?: string | null;
  measurements_confirmed: boolean;
}) => api<AdminMeasurementRow>('/admin/measurements', 'POST', body);
export const updateAdminMeasurement = (
  measurementId: number,
  body: {
    weight_kg?: number | null;
    height_cm?: number | null;
    measured_at?: string | null;
    measurements_confirmed?: boolean;
  },
) => api<AdminMeasurementRow>(`/admin/measurements/${measurementId}`, 'PUT', body);
export const deleteAdminMeasurement = (measurementId: number) =>
  api<{ deleted: boolean; measurement_id: number }>(`/admin/measurements/${measurementId}`, 'DELETE');

export const getAdminPlans = (params: { domain?: string; status?: string; search?: string } = {}) =>
  api<AdminPlanRow[]>('/admin/plans' + toQuery(params));
export const getAdminPlanDetail = (planId: number) =>
  api<AdminPlanDetail>(`/admin/plans/${planId}`);
export const updateAdminPlan = (
  planId: number,
  body: {
    status: 'preview' | 'applied' | 'stopped' | 'replaced';
    period_start?: string | null;
    period_end?: string | null;
  },
) => api<{ plan_id: number; status: string; is_current: boolean }>(`/admin/plans/${planId}`, 'PUT', body);
export const stopAdminPlan = (planId: number) =>
  api<{ plan_id: number; status: string; is_current: boolean }>(`/admin/plans/${planId}/stop`, 'POST');
export const deleteAdminPlan = (planId: number) =>
  api<{ deleted: boolean; plan_id: number }>(`/admin/plans/${planId}`, 'DELETE');

export const getAdminFeedbacks = (params: { kind?: string; sentiment?: string; search?: string; rating?: string } = {}) =>
  api<AdminFeedbackResponse>('/admin/feedbacks' + toQuery(params));
export const createAdminFeedback = (body: {
  account_id: number;
  plan_id: number;
  rating: number;
  comment?: string | null;
}) => api('/admin/feedbacks', 'POST', body);
export const updateAdminFeedback = (
  kind: 'plan' | 'exercise' | 'meal',
  feedbackId: number,
  body: { rating?: number; comment?: string | null; outcome?: string | null },
) => api<{ updated: boolean }>(`/admin/feedbacks/${kind}/${feedbackId}`, 'PUT', body);
export const moderateAdminMealFeedback = (
  feedbackId: number, flag: 'comment_hidden' | 'excluded_from_learning', value: boolean,
) => api<{ updated: boolean }>(`/admin/feedbacks/meal/${feedbackId}/moderation`, 'PUT', { flag, value });
export const deleteAdminFeedback = (kind: 'plan' | 'exercise' | 'meal', feedbackId: number) =>
  api<{ deleted: boolean }>(`/admin/feedbacks/${kind}/${feedbackId}`, 'DELETE');

export const getAdminRequests = (params: { domain?: string; execution_status?: string; search?: string } = {}) =>
  api<AdminRequestRow[]>('/admin/requests' + toQuery(params));
export const getAdminNutritionAiStatus = () => api<{
  service: {
    status: 'online' | 'offline' | 'not_configured';
    detail?: { processor_version?: string; model_version?: string; catalog_size?: number };
  };
  requests: { accounts: Record<string, number>; test_accounts: Record<string, number> };
  stats_processor_version: string;
}>('/admin/ai/nutrition/status');
export const getAdminNutritionRequestSnapshot = (requestId: string) =>
  api<{ input_snapshot: unknown }>('/admin/requests/nutrition/' + encodeURIComponent(requestId) + '/snapshot');
export const deleteAdminRequest = (requestId: string) =>
  api<{ deleted: boolean; request_id: string }>(`/admin/requests/${requestId}`, 'DELETE');
