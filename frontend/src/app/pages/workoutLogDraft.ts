import type { WorkoutExerciseLog } from '../../types';
import { orderedSets, type WorkoutStatus } from './workoutLogState';

export type WorkoutDraftScope = {
  accountKey: string;
  planScopeKey: string;
  workoutDate: string;
  sessionKey: string;
};

export type StoredWorkoutDraft = WorkoutDraftScope & {
  storageKey: string;
  version: 1;
  exerciseLogs: WorkoutExerciseLog[];
  sessionStatus: WorkoutStatus;
  detailDirty: boolean;
  statusDirty: boolean;
  baseLogId: number | null;
  baseRowVersion: number | null;
  updatedAt: string;
};

const DRAFT_PREFIX = 'mamkhoe-workout-draft-v1';
// Each document writes to a separate slot, even when a tab is duplicated.
const writerId = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);

export function buildWorkoutDraftKey(scope: WorkoutDraftScope): string {
  const safe = (v: string) => encodeURIComponent(String(v || '').trim() || 'none');
  return `${DRAFT_PREFIX}:${safe(scope.accountKey)}:${safe(scope.planScopeKey)}:${safe(scope.workoutDate)}:${safe(scope.sessionKey)}`;
}

export function readWorkoutDraft(scope: WorkoutDraftScope): StoredWorkoutDraft | null {
  if (!scope.accountKey || !scope.workoutDate || !scope.sessionKey) return null;
  try {
    const base = buildWorkoutDraftKey(scope);
    // Keep this tab's own snapshot through F5, including when another tab has
    // resumed and then saved or discarded the shared recovery copy.
    const own = parseDraft(scope, sessionStorage.getItem(base));
    if (own) return own;
    const keys = Object.keys(localStorage).filter(k => k === base || k.startsWith(base + ':'));
    // Also recover legacy drafts and drafts left by closed tabs.
    const drafts = keys.map(key => parseDraft(scope, localStorage.getItem(key), key)).filter(
      (draft): draft is StoredWorkoutDraft => draft !== null
    );
    return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
  } catch {
    return null;
  }
}

function parseDraft(scope: WorkoutDraftScope, raw: string | null, key?: string): StoredWorkoutDraft | null {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredWorkoutDraft>;
    const base = buildWorkoutDraftKey(scope);
    const storageKey = key ?? parsed?.storageKey;
    if (
      !parsed ||
      !storageKey || (storageKey !== base && !storageKey.startsWith(base + ':')) ||
      parsed.version !== 1 ||
      parsed.accountKey !== scope.accountKey ||
      parsed.planScopeKey !== scope.planScopeKey ||
      parsed.workoutDate !== scope.workoutDate ||
      parsed.sessionKey !== scope.sessionKey ||
      typeof parsed.updatedAt !== 'string' ||
      !Array.isArray(parsed.exerciseLogs)
    ) {
      return null;
    }
    return {
      ...parsed,
      storageKey,
      exerciseLogs: parsed.exerciseLogs.map(ex => ({
        ...ex, sets: orderedSets(ex.sets, ex.sets.length),
      })),
    } as StoredWorkoutDraft;
  } catch {
    return null;
  }
}

export function writeWorkoutDraft(
  draft: Omit<StoredWorkoutDraft, 'version' | 'updatedAt' | 'storageKey'>,
  previous: StoredWorkoutDraft | null
): StoredWorkoutDraft | null {
  if (!draft.accountKey || !draft.workoutDate || !draft.sessionKey) return null;
  try {
    const base = buildWorkoutDraftKey(draft);
    const record: StoredWorkoutDraft = {
      ...draft,
      storageKey: base + ':' + writerId,
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    const raw = JSON.stringify(record);
    sessionStorage.setItem(base, raw);
    localStorage.setItem(record.storageKey, raw);
    if (previous && previous.storageKey !== record.storageKey && buildWorkoutDraftKey(previous) === base) {
      removeWorkoutDraft(previous);
    }
    return record;
  } catch {
    return null;
  }
}

export function removeWorkoutDraft(draft: StoredWorkoutDraft | null): void {
  if (!draft) return;
  try {
    const { storageKey } = draft;
    // Only discard the snapshot the user actually saw, never a newer edit.
    const base = buildWorkoutDraftKey(draft);
    const own = parseDraft(draft, sessionStorage.getItem(base));
    if (own?.storageKey === storageKey && own.updatedAt === draft.updatedAt) sessionStorage.removeItem(base);
    const shared = parseDraft(draft, localStorage.getItem(storageKey), storageKey);
    if (shared?.updatedAt === draft.updatedAt) localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}
