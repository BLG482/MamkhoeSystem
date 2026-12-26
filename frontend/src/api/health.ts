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
): Promise<T> {
  const token = session()?.token;
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(path.startsWith('/recommendations/nutrition') ? 120000 : 30000),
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
      throw new Error('Máy chủ chưa sẵn sàng. Hãy thử lại sau.');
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
export type Week = Summary & {
  feedback?: { rating: number; comment: string | null } | null;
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
      detail_snapshot?: { equipment?: string };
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
export const listWeeks = () => api<Summary[]>('/plans?domain=workout');
export const getWeek = (id: number) => api<Week>('/plans/' + id);
