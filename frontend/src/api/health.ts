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
function publish(value?: Session) {
  if (value) sessionStorage.setItem(key, JSON.stringify(value));
  else sessionStorage.removeItem(key);
  window.dispatchEvent(new Event('mamkhoe:store'));
}

export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  optional = false,
  timeoutMs = path.startsWith('/recommendations/nutrition') ? 120000 : 30000,
): Promise<T> {
  const token = session()?.token;
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => {
    throw new Error('Không kết nối được máy chủ. Vui lòng thử lại.');
  });
  if (optional && response.status === 404) return null as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401 && token && session()?.token === token) publish();
    const detail = data?.detail;
    const messages: Record<string, string> = {
      OUT_OF_SCOPE_AGE: 'Tính năng này dành cho người từ đủ 19 tuổi.',
      MEASUREMENT_CONFIRMATION_REQUIRED: 'Vui lòng xác nhận lại chiều cao và cân nặng.',
      UNSUPPORTED_WORKOUT_GOAL: 'Hãy chọn mục tiêu tập luyện.',
    };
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
  feedback?: { rating: number; comment: string | null } | null;
  validation_snapshot?: WeekValidationSnapshot | null;
  sessions: {
    session_key: string;
    scheduled_date: string;
    session_name: string;
    estimated_duration_minutes: number;
    exercises: {
      planned_exercise_id: number;
      feedback?: ExerciseRating | null;
      exercise_name: string;
      sets: number;
      prescription_type: 'reps' | 'duration';
      duration_seconds: number;
      reps_min: number;
      reps_max: number;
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
  goals: { domain: string; status: string; goal_type: string }[];
  measurements: {
    height_cm: number | null;
    weight_kg: number | null;
    measurements_confirmed: boolean | null;
    measured_at: string;
  }[];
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
  eval_scope?: string;
  received_rows?: number;
  informative_queries?: number;
  operational_data?: {
    received_rows: number;
    used_training_rows: number;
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
  locked_at: string | null;
  lock_reason: string | null;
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
  input_snapshot: unknown;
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
export const getAdminAccounts = () => api<AdminAccountRow[]>('/admin/accounts');
export const getAdminRequests = () => api<AdminRequestRow[]>('/admin/requests');
export const setAdminAccountLock = (accountId: number, locked: boolean, lock_reason?: string) =>
  api('/admin/accounts/' + accountId + '/lock', 'PATCH', { locked, lock_reason });
