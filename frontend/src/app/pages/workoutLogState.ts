import type { RemoteWorkoutExercise, RemoteWorkoutLog } from '../../api/health';
import type { PlannedExercise, PlannedSession, WorkoutExerciseLog, WorkoutSetLog } from '../../types';

export type WorkoutStatus = 'in_progress' | 'completed' | 'partial' | 'skipped';

export const STATUS_LABEL: Record<string, string> = {
  completed: 'Hoàn thành',
  partial: 'Một phần',
  in_progress: 'Đang tập',
  skipped: 'Bỏ qua',
};

export type OverloadHint = {
  message: string;
  suggestedWeightKg: number | null;
  sourceDate: string;
};

export type EditorBinding = {
  accountKey: string;
  workoutDate: string;
  sessionKey: string;
  existingLogId: number | null;
  existingRowVersion: number | null;
  sourceMode: 'detailed' | 'quick' | 'empty';
};

export type WorkoutActionType =
  | 'save_detailed'
  | 'quick_status_only'
  | 'quick_status_discard_draft';

export type PendingWorkoutOperation = {
  accountKey: string;
  workoutDate: string;
  sessionKey: string;
  session: PlannedSession;
  actionType: WorkoutActionType;
  targetResult: WorkoutStatus;
  writeMode: 'create_only' | 'update_existing';
  expectedLogId: number | null;
  expectedRowVersion: number | null;
  preserveDetailedOnServer: boolean;
  confirmedExercises: WorkoutExerciseLog[];
  confirmedDetailVersion: number;
  confirmedStatusVersion: number;
};

export type PendingQuickAction = {
  accountKey: string;
  workoutDate: string;
  sessionKey: string;
  session: PlannedSession;
  result: 'completed' | 'skipped';
  existingLogId: number | null;
  existingRowVersion: number | null;
  existing: RemoteWorkoutLog | null;
  hasUnsavedDetailDraft: boolean;
};

export type ConflictState = {
  accountKey: string;
  workoutDate: string;
  sessionKey: string;
  session: PlannedSession;
  operation: PendingWorkoutOperation;
  staleLogId: number | null;
  staleRowVersion: number | null;
  reason?: string;
  message: string;
  fetchStatus: 'loading' | 'ready' | 'error';
  fetchError: string;
  latestServerLog: RemoteWorkoutLog | null;
};

export type PendingSwitch =
  | { kind: 'date'; nextDate: string }
  | { kind: 'session'; nextSession: PlannedSession }
  | { kind: 'reload_saved'; targetDraftVersion: number };

export type WorkoutCreatePayload = {
  planned_session_id?: number | null;
  planned_session_key?: string | null;
  workout_date: string;
  result: WorkoutStatus;
  recording_mode: 'detailed' | 'quick';
  actual_duration_seconds?: number | null;
  note?: string | null;
  exercises: RemoteWorkoutExercise[];
  on_existing_detailed?: 'reject' | 'update_status';
  write_mode: 'create_only' | 'update_existing';
  expected_workout_log_id: number | null;
  expected_row_version: number | null;
};

export function cloneExerciseLogs(exLogs: WorkoutExerciseLog[]): WorkoutExerciseLog[] {
  return exLogs.map((ex) => ({
    ...ex,
    sets: ex.sets.map((s) => ({ ...s })),
  }));
}

export function parsePlannedTargetValue(ex: PlannedExercise): number {
  const n = parseInt(ex.repsText, 10);
  if (Number.isFinite(n) && n > 0) return n;
  return ex.prescriptionType === 'duration' ? 30 : 10;
}

export function hasSetMeasurement(s: WorkoutSetLog): boolean {
  return [s.reps, s.durationSeconds, s.weightKg].some(
    (value) => value != null && Number.isFinite(value) && value > 0
  );
}

export function isRecordedWorkoutSet(s: WorkoutSetLog): boolean {
  return s.outcome === 'skipped' || (s.outcome !== 'pending' && hasSetMeasurement(s));
}

export function hasValidWorkoutSet(exLogs: WorkoutExerciseLog[]): boolean {
  return exLogs.some((ex) =>
    ex.sets.some((s) => s.outcome !== 'skipped' && isRecordedWorkoutSet(s))
  );
}

export function deriveExerciseResult(
  ex: WorkoutExerciseLog
): 'completed' | 'partial' | 'skipped' {
  const recorded = ex.sets.filter(isRecordedWorkoutSet);
  if (recorded.length === 0) return 'skipped';
  const allCompleted =
    recorded.length === ex.sets.length && recorded.every((s) => s.outcome === 'completed');
  if (allCompleted) return 'completed';
  const allSkipped = recorded.every((s) => s.outcome === 'skipped');
  if (allSkipped) return 'skipped';
  return 'partial';
}

export function deriveSessionResult(exLogs: WorkoutExerciseLog[]): WorkoutStatus {
  const allSets = exLogs.flatMap((ex) => ex.sets);
  const recorded = allSets.filter(isRecordedWorkoutSet);
  if (recorded.length === 0) return 'in_progress';
  const allCompleted =
    recorded.length === allSets.length && recorded.every((s) => s.outcome === 'completed');
  if (allCompleted) return 'completed';
  const allSkipped =
    recorded.length === allSets.length && recorded.every((s) => s.outcome === 'skipped');
  if (allSkipped) return 'skipped';
  return 'partial';
}

export function summarizeDraftSets(exLogs: WorkoutExerciseLog[]): string {
  const totalSets = exLogs.reduce((sum, ex) => sum + ex.sets.length, 0);
  const recordedSets = exLogs.reduce(
    (sum, ex) => sum + ex.sets.filter(isRecordedWorkoutSet).length,
    0
  );
  const weights = exLogs
    .flatMap((ex) =>
      ex.sets
        .filter((st) => st.outcome !== 'pending' && st.outcome !== 'skipped')
        .map((st) => (st.weightKg != null ? Number(st.weightKg) : 0))
    )
    .filter((w) => Number.isFinite(w) && w > 0);
  const maxWeight = weights.length > 0 ? Math.max(...weights) : null;
  return `${exLogs.length} bài · ${recordedSets}/${totalSets} hiệp đã ghi${maxWeight != null ? ` · mức cao nhất ${maxWeight} kg` : ''}`;
}

export function summarizeDetailedLog(log: RemoteWorkoutLog): string {
  const totalSets = log.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const weights = log.exercises
    .flatMap((ex) => ex.sets.map((st) => (st.weight_kg != null ? Number(st.weight_kg) : 0)))
    .filter((w) => Number.isFinite(w) && w > 0);
  const maxWeight = weights.length > 0 ? Math.max(...weights) : null;
  return `${log.exercises.length} bài · ${totalSets} hiệp${maxWeight != null ? ` · mức cao nhất ${maxWeight} kg` : ''}`;
}

export function findExistingForSession(
  s: PlannedSession,
  targetDate: string,
  sourceLogs: RemoteWorkoutLog[]
): RemoteWorkoutLog | undefined {
  const key = s.sessionKey.slice(0, 36);
  const matching = sourceLogs.filter(
    (l) => l.planned_session_key === key && String(l.workout_date).slice(0, 10) === targetDate
  );
  if (matching.length === 0) return undefined;
  return (
    matching.find((l) => l.recording_mode === 'detailed' && l.exercises.length > 0) || matching[0]
  );
}

export function isDetailedServerLog(log: RemoteWorkoutLog | null | undefined): boolean {
  return Boolean(log && log.recording_mode === 'detailed' && log.exercises.length > 0);
}

function pendingSet(setOrder: number): WorkoutSetLog {
  return { setOrder, reps: null, durationSeconds: null, weightKg: null, outcome: 'pending' };
}

// A partial save can contain set 3 alone. Keep its position and preserve duplicate
// legacy entries in free slots, without allocating an array from an untrusted index.
export function orderedSets(sets: WorkoutSetLog[], plannedCount: number): WorkoutSetLog[] {
  const count = Math.max(plannedCount, sets.length);
  const slots = new Map<number, WorkoutSetLog>();
  const extras: WorkoutSetLog[] = [];
  for (const set of sets) {
    const n = set.setOrder;
    if (Number.isInteger(n) && n > 0 && n <= count && !slots.has(n)) slots.set(n, set);
    else extras.push(set);
  }
  let next = 0;
  return Array.from({ length: count }, (_, idx) => {
    const setOrder = idx + 1;
    const set = slots.get(setOrder) ?? extras[next++];
    if (!set) return pendingSet(setOrder);
    return { ...set, setOrder, outcome: isRecordedWorkoutSet(set) ? set.outcome : 'pending' };
  });
}

function savedSets(ex: RemoteWorkoutExercise, plannedCount = 0): WorkoutSetLog[] {
  return orderedSets(ex.sets.map((st, idx) => ({
    setOrder: st.set_order ?? idx + 1,
    reps: st.reps != null ? Number(st.reps) : null,
    durationSeconds: st.duration_seconds != null ? Number(st.duration_seconds) : null,
    weightKg: st.weight_kg != null ? Number(st.weight_kg) : null,
    outcome: st.outcome,
  })), plannedCount);
}

export function buildExerciseLogsFromServerOrPlan(
  sessionObj: PlannedSession,
  existing?: RemoteWorkoutLog | null
): WorkoutExerciseLog[] {
  if (existing && isDetailedServerLog(existing)) {
    const usedSavedIndices = new Set<number>();

    const fromPlan: WorkoutExerciseLog[] = sessionObj.exercises.map((pe) => {
      const savedIdx = existing.exercises.findIndex((ex, idx) => {
        if (usedSavedIndices.has(idx)) return false;
        if (pe.sourceExerciseRef && ex.source_exercise_ref) {
          return ex.source_exercise_ref === pe.sourceExerciseRef;
        }
        return ex.exercise_name.trim().toLowerCase() === pe.name.trim().toLowerCase();
      });

      if (savedIdx < 0) {
        return {
          name: pe.name,
          result: 'skipped' as const,
          sets: Array.from({ length: pe.sets }, (_, idx) => pendingSet(idx + 1)),
        };
      }

      usedSavedIndices.add(savedIdx);
      const savedEx = existing.exercises[savedIdx];
      return {
        name: savedEx.exercise_name,
        result: savedEx.result,
        sets: savedSets(savedEx, pe.sets),
      };
    });

    // Preserve any extra saved exercises not present in current plan definition
    const extras: WorkoutExerciseLog[] = existing.exercises
      .filter((_, idx) => !usedSavedIndices.has(idx))
      .map((ex) => ({
        name: ex.exercise_name,
        result: ex.result,
        sets: savedSets(ex),
      }));

    return [...fromPlan, ...extras];
  }

  // L07: New sessions start unchecked ('pending') with empty inputs so defaults never fake completion
  return sessionObj.exercises.map((ex) => ({
    name: ex.name,
    result: 'skipped',
    sets: Array.from({ length: ex.sets }, (_, idx) => pendingSet(idx + 1)),
  }));
}

/**
 * L08: Selects only the latest valid detailed session strictly BEFORE currentDate (< currentDate),
 * excluding in_progress/skipped sessions and sets missing reliable numeric metrics.
 * Matches source_exercise_ref first ONLY when both sides have non-empty strings (never planned_exercise_id).
 */
export function computeOverloadHint(
  exerciseName: string,
  logs: RemoteWorkoutLog[],
  currentDate?: string,
  sourceExerciseRef?: string | null
): OverloadHint | null {
  const key = exerciseName.trim().toLowerCase();
  const ref = (sourceExerciseRef || '').trim();
  const cutoffDate = (currentDate || '').slice(0, 10);
  if (!key && !ref) return null;

  const eligibleLogs = logs
    .filter((log) => {
      if (log.recording_mode !== 'detailed') return false;
      if (log.result !== 'completed' && log.result !== 'partial') return false;
      const logDate = String(log.workout_date || '').slice(0, 10);
      if (!logDate) return false;
      if (cutoffDate && logDate >= cutoffDate) return false;
      return true;
    })
    .sort((a, b) => {
      const da = String(a.workout_date).slice(0, 10);
      const db = String(b.workout_date).slice(0, 10);
      if (da !== db) return db.localeCompare(da);
      return Number(b.workout_log_id || 0) - Number(a.workout_log_id || 0);
    });

  for (const log of eligibleLogs) {
    const match =
      (ref
        ? log.exercises.find(
            (ex) => (ex.source_exercise_ref || '').trim() === ref && ex.sets.length > 0
          )
        : undefined) ||
      (key
        ? log.exercises.find(
            (ex) =>
              (!ref || !ex.source_exercise_ref?.trim()) &&
              ex.exercise_name.trim().toLowerCase() === key && ex.sets.length > 0
          )
        : undefined);
    if (!match || match.result === 'skipped') continue;

    const recordedSets = match.sets.filter((s) =>
      s.outcome !== 'skipped' && [s.reps, s.duration_seconds, s.weight_kg].some((v) => Number(v) > 0)
    );
    if (recordedSets.length === 0) continue;

    const sourceDate = String(log.workout_date).slice(0, 10);
    const dateLabel = sourceDate.split('-').reverse().join('/');
    const allCompleted =
      match.result === 'completed' && recordedSets.length === match.sets.length &&
      recordedSets.every((s) => s.outcome === 'completed');
    const weights = recordedSets
      .map((s) => (s.weight_kg != null ? Number(s.weight_kg) : 0))
      .filter((w) => Number.isFinite(w) && w > 0);

    if (weights.length > 0) {
      const maxWeight = Math.max(...weights);
      const reps = recordedSets.map((s) => (s.reps != null ? Number(s.reps) : 0)).filter((r) => r > 0);
      const avgReps = reps.length ? Math.round(reps.reduce((a, b) => a + b, 0) / reps.length) : 0;
      if (!allCompleted || weights.length !== recordedSets.length || new Set(weights).size > 1 ||
          reps.length !== weights.length || log.result !== 'completed') {
        return {
          sourceDate,
          message: `Lần trước (${dateLabel}) ghi mức cao nhất ${maxWeight} kg. Các hiệp chưa đồng đều, hãy chọn mức phù hợp với từng hiệp.`,
          suggestedWeightKg: null,
        };
      }
      {
        const step = maxWeight >= 20 ? 2.5 : 1;
        const nextWeight = Math.round((maxWeight + step) * 2) / 2;
        return {
          sourceDate,
          message: `Lần trước (${dateLabel}): ${recordedSets.length} hiệp${avgReps ? ` × ${avgReps} lần` : ''} mức ${maxWeight} kg (đạt hết). Nếu kỹ thuật vẫn ổn, có thể thử ${nextWeight} kg.`,
          suggestedWeightKg: nextWeight,
        };
      }
    }

    if (match.prescription_type === 'duration') {
      const durs = recordedSets
        .map((s) => (s.duration_seconds != null ? Number(s.duration_seconds) : 0))
        .filter((d) => d > 0);
      if (durs.length === 0) continue;
      const avgDur = Math.round(durs.reduce((a, b) => a + b, 0) / durs.length);
      return {
        sourceDate,
        message: allCompleted
          ? `Lần trước (${dateLabel}): ${recordedSets.length} hiệp × ${avgDur}s (đạt hết) → Thử tăng thêm 5–10 giây mỗi hiệp.`
          : `Lần trước (${dateLabel}): giữ mốc ${avgDur}s và tập trung giữ form chắc hơn.`,
        suggestedWeightKg: null,
      };
    }

    const reps = recordedSets.map((s) => (s.reps != null ? Number(s.reps) : 0)).filter((r) => r > 0);
    if (reps.length === 0) continue;
    const avgReps = Math.round(reps.reduce((a, b) => a + b, 0) / reps.length);
    return {
      sourceDate,
      message: allCompleted
        ? `Lần trước (${dateLabel}): ${recordedSets.length} hiệp × ${avgReps} lần (đạt hết) → Hôm nay thử tăng thêm 1–2 lần mỗi hiệp.`
        : `Lần trước (${dateLabel}): giữ mốc ${avgReps} lần và kiểm soát nhịp độ tốt hơn.`,
      suggestedWeightKg: null,
    };
  }

  return null;
}

/**
 * Unified request builder used by BOTH initial submit AND conflict retry.
 * Preserves exact actionType, targetResult, and confirmed set snapshot (A.3-21).
 * Sends ONLY actually recorded sets (outcome !== 'pending') for L07.
 */
export function buildWorkoutLogCreatePayload(op: PendingWorkoutOperation): WorkoutCreatePayload {
  const hasExisting = op.expectedLogId !== null;
  const writeMode: 'create_only' | 'update_existing' = hasExisting
    ? 'update_existing'
    : 'create_only';
  const expectedLogId = hasExisting ? op.expectedLogId : null;
  const expectedRowVersion = hasExisting ? (op.expectedRowVersion ?? 1) : null;

  if (op.actionType === 'save_detailed') {
    if (op.targetResult === 'skipped') {
      throw new Error('Không thể gửi lưu chi tiết với trạng thái Bỏ qua. Hãy dùng chế độ chỉ đổi trạng thái.');
    }
    if (!hasValidWorkoutSet(op.confirmedExercises)) {
      throw new Error(
        'Vui lòng ghi ít nhất một hiệp thực tế (chọn Đạt/Chưa đạt kèm số lần lặp, giây hoặc mức tạ > 0) trước khi lưu.'
      );
    }
    const exercisesPayload: RemoteWorkoutExercise[] = [];
    op.confirmedExercises.forEach((ex, idx) => {
      const recordedSets = ex.sets.filter(isRecordedWorkoutSet);
      if (recordedSets.length === 0) return;
      const planEx = op.session.exercises[idx];
      exercisesPayload.push({
        ...(planEx?.sourceExerciseRef ? { source_exercise_ref: planEx.sourceExerciseRef } : {}),
        exercise_name: ex.name,
        prescription_type: planEx?.prescriptionType === 'duration' ? 'duration' : 'reps',
        result: deriveExerciseResult(ex),
        sets: recordedSets.map((s) => ({
          set_order: s.setOrder,
          set_type: 'working',
          outcome: s.outcome === 'failed' || s.outcome === 'skipped' ? s.outcome : 'completed',
          reps: s.reps,
          duration_seconds: s.durationSeconds,
          weight_kg: s.weightKg,
        })),
      });
    });

    return {
      planned_session_key: op.session.sessionKey.slice(0, 36),
      workout_date: op.workoutDate,
      result: op.targetResult,
      recording_mode: 'detailed',
      note: `${op.session.dayLabel}: ${op.session.name}`,
      write_mode: writeMode,
      expected_workout_log_id: expectedLogId,
      expected_row_version: expectedRowVersion,
      exercises: exercisesPayload,
    };
  }

  return {
    planned_session_key: op.session.sessionKey.slice(0, 36),
    workout_date: op.workoutDate,
    result: op.targetResult,
    recording_mode: 'quick',
    exercises: [],
    ...(op.preserveDetailedOnServer
      ? {}
      : { note: `${op.session.dayLabel}: ${op.session.name}` }),
    on_existing_detailed: op.preserveDetailedOnServer ? 'update_status' : 'reject',
    write_mode: writeMode,
    expected_workout_log_id: expectedLogId,
    expected_row_version: expectedRowVersion,
  };
}

/**
 * Re-targets a conflicted PendingWorkoutOperation onto the latest server record (or null -> create_only)
 * while preserving the user's exact intended actionType, targetResult, and confirmed sets (A.3-21).
 */
export function retargetOperationForConflict(
  op: PendingWorkoutOperation,
  latestServerLog: RemoteWorkoutLog | null,
  updatedDraft?: {
    exercises: WorkoutExerciseLog[];
    targetResult?: WorkoutStatus;
    actionType?: WorkoutActionType;
    detailVersion: number;
    statusVersion: number;
  }
): PendingWorkoutOperation {
  const hasLatest = latestServerLog !== null;
  const nextActionType = updatedDraft?.actionType ?? op.actionType;
  const nextTargetResult = updatedDraft?.targetResult ?? op.targetResult;
  const preserveDetailedOnServer =
    nextActionType !== 'save_detailed' && isDetailedServerLog(latestServerLog);

  return {
    ...op,
    actionType: nextActionType,
    targetResult: nextTargetResult,
    writeMode: hasLatest ? 'update_existing' : 'create_only',
    expectedLogId: hasLatest ? latestServerLog.workout_log_id : null,
    expectedRowVersion: hasLatest ? (latestServerLog.row_version ?? 1) : null,
    preserveDetailedOnServer,
    confirmedExercises: updatedDraft
      ? cloneExerciseLogs(updatedDraft.exercises)
      : cloneExerciseLogs(op.confirmedExercises),
    confirmedDetailVersion: updatedDraft
      ? updatedDraft.detailVersion
      : op.confirmedDetailVersion,
    confirmedStatusVersion: updatedDraft
      ? updatedDraft.statusVersion
      : op.confirmedStatusVersion,
  };
}

export type ConflictLiveDraftResolution =
  | {
      mode: 'quick_status_skipped';
      statusChanged: boolean;
      detailChanged: boolean;
    }
  | {
      mode: 'save_detailed';
      targetResult: WorkoutStatus;
      statusChanged: boolean;
      detailChanged: boolean;
    };

/**
 * 26a & 26b: Separates detail edits from status edits when resolving a 409 conflict with live draft.
 * - If only weights/reps/duration changed (statusEditVersion unchanged), preserve baseOp.targetResult
 *   even if the dropdown still shows an older value like 'partial' (26a).
 * - If the user explicitly changed status to 'skipped', route to quick status-only choices instead
 *   of dropping the change or emitting invalid detailed + skipped (26b).
 */
export function resolveConflictLiveDraftTarget(params: {
  baseOp: PendingWorkoutOperation;
  liveStatus: WorkoutStatus;
  liveDetailVersion: number;
  liveStatusVersion: number;
}): ConflictLiveDraftResolution {
  const detailChanged = params.liveDetailVersion !== params.baseOp.confirmedDetailVersion;
  const statusChanged = params.liveStatusVersion !== params.baseOp.confirmedStatusVersion;

  if (
    (statusChanged && params.liveStatus === 'skipped') ||
    (!statusChanged && params.baseOp.targetResult === 'skipped')
  ) {
    return { mode: 'quick_status_skipped', statusChanged, detailChanged };
  }

  return {
    mode: 'save_detailed',
    targetResult: statusChanged ? params.liveStatus : params.baseOp.targetResult,
    statusChanged,
    detailChanged,
  };
}

/**
 * A.3-22: Approval to discard unsaved edits during reload applies ONLY to the exact draft version
 * that was explicitly confirmed. Any subsequent edit (weight/reps/duration/status) re-triggers confirmation.
 */
export function shouldConfirmReloadDiscard(
  hasUnsavedChanges: boolean,
  currentDraftVersion: number,
  approvedDiscardVersion: number | null
): boolean {
  if (!hasUnsavedChanges) return false;
  return approvedDiscardVersion === null || approvedDiscardVersion !== currentDraftVersion;
}

export type AsyncReadDecision = 'discard_stale' | 'keep_draft' | 'apply';

/**
 * A.3-23a & A.3-23b: Decides whether an async read response can safely touch UI state.
 * Must be checked BEFORE mutating dayLogs, editorBinding, exerciseLogs, sessionStatus, or notice.
 */
export function evaluateAsyncReadResult(params: {
  startReqId: number;
  currentReqId: number;
  startWriteSeq: number;
  currentWriteSeq: number;
  startContextEpoch: number;
  currentContextEpoch: number;
  startAccountKey: string;
  currentAccountKey: string;
  startDate: string;
  currentDate: string;
  startSessionKey: string;
  currentSessionKey: string;
  startDraftVersion: number;
  currentDraftVersion: number;
}): AsyncReadDecision {
  if (
    params.startReqId !== params.currentReqId ||
    params.startWriteSeq !== params.currentWriteSeq ||
    params.startContextEpoch !== params.currentContextEpoch ||
    params.startAccountKey !== params.currentAccountKey ||
    params.startDate !== params.currentDate ||
    params.startSessionKey !== params.currentSessionKey
  ) {
    return 'discard_stale';
  }
  if (params.startDraftVersion !== params.currentDraftVersion) {
    return 'keep_draft';
  }
  return 'apply';
}
