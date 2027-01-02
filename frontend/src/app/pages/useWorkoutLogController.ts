import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  createWorkoutLog,
  deleteRemoteWorkoutLog,
  getWorkoutLogs,
  session,
  WorkoutLogApiError,
  type RemoteWorkoutLog,
} from '../../api/health';
import { today } from '../../api/profile';
import type { PlannedSession, WorkoutExerciseLog } from '../../types';
import { useWorkout } from '../useWorkout';
import {
  readWorkoutDraft,
  removeWorkoutDraft,
  writeWorkoutDraft,
  type StoredWorkoutDraft,
} from './workoutLogDraft';
import {
  buildExerciseLogsFromServerOrPlan,
  buildWorkoutLogCreatePayload,
  cloneExerciseLogs,
  deriveSessionResult,
  evaluateAsyncReadResult,
  findExistingForSession,
  hasSetMeasurement,
  hasValidWorkoutSet,
  isDetailedServerLog,
  parsePlannedTargetValue,
  resolveConflictLiveDraftTarget,
  retargetOperationForConflict,
  shouldConfirmReloadDiscard,
  STATUS_LABEL,
  summarizeDetailedLog,
  type ConflictState,
  type EditorBinding,
  type PendingQuickAction,
  type PendingSwitch,
  type PendingWorkoutOperation,
  type WorkoutStatus,
} from './workoutLogState';

export type PendingQuickActionWithSnapshot = PendingQuickAction & {
  openedDetailVersion: number;
  openedStatusVersion: number;
};

export function useWorkoutLogController(initialDate?: string, linkedSession?: string | null) {
  const authUser = session()?.user;
  const accountKey = String(authUser?.id ?? authUser?.email ?? '');
  const {
    current: remoteWorkout,
    error: workoutError,
    loading: loadingPlan,
    reload: reloadWorkoutPlan,
  } = useWorkout();

  const [historyLogs, setHistoryLogs] = useState<RemoteWorkoutLog[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [dayLogs, setDayLogs] = useState<RemoteWorkoutLog[]>([]);
  const [dayLogsStatus, setDayLogsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dayLogsError, setDayLogsError] = useState('');
  const [loadedDate, setLoadedDate] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [date, setDate] = useState(() => initialDate ?? today());
  const [activeSessionKey, setActiveSessionKey] = useState<string>('');
  const initialSession = useRef(linkedSession);
  const [exerciseLogs, setExerciseLogs] = useState<WorkoutExerciseLog[]>([]);
  const [sessionStatus, setSessionStatus] = useState<WorkoutStatus>('completed');
  const [editorBinding, setEditorBinding] = useState<EditorBinding | null>(null);
  const [detailDirty, setDetailDirty] = useState(false);
  const [statusDirty, setStatusDirty] = useState(false);
  const [detailEditVersion, setDetailEditVersion] = useState(0);
  const [statusEditVersion, setStatusEditVersion] = useState(0);
  const [reloadingSaved, setReloadingSaved] = useState(false);
  const [reloadSavedError, setReloadSavedError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingQuickAction, setPendingQuickAction] =
    useState<PendingQuickActionWithSnapshot | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const [conflictState, setConflictState] = useState<ConflictState | null>(null);
  const [recoverableDraft, setRecoverableDraft] = useState<StoredWorkoutDraft | null>(null);
  const currentDraftRef = useRef<StoredWorkoutDraft | null>(null);

  const clearCurrentDraft = useCallback(() => {
    removeWorkoutDraft(currentDraftRef.current);
    currentDraftRef.current = null;
  }, []);

  const storeCurrentDraft = useCallback((draft: Parameters<typeof writeWorkoutDraft>[0]) => {
    const written = writeWorkoutDraft(draft, currentDraftRef.current);
    if (written) currentDraftRef.current = written;
    else setError('Không lưu được nháp trên trình duyệt. Hãy lưu buổi tập trước khi rời trang.');
    return Boolean(written);
  }, []);

  const planScopeKey = remoteWorkout
    ? `plan-${remoteWorkout.planId ?? remoteWorkout.periodStart}`
    : 'none';

  const accountKeyRef = useRef(accountKey);
  const planScopeKeyRef = useRef(planScopeKey);
  const currentDateRef = useRef(date);
  const activeSessionKeyRef = useRef(activeSessionKey);
  const exerciseLogsRef = useRef(exerciseLogs);
  const contextEpochRef = useRef(0);
  const writeSeqRef = useRef(0);
  const dayLogsReqIdRef = useRef(0);
  const historyReqIdRef = useRef(0);
  const conflictReqIdRef = useRef(0);
  const reloadSavedReqIdRef = useRef(0);
  const activeWritesRef = useRef(0);
  const detailDirtyRef = useRef(false);
  const statusDirtyRef = useRef(false);
  const detailEditVersionRef = useRef(0);
  const statusEditVersionRef = useRef(0);
  const dayLogsStatusRef = useRef<'loading' | 'ready' | 'error'>('loading');
  const approvedReloadDiscardVersionRef = useRef<number | null>(null);

  const setDayLogsStatusSynced = useCallback((next: 'loading' | 'ready' | 'error') => {
    dayLogsStatusRef.current = next;
    setDayLogsStatus(next);
  }, []);

  useEffect(() => {
    accountKeyRef.current = accountKey;
  }, [accountKey]);

  useEffect(() => {
    planScopeKeyRef.current = planScopeKey;
  }, [planScopeKey]);

  useEffect(() => {
    activeSessionKeyRef.current = activeSessionKey;
  }, [activeSessionKey]);

  useEffect(() => {
    exerciseLogsRef.current = exerciseLogs;
  }, [exerciseLogs]);

  const getDraftVersion = useCallback(
    () => detailEditVersionRef.current + statusEditVersionRef.current,
    []
  );

  const bumpDetailVersion = useCallback(() => {
    detailEditVersionRef.current += 1;
    setDetailEditVersion(detailEditVersionRef.current);
  }, []);

  const bumpStatusVersion = useCallback(() => {
    statusEditVersionRef.current += 1;
    setStatusEditVersion(statusEditVersionRef.current);
  }, []);

  const setDetailDirtySynced = useCallback((next: boolean) => {
    detailDirtyRef.current = next;
    setDetailDirty(next);
  }, []);

  const setStatusDirtySynced = useCallback((next: boolean) => {
    statusDirtyRef.current = next;
    setStatusDirty(next);
  }, []);

  const invalidateInFlightReads = useCallback(() => {
    dayLogsReqIdRef.current += 1;
    reloadSavedReqIdRef.current += 1;
    conflictReqIdRef.current += 1;
    setReloadingSaved(false);
  }, []);

  const hasUnsavedChanges = detailDirty || statusDirty;

  const applyFreshHistoryFromWrite = useCallback((nextLogs: RemoteWorkoutLog[]) => {
    historyReqIdRef.current += 1;
    setHistoryLogs(nextLogs);
    setLoadingHistory(false);
  }, []);

  const loadHistoryLogs = useCallback(async (opts?: { silent?: boolean }) => {
    const reqId = ++historyReqIdRef.current;
    if (!opts?.silent) setLoadingHistory(true);
    try {
      const rows = await getWorkoutLogs();
      if (historyReqIdRef.current !== reqId) return;
      setHistoryLogs(rows);
    } catch {
      // Non-blocking for day editing; dayLogs tracks its own error state.
    } finally {
      if (historyReqIdRef.current === reqId) setLoadingHistory(false);
    }
  }, []);

  const loadDayLogs = useCallback(
    async (targetDate: string, opts?: { preserveError?: boolean }) => {
      const reqId = ++dayLogsReqIdRef.current;
      const startEpoch = contextEpochRef.current;
      const startWriteSeq = writeSeqRef.current;
      setDayLogsStatusSynced('loading');
      setDayLogsError('');
      setLoadedDate('');
      setDayLogs([]);
      if (!opts?.preserveError) setError('');
      try {
        const rows = await getWorkoutLogs({ workoutDate: targetDate });
        if (
          dayLogsReqIdRef.current !== reqId ||
          currentDateRef.current !== targetDate ||
          contextEpochRef.current !== startEpoch ||
          writeSeqRef.current !== startWriteSeq
        ) {
          return;
        }
        setDayLogs(rows);
        setLoadedDate(targetDate);
        setDayLogsStatusSynced('ready');
      } catch (err) {
        if (
          dayLogsReqIdRef.current !== reqId ||
          currentDateRef.current !== targetDate ||
          contextEpochRef.current !== startEpoch ||
          writeSeqRef.current !== startWriteSeq
        ) {
          return;
        }
        setDayLogsStatusSynced('error');
        setDayLogsError(
          err instanceof Error ? err.message : 'Không tải được nhật ký buổi tập của ngày này.'
        );
      }
    },
    []
  );

  useEffect(() => {
    void loadHistoryLogs();
    return () => {
      historyReqIdRef.current += 1;
    };
  }, [loadHistoryLogs]);

  useEffect(() => {
    currentDateRef.current = date;
    conflictReqIdRef.current += 1;
    reloadSavedReqIdRef.current += 1;
    approvedReloadDiscardVersionRef.current = null;
    setReloadingSaved(false);
    setReloadSavedError('');
    setPendingQuickAction(null);
    setConflictState(null);
    setEditorBinding(null);
    setRecoverableDraft(null);
    currentDraftRef.current = null;
    setDetailDirtySynced(false);
    setStatusDirtySynced(false);
    setExerciseLogs([]);
    setNotice('');
    if (date) void loadDayLogs(date);
    return () => {
      dayLogsReqIdRef.current += 1;
    };
  }, [date, loadDayLogs, setDetailDirtySynced, setStatusDirtySynced]);

  const sessions = remoteWorkout?.sessions || [];
  const dayDataReady = dayLogsStatus === 'ready' && loadedDate === date;
  const sessionDataReady = !loadingPlan && !workoutError && dayDataReady && sessions.length > 0;
  const daySessions = useMemo(() => {
    if (!sessionDataReady) return [];
    return sessions.flatMap((session) => {
      const log = findExistingForSession(session, date, dayLogs);
      const scheduled = session.scheduledDate === date;
      if (!log && !scheduled) return [];
      // Prefer actual entries. Within each recording mode, prefer today's plan.
      const priority = (isDetailedServerLog(log) ? 4 : log ? 2 : 0) + Number(scheduled);
      return [{ session, log, priority }];
    }).sort((a, b) => b.priority - a.priority);
  }, [sessionDataReady, sessions, date, dayLogs]);
  const editorReadyForActive = Boolean(
    sessionDataReady &&
      !recoverableDraft &&
      editorBinding &&
      editorBinding.accountKey === accountKey &&
      editorBinding.workoutDate === date &&
      editorBinding.sessionKey === activeSessionKey
  );
  const visibleConflict =
    conflictState &&
    conflictState.accountKey === accountKey &&
    conflictState.workoutDate === date
      ? conflictState
      : null;
  const activeSessionHasConflict = Boolean(
    visibleConflict && visibleConflict.sessionKey === activeSessionKey
  );
  const visiblePendingQuick =
    pendingQuickAction &&
    pendingQuickAction.accountKey === accountKey &&
    pendingQuickAction.workoutDate === date
      ? pendingQuickAction
      : null;
  const interactionLocked = busy || !sessionDataReady;

  const applySessionToEditor = useCallback(
    (
      s: PlannedSession,
      targetDate: string,
      sourceLogs: RemoteWorkoutLog[],
      opts?: { clearDraft?: boolean }
    ) => {
      const existing = findExistingForSession(s, targetDate, sourceLogs);
      const savedDetailed = existing && isDetailedServerLog(existing) ? existing : undefined;
      const draftScope = {
        accountKey,
        planScopeKey: planScopeKeyRef.current,
        workoutDate: targetDate,
        sessionKey: s.sessionKey,
      };
      if (opts?.clearDraft) clearCurrentDraft();
      currentDraftRef.current = null;
      const storedDraft = opts?.clearDraft ? null : readWorkoutDraft(draftScope);

      conflictReqIdRef.current += 1;
      reloadSavedReqIdRef.current += 1;
      approvedReloadDiscardVersionRef.current = null;
      setReloadingSaved(false);
      setReloadSavedError('');
      activeSessionKeyRef.current = s.sessionKey;
      setActiveSessionKey(s.sessionKey);
      setPendingQuickAction(null);
      setPendingSwitch(null);
      setConflictState(null);
      setDetailDirtySynced(false);
      setStatusDirtySynced(false);
      setRecoverableDraft(storedDraft);
      setExerciseLogs(buildExerciseLogsFromServerOrPlan(s, existing));

      if (savedDetailed) {
        setSessionStatus(savedDetailed.result);
        setEditorBinding({
          accountKey,
          workoutDate: targetDate,
          sessionKey: s.sessionKey,
          existingLogId: savedDetailed.workout_log_id,
          existingRowVersion: savedDetailed.row_version ?? null,
          sourceMode: 'detailed',
        });
        setNotice(
          `Đang mở lại bản ghi chi tiết đã lưu ngày ${targetDate} (${summarizeDetailedLog(savedDetailed)}).`
        );
        return;
      }

      // L07: Empty session starts at 'in_progress' (never pre-filled as 'completed')
      setSessionStatus(existing ? existing.result : 'in_progress');
      setEditorBinding({
        accountKey,
        workoutDate: targetDate,
        sessionKey: s.sessionKey,
        existingLogId: existing ? existing.workout_log_id : null,
        existingRowVersion: existing?.row_version ?? null,
        sourceMode: existing ? 'quick' : 'empty',
      });
      setNotice(
        existing
          ? `Ngày ${targetDate} đang lưu trạng thái "${STATUS_LABEL[existing.result] || existing.result}" (chế độ nhanh).`
          : ''
      );
    },
    [accountKey, clearCurrentDraft, setDetailDirtySynced, setStatusDirtySynced]
  );

  useEffect(() => {
    if (!sessionDataReady) return;
    const active = sessions.find((s) => s.sessionKey === activeSessionKey);
    const alreadyBound =
      active &&
      editorBinding &&
      editorBinding.accountKey === accountKey &&
      editorBinding.workoutDate === date &&
      editorBinding.sessionKey === activeSessionKey;
    if (alreadyBound) return;
    const linked = sessions.find((s) => s.sessionKey === initialSession.current);
    const preferred = daySessions.find(({ session, priority }) =>
      priority === daySessions[0].priority && session.sessionKey === activeSessionKey
    ) ?? daySessions[0];
    const targetSession = linked ?? preferred?.session ?? active ?? sessions[0];
    initialSession.current = null;
    applySessionToEditor(targetSession, date, dayLogs);
  }, [
    sessionDataReady,
    daySessions,
    sessions,
    activeSessionKey,
    editorBinding,
    accountKey,
    date,
    dayLogs,
    applySessionToEditor,
  ]);

  const executeSwitchDate = useCallback(
    (nextDate: string) => {
      if (!nextDate || nextDate === currentDateRef.current) {
        setPendingSwitch(null);
        return;
      }
      currentDateRef.current = nextDate;
      initialSession.current = null;
      setError('');
      contextEpochRef.current += 1;
      invalidateInFlightReads();
      approvedReloadDiscardVersionRef.current = null;
      setReloadSavedError('');
      setPendingQuickAction(null);
      setPendingSwitch(null);
      setConflictState(null);
      setEditorBinding(null);
      setDetailDirtySynced(false);
      setStatusDirtySynced(false);
      setExerciseLogs([]);
      setNotice('');
      setDate(nextDate);
    },
    [invalidateInFlightReads, setDetailDirtySynced, setStatusDirtySynced]
  );

  const requestDateChange = useCallback(
    (nextDate: string) => {
      if (busy || !nextDate || nextDate === date) return;
      if (hasUnsavedChanges) {
        setPendingSwitch({ kind: 'date', nextDate });
        return;
      }
      executeSwitchDate(nextDate);
    },
    [busy, date, executeSwitchDate, hasUnsavedChanges]
  );

  const requestSessionChange = useCallback(
    (s: PlannedSession) => {
      if (interactionLocked) return;
      const isSameOpenSession = Boolean(
        editorBinding &&
          editorBinding.accountKey === accountKey &&
          editorBinding.workoutDate === date &&
          editorBinding.sessionKey === s.sessionKey
      );
      if (isSameOpenSession) return;
      if (hasUnsavedChanges && s.sessionKey !== activeSessionKey) {
        setPendingSwitch({ kind: 'session', nextSession: s });
        return;
      }
      applySessionToEditor(s, date, dayLogs);
    },
    [
      accountKey,
      activeSessionKey,
      applySessionToEditor,
      date,
      dayLogs,
      editorBinding,
      hasUnsavedChanges,
      interactionLocked,
    ]
  );

  const reloadSavedFromServer = useCallback(async () => {
    if (!sessionDataReady || !editorBinding) return;
    const targetAccount = editorBinding.accountKey;
    const targetDate = editorBinding.workoutDate;
    const targetSessionKey = editorBinding.sessionKey;
    const previousLogId = editorBinding.existingLogId;
    const startEpoch = contextEpochRef.current;
    const startWriteSeq = writeSeqRef.current;
    const startDraftVersion = getDraftVersion();
    const reqId = ++reloadSavedReqIdRef.current;
    const sess = sessions.find((s) => s.sessionKey === targetSessionKey);
    if (!sess) return;

    setPendingSwitch(null);
    setReloadingSaved(true);
    setReloadSavedError('');
    setError('');
    try {
      const freshRows = await getWorkoutLogs({ workoutDate: targetDate });
      const decision = evaluateAsyncReadResult({
        startReqId: reqId,
        currentReqId: reloadSavedReqIdRef.current,
        startWriteSeq,
        currentWriteSeq: writeSeqRef.current,
        startContextEpoch: startEpoch,
        currentContextEpoch: contextEpochRef.current,
        startAccountKey: targetAccount,
        currentAccountKey: accountKeyRef.current,
        startDate: targetDate,
        currentDate: currentDateRef.current,
        startSessionKey: targetSessionKey,
        currentSessionKey: activeSessionKeyRef.current,
        startDraftVersion,
        currentDraftVersion: getDraftVersion(),
      });

      // A.3-23a & A.3-23b: Decide BEFORE mutating dayLogs, editorBinding, exerciseLogs, sessionStatus, or notice!
      if (decision === 'discard_stale') {
        return;
      }
      if (decision === 'keep_draft') {
        setNotice(
          'Bỏ qua kết quả tải lại cũ vì bạn vừa chỉnh sửa nội dung hoặc trạng thái buổi tập.'
        );
        return;
      }

      setDayLogs(freshRows);
      setLoadedDate(targetDate);
      setDayLogsStatusSynced('ready');

      const freshExisting = findExistingForSession(sess, targetDate, freshRows);
      // An approved discard takes effect only after a successful, current GET.
      applySessionToEditor(sess, targetDate, freshRows, {
        clearDraft: approvedReloadDiscardVersionRef.current === startDraftVersion,
      });
      // A.3-24: Keep history list synced with fresh server state after reload
      void loadHistoryLogs({ silent: true });

      if (previousLogId !== null && !freshExisting) {
        setNotice(
          `Bản ghi trước đó (#${previousLogId}) đã bị xóa trên máy chủ. Đã làm mới biểu mẫu ngày ${targetDate}.`
        );
      } else if (freshExisting && isDetailedServerLog(freshExisting)) {
        setNotice(
          `Đã tải lại bản ghi mới nhất từ máy chủ ngày ${targetDate} (#${freshExisting.workout_log_id}, ${summarizeDetailedLog(freshExisting)}).`
        );
      } else if (freshExisting) {
        setNotice(
          `Đã tải lại trạng thái mới nhất từ máy chủ ngày ${targetDate}: "${STATUS_LABEL[freshExisting.result] || freshExisting.result}".`
        );
      } else {
        setNotice(`Ngày ${targetDate} hiện chưa có bản ghi nào trên máy chủ.`);
      }
    } catch (err) {
      if (
        reloadSavedReqIdRef.current !== reqId ||
        contextEpochRef.current !== startEpoch ||
        writeSeqRef.current !== startWriteSeq ||
        currentDateRef.current !== targetDate
      ) {
        return;
      }
      // Clear approval on failed reload so subsequent edits always re-confirm (A.3-22)
      approvedReloadDiscardVersionRef.current = null;
      const msg =
        err instanceof Error
          ? err.message
          : 'Không tải lại được bản ghi từ máy chủ. Bản nháp vẫn được giữ nguyên.';
      setReloadSavedError(msg);
      setError(msg);
    } finally {
      if (reloadSavedReqIdRef.current === reqId) {
        setReloadingSaved(false);
      }
    }
  }, [applySessionToEditor, editorBinding, getDraftVersion, loadHistoryLogs, sessionDataReady, sessions]);

  // A.3-22: Shared confirmation entry point for BOTH "Tải lại bản đã lưu" AND "Thử lại tải bản đã lưu"
  const requestReloadSaved = useCallback(() => {
    if (interactionLocked || !editorReadyForActive || reloadingSaved) return;
    const currentVersion = getDraftVersion();
    if (
      shouldConfirmReloadDiscard(
        hasUnsavedChanges,
        currentVersion,
        approvedReloadDiscardVersionRef.current
      )
    ) {
      setPendingSwitch({ kind: 'reload_saved', targetDraftVersion: currentVersion });
      return;
    }
    void reloadSavedFromServer();
  }, [editorReadyForActive, getDraftVersion, hasUnsavedChanges, interactionLocked, reloadSavedFromServer, reloadingSaved]);

  const persistCurrentDraft = useCallback(
    (
      nextExercises: WorkoutExerciseLog[],
      nextStatus: WorkoutStatus,
      nextDetailDirty: boolean,
      nextStatusDirty: boolean,
      baseOverride?: { logId: number | null; rowVersion: number | null }
    ) => {
      if (!editorBinding || (!nextDetailDirty && !nextStatusDirty)) return false;
      return storeCurrentDraft({
        accountKey: editorBinding.accountKey,
        planScopeKey: planScopeKeyRef.current,
        workoutDate: editorBinding.workoutDate,
        sessionKey: editorBinding.sessionKey,
        exerciseLogs: cloneExerciseLogs(nextExercises),
        sessionStatus: nextStatus,
        detailDirty: nextDetailDirty,
        statusDirty: nextStatusDirty,
        baseLogId: baseOverride ? baseOverride.logId : editorBinding.existingLogId,
        baseRowVersion: baseOverride ? baseOverride.rowVersion : editorBinding.existingRowVersion,
      });
    },
    [editorBinding, storeCurrentDraft]
  );

  const restoreRecoverableDraft = useCallback(() => {
    if (!recoverableDraft || interactionLocked) return;
    const draft = recoverableDraft;
    currentDraftRef.current = draft;
    bumpDetailVersion();
    bumpStatusVersion();
    approvedReloadDiscardVersionRef.current = null;
    setExerciseLogs(cloneExerciseLogs(draft.exerciseLogs));
    setSessionStatus(draft.sessionStatus);
    setDetailDirtySynced(draft.detailDirty);
    setStatusDirtySynced(draft.statusDirty);
    setEditorBinding((prev) => ({
      accountKey: draft.accountKey,
      workoutDate: draft.workoutDate,
      sessionKey: draft.sessionKey,
      existingLogId: draft.baseLogId,
      existingRowVersion: draft.baseRowVersion,
      sourceMode: prev?.sourceMode ?? 'empty',
    }));
    setRecoverableDraft(null);
    setNotice(
      `Đã khôi phục bản nháp cục bộ chưa lưu (${draft.workoutDate}). Nhấn "Lưu nhật ký buổi tập" để ghi lên máy chủ.`
    );
  }, [bumpDetailVersion, bumpStatusVersion, interactionLocked, recoverableDraft, setDetailDirtySynced, setStatusDirtySynced]);

  const discardRecoverableDraft = useCallback(() => {
    if (!recoverableDraft) return;
    removeWorkoutDraft(recoverableDraft);
    setRecoverableDraft(null);
    setNotice('Đã bỏ bản nháp cục bộ và giữ nguyên dữ liệu đã lưu trên máy chủ.');
  }, [recoverableDraft]);

  const confirmPendingSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    if (pendingSwitch.kind === 'reload_saved') {
      const latest = getDraftVersion();
      if (pendingSwitch.targetDraftVersion !== latest) {
        setPendingSwitch({ kind: 'reload_saved', targetDraftVersion: latest });
        setNotice('Bản nháp vừa thay đổi. Hãy xác nhận lại trước khi tải.');
        return;
      }
      approvedReloadDiscardVersionRef.current = latest;
      void reloadSavedFromServer();
      return;
    }
    clearCurrentDraft();
    if (pendingSwitch.kind === 'date') {
      executeSwitchDate(pendingSwitch.nextDate);
    } else {
      applySessionToEditor(pendingSwitch.nextSession, date, dayLogs);
    }
  }, [applySessionToEditor, clearCurrentDraft, date, dayLogs, executeSwitchDate, getDraftVersion, pendingSwitch, reloadSavedFromServer]);

  const keepDraftAndConfirmPendingSwitch = useCallback(() => {
    if (!pendingSwitch || pendingSwitch.kind === 'reload_saved') return;
    if (!persistCurrentDraft(exerciseLogs, sessionStatus, detailDirtyRef.current, statusDirtyRef.current)) return;
    if (pendingSwitch.kind === 'date') {
      executeSwitchDate(pendingSwitch.nextDate);
    } else {
      applySessionToEditor(pendingSwitch.nextSession, date, dayLogs);
    }
  }, [applySessionToEditor, date, dayLogs, executeSwitchDate, exerciseLogs, pendingSwitch, persistCurrentDraft, sessionStatus]);

  const updateSetField = useCallback(
    (
      exIdx: number,
      setIdx: number,
      field: 'reps' | 'durationSeconds' | 'weightKg',
      rawVal: string
    ) => {
      if (interactionLocked || !editorReadyForActive) return;
      bumpDetailVersion();
      approvedReloadDiscardVersionRef.current = null;
      setRecoverableDraft(null);
      setDetailDirtySynced(true);
      const val = rawVal.trim() === '' ? null : Number(rawVal);
      const nextExercises = exerciseLogs.map((ex, i) => {
        if (i !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, j) => {
            if (j !== setIdx) return s;
            const updatedSet = { ...s, [field]: val };
            const hasPositive = val != null && Number.isFinite(val) && val > 0;
            if (updatedSet.outcome === 'pending' && hasPositive) {
              updatedSet.outcome = 'completed';
            } else if (updatedSet.outcome !== 'skipped' && !hasSetMeasurement(updatedSet)) {
              updatedSet.outcome = 'pending';
            }
            return updatedSet;
          }),
        };
      });
      setExerciseLogs(nextExercises);
      const nextStatus = statusDirtyRef.current
        ? sessionStatus
        : deriveSessionResult(nextExercises);
      if (!statusDirtyRef.current) setSessionStatus(nextStatus);
      persistCurrentDraft(nextExercises, nextStatus, true, statusDirtyRef.current);
    },
    [
      bumpDetailVersion,
      editorReadyForActive,
      exerciseLogs,
      interactionLocked,
      persistCurrentDraft,
      sessionStatus,
      setDetailDirtySynced,
    ]
  );

  const updateSetOutcome = useCallback(
    (
      exIdx: number,
      setIdx: number,
      outcome: 'pending' | 'completed' | 'failed' | 'skipped'
    ) => {
      if (interactionLocked || !editorReadyForActive) return;
      bumpDetailVersion();
      approvedReloadDiscardVersionRef.current = null;
      setRecoverableDraft(null);
      setDetailDirtySynced(true);
      const planEx = sessions.find((s) => s.sessionKey === activeSessionKey)?.exercises[exIdx];
      const nextExercises = exerciseLogs.map((ex, i) => {
        if (i !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, j) => {
            if (j !== setIdx) return s;
            const nextSet = { ...s, outcome };
            if (outcome === 'completed' && planEx) {
              const target = parsePlannedTargetValue(planEx);
              if (planEx.prescriptionType === 'duration' && !(nextSet.durationSeconds && nextSet.durationSeconds > 0)) {
                nextSet.durationSeconds = target;
              } else if (planEx.prescriptionType === 'reps' && !(nextSet.reps && nextSet.reps > 0)) {
                nextSet.reps = target;
              }
            }
            return nextSet;
          }),
        };
      });
      setExerciseLogs(nextExercises);
      const nextStatus = statusDirtyRef.current
        ? sessionStatus
        : deriveSessionResult(nextExercises);
      if (!statusDirtyRef.current) setSessionStatus(nextStatus);
      persistCurrentDraft(nextExercises, nextStatus, true, statusDirtyRef.current);
    },
    [
      activeSessionKey,
      bumpDetailVersion,
      editorReadyForActive,
      exerciseLogs,
      interactionLocked,
      persistCurrentDraft,
      sessionStatus,
      sessions,
      setDetailDirtySynced,
    ]
  );

  const markExerciseAllCompleted = useCallback(
    (exIdx: number) => {
      if (interactionLocked || !editorReadyForActive) return;
      const planEx = sessions.find((s) => s.sessionKey === activeSessionKey)?.exercises[exIdx];
      bumpDetailVersion();
      approvedReloadDiscardVersionRef.current = null;
      setRecoverableDraft(null);
      setDetailDirtySynced(true);
      const nextExercises = exerciseLogs.map((ex, i) => {
        if (i !== exIdx) return ex;
        const target = planEx ? parsePlannedTargetValue(planEx) : 10;
        return {
          ...ex,
          result: 'completed' as const,
          sets: ex.sets.map((s) => ({
            ...s,
            outcome: 'completed' as const,
            durationSeconds:
              planEx?.prescriptionType === 'duration'
                ? s.durationSeconds != null && s.durationSeconds > 0
                  ? s.durationSeconds
                  : target
                : s.durationSeconds,
            reps:
              !planEx || planEx.prescriptionType === 'reps'
                ? s.reps != null && s.reps > 0
                  ? s.reps
                  : target
                : s.reps,
          })),
        };
      });
      setExerciseLogs(nextExercises);
      const nextStatus = statusDirtyRef.current
        ? sessionStatus
        : deriveSessionResult(nextExercises);
      if (!statusDirtyRef.current) setSessionStatus(nextStatus);
      persistCurrentDraft(nextExercises, nextStatus, true, statusDirtyRef.current);
    },
    [
      activeSessionKey,
      bumpDetailVersion,
      editorReadyForActive,
      exerciseLogs,
      interactionLocked,
      persistCurrentDraft,
      sessionStatus,
      sessions,
      setDetailDirtySynced,
    ]
  );

  const applySuggestedWeight = useCallback(
    (exIdx: number, weightKg: number) => {
      if (interactionLocked || !editorReadyForActive) return;
      if (!exerciseLogs[exIdx].sets.some(s => s.outcome === 'pending' && s.weightKg == null)) return;
      bumpDetailVersion();
      approvedReloadDiscardVersionRef.current = null;
      setRecoverableDraft(null);
      setDetailDirtySynced(true);
      const nextExercises = exerciseLogs.map((ex, i) => {
        if (i !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.outcome === 'pending' && s.weightKg == null ? { ...s, weightKg } : s
          ),
        };
      });
      setExerciseLogs(nextExercises);
      persistCurrentDraft(nextExercises, sessionStatus, true, statusDirtyRef.current);
      setNotice(`Đã điền ${weightKg} kg vào các hiệp trống. Ghi số lần hoặc xác nhận từng hiệp sau khi tập.`);
    },
    [
      bumpDetailVersion,
      editorReadyForActive,
      exerciseLogs,
      interactionLocked,
      persistCurrentDraft,
      sessionStatus,
      setDetailDirtySynced,
    ]
  );

  const updateSessionStatus = useCallback(
    (nextStatus: WorkoutStatus) => {
      if (interactionLocked || !editorReadyForActive) return;
      bumpStatusVersion();
      approvedReloadDiscardVersionRef.current = null;
      setRecoverableDraft(null);
      setStatusDirtySynced(true);
      setSessionStatus(nextStatus);
      persistCurrentDraft(exerciseLogs, nextStatus, detailDirtyRef.current, true);
    },
    [
      bumpStatusVersion,
      editorReadyForActive,
      exerciseLogs,
      interactionLocked,
      persistCurrentDraft,
      setStatusDirtySynced,
    ]
  );

  const runWithBusy = useCallback(async (fn: () => Promise<void>) => {
    activeWritesRef.current += 1;
    setBusy(true);
    try {
      await fn();
    } finally {
      activeWritesRef.current = Math.max(0, activeWritesRef.current - 1);
      setBusy(activeWritesRef.current > 0);
    }
  }, []);

  const saveDuration = async (log: RemoteWorkoutLog, minutes: number | null) => {
    const id = log.workout_log_id;
    if (interactionLocked || hasUnsavedChanges || recoverableDraft || visibleConflict ||
        !editorReadyForActive || !log.row_version || editorBinding?.existingLogId !== id ||
        editorBinding.existingRowVersion !== log.row_version) return;
    const epoch = contextEpochRef.current;
    writeSeqRef.current += 1;
    invalidateInFlightReads();
    await runWithBusy(async () => {
      setError('');
      try {
        const patch = await api<Pick<RemoteWorkoutLog, 'actual_duration_seconds' | 'row_version'>>(
          '/workout-logs/' + id + '/duration', 'PUT',
          { minutes, expected_row_version: log.row_version }
        );
        if (contextEpochRef.current !== epoch) return;
        const update = (rows: RemoteWorkoutLog[]) => rows.map(row =>
          row.workout_log_id === id && row.row_version === log.row_version ? { ...row, ...patch } : row);
        setDayLogs(update);
        setHistoryLogs(update);
        setEditorBinding(prev => prev?.existingLogId === id && prev.existingRowVersion === log.row_version
          ? { ...prev, existingRowVersion: patch.row_version ?? null } : prev);
        setNotice(minutes ? 'Đã lưu thời lượng thực tế.' : 'Đã xóa thời lượng thực tế.');
      } catch (err) {
        if (contextEpochRef.current === epoch) setError(err instanceof Error ? err.message : 'Chưa lưu được thời lượng.');
      }
    });
  };

  const refreshConflictLatest = useCallback(
    async (
      targetDate: string,
      sessionObj: PlannedSession,
      initialConflict?: Omit<ConflictState, 'fetchStatus' | 'fetchError' | 'latestServerLog'>
    ) => {
      const reqId = ++conflictReqIdRef.current;
      const startEpoch = contextEpochRef.current;
      const startWriteSeq = writeSeqRef.current;
      if (initialConflict) {
        setConflictState({
          ...initialConflict,
          fetchStatus: 'loading',
          fetchError: '',
          latestServerLog: null,
        });
      } else {
        setConflictState((prev) =>
          prev && prev.workoutDate === targetDate && prev.sessionKey === sessionObj.sessionKey
            ? { ...prev, fetchStatus: 'loading', fetchError: '' }
            : prev
        );
      }

      try {
        const rows = await getWorkoutLogs({ workoutDate: targetDate });
        if (
          conflictReqIdRef.current !== reqId ||
          contextEpochRef.current !== startEpoch ||
          writeSeqRef.current !== startWriteSeq ||
          currentDateRef.current !== targetDate
        ) {
          return;
        }
        setDayLogs(rows);
        setLoadedDate(targetDate);
        setDayLogsStatusSynced('ready');
        // A.3-24: Sync history list when conflict comparison refreshes latest server record
        void loadHistoryLogs({ silent: true });

        const latest = findExistingForSession(sessionObj, targetDate, rows) ?? null;
        setConflictState((prev) =>
          prev && prev.workoutDate === targetDate && prev.sessionKey === sessionObj.sessionKey
            ? { ...prev, fetchStatus: 'ready', fetchError: '', latestServerLog: latest }
            : prev
        );
      } catch (err) {
        if (
          conflictReqIdRef.current !== reqId ||
          contextEpochRef.current !== startEpoch ||
          writeSeqRef.current !== startWriteSeq ||
          currentDateRef.current !== targetDate
        ) {
          return;
        }
        setConflictState((prev) =>
          prev && prev.workoutDate === targetDate && prev.sessionKey === sessionObj.sessionKey
            ? {
                ...prev,
                fetchStatus: 'error',
                fetchError:
                  err instanceof Error
                    ? err.message
                    : 'Không tải được bản ghi mới nhất từ máy chủ.',
              }
            : prev
        );
      }
    },
    [loadHistoryLogs]
  );

  // Unified write pipeline used by initial submit, quick status actions, AND conflict retries (A.3-21)
  const executeOperation = useCallback(
    async (op: PendingWorkoutOperation, opts?: { fromConflictResolve?: boolean }) => {
      if (op.accountKey !== accountKeyRef.current || op.workoutDate !== currentDateRef.current) {
        setPendingQuickAction(null);
        setError('Ngữ cảnh ngày hoặc tài khoản đã thay đổi. Vui lòng thử lại.');
        return;
      }

      let payload;
      try {
        payload = buildWorkoutLogCreatePayload(op);
      } catch (validationErr) {
        setError(
          validationErr instanceof Error
            ? validationErr.message
            : 'Dữ liệu buổi tập chưa hợp lệ.'
        );
        return;
      }

      const targetDate = op.workoutDate;
      const startEpoch = contextEpochRef.current;
      const isActiveSession = activeSessionKeyRef.current === op.sessionKey;

      // A.3-23b: Invalidate ALL in-flight reads BEFORE sending any write!
      writeSeqRef.current += 1;
      invalidateInFlightReads();

      await runWithBusy(async () => {
        setError('');
        setNotice('');
        try {
          const res = await createWorkoutLog(payload);
          writeSeqRef.current += 1;
          approvedReloadDiscardVersionRef.current = null;
          applyFreshHistoryFromWrite(res.logs);

          if (currentDateRef.current !== targetDate || contextEpochRef.current !== startEpoch) {
            return;
          }

          const nextDayLogs =
            res.day_logs ??
            res.logs.filter((l) => String(l.workout_date).slice(0, 10) === targetDate);
          setDayLogs(nextDayLogs);
          setLoadedDate(targetDate);
          setDayLogsStatusSynced('ready');
          setPendingQuickAction(null);
          setConflictState(null);

          const stillSameActiveSession =
            isActiveSession && activeSessionKeyRef.current === op.sessionKey;
          const draftScope = {
            accountKey: op.accountKey,
            planScopeKey: planScopeKeyRef.current,
            workoutDate: targetDate,
            sessionKey: op.sessionKey,
          };

          if (op.actionType === 'save_detailed') {
            if (stillSameActiveSession) {
              applySessionToEditor(op.session, targetDate, nextDayLogs, { clearDraft: true });
              setNotice(
                `Đã lưu nhật ký chi tiết ngày ${targetDate} (mức tạ bỏ trống để là chưa có thông tin).`
              );
            }
            return;
          }

          const editedSinceConfirm = detailEditVersionRef.current !== op.confirmedDetailVersion;
          const shouldDiscardDraft =
            op.actionType === 'quick_status_discard_draft' && !editedSinceConfirm;
          const shouldKeepDraft =
            stillSameActiveSession &&
            !shouldDiscardDraft &&
            (detailDirtyRef.current || editedSinceConfirm);

          if (stillSameActiveSession) {
            const updated = findExistingForSession(op.session, targetDate, nextDayLogs);
            const nextBoundId = updated ? updated.workout_log_id : res.workout_log_id;
            const nextBoundVer = updated?.row_version ?? null;
            setSessionStatus(op.targetResult);
            setStatusDirtySynced(false);
            if (shouldDiscardDraft) {
              setDetailDirtySynced(false);
            }
            if (!shouldKeepDraft) {
              clearCurrentDraft();
              setExerciseLogs(buildExerciseLogsFromServerOrPlan(op.session, updated ?? null));
            } else {
              // L06 x 26b: Persist kept detail draft bound to the newly saved server ID/version
              storeCurrentDraft({
                ...draftScope,
                exerciseLogs: cloneExerciseLogs(exerciseLogsRef.current),
                sessionStatus: op.targetResult,
                detailDirty: true,
                statusDirty: false,
                baseLogId: nextBoundId,
                baseRowVersion: nextBoundVer,
              });
            }
            setEditorBinding({
              accountKey: accountKeyRef.current,
              workoutDate: targetDate,
              sessionKey: op.sessionKey,
              existingLogId: nextBoundId,
              existingRowVersion: nextBoundVer,
              sourceMode: isDetailedServerLog(updated) ? 'detailed' : 'quick',
            });
          }

          if (shouldKeepDraft) {
            setNotice(
              `Đã đổi trạng thái buổi ngày ${targetDate} sang "${STATUS_LABEL[op.targetResult] || op.targetResult}". Các hiệp/mức tạ bạn đang nhập VẪN CHƯA ĐƯỢC LƯU (bản nháp vẫn được giữ).`
            );
          } else {
            setNotice(
              res.preserved_detailed
                ? `Đã đổi trạng thái buổi ngày ${targetDate} sang "${STATUS_LABEL[op.targetResult] || op.targetResult}" và giữ nguyên toàn bộ các hiệp chi tiết, ghi chú đã lưu.`
                : `Đã lưu trạng thái "${STATUS_LABEL[op.targetResult] || op.targetResult}" cho ${op.session.dayLabel} (${targetDate}).`
            );
          }
        } catch (err) {
          if (currentDateRef.current !== targetDate || contextEpochRef.current !== startEpoch) {
            return;
          }
          if (err instanceof WorkoutLogApiError && err.status === 409) {
            if (isActiveSession || opts?.fromConflictResolve) {
              setPendingQuickAction(null);
              setError('');
              setNotice('');
              void refreshConflictLatest(targetDate, op.session, {
                accountKey: op.accountKey,
                workoutDate: targetDate,
                sessionKey: op.sessionKey,
                session: op.session,
                operation: op,
                staleLogId: op.expectedLogId,
                staleRowVersion: op.expectedRowVersion,
                reason: err.reason,
                message: err.message,
              });
            } else {
              setPendingQuickAction(null);
              setError(err.message);
              void loadDayLogs(targetDate, { preserveError: true });
            }
            return;
          }
          if (!opts?.fromConflictResolve) {
            setPendingQuickAction(null);
          }
          setError(err instanceof Error ? err.message : 'Không lưu được buổi tập.');
        }
      });
    },
    [
      applyFreshHistoryFromWrite,
      clearCurrentDraft,
      storeCurrentDraft,
      applySessionToEditor,
      invalidateInFlightReads,
      loadDayLogs,
      refreshConflictLatest,
      runWithBusy,
      setDetailDirtySynced,
      setStatusDirtySynced,
    ]
  );

  const handleSaveDetailed = useCallback(
    async (opts?: { overrideResult?: WorkoutStatus }) => {
      if (interactionLocked || !editorReadyForActive || !editorBinding || activeSessionHasConflict) {
        return;
      }
      const sessionObj = sessions.find((s) => s.sessionKey === editorBinding.sessionKey);
      if (!sessionObj) return;

      const resultToSave = opts?.overrideResult ?? sessionStatus;
      const existing = findExistingForSession(sessionObj, editorBinding.workoutDate, dayLogs);
      const existingDetailed = existing && isDetailedServerLog(existing);

      if (resultToSave === 'skipped') {
        if (existingDetailed || detailDirtyRef.current) {
          setPendingQuickAction({
            accountKey: editorBinding.accountKey,
            workoutDate: editorBinding.workoutDate,
            sessionKey: editorBinding.sessionKey,
            session: sessionObj,
            result: 'skipped',
            existingLogId: existing ? existing.workout_log_id : null,
            existingRowVersion: existing?.row_version ?? null,
            existing: existing ?? null,
            hasUnsavedDetailDraft: detailDirtyRef.current,
            openedDetailVersion: detailEditVersionRef.current,
            openedStatusVersion: statusEditVersionRef.current,
          });
          return;
        }
        await executeOperation({
          accountKey: editorBinding.accountKey,
          workoutDate: editorBinding.workoutDate,
          sessionKey: editorBinding.sessionKey,
          session: sessionObj,
          actionType: 'quick_status_only',
          targetResult: 'skipped',
          writeMode: existing ? 'update_existing' : 'create_only',
          expectedLogId: existing ? existing.workout_log_id : null,
          expectedRowVersion: existing ? (existing.row_version ?? 1) : null,
          preserveDetailedOnServer: false,
          confirmedExercises: cloneExerciseLogs(exerciseLogs),
          confirmedDetailVersion: detailEditVersionRef.current,
          confirmedStatusVersion: statusEditVersionRef.current,
        });
        return;
      }

      if (!hasValidWorkoutSet(exerciseLogs)) {
        setError(
          'Vui lòng nhập ít nhất một hiệp hợp lệ (số lần lặp, giây hoặc mức tạ > 0) trước khi lưu.'
        );
        return;
      }

      const effectiveLogId = editorBinding.existingLogId;
      await executeOperation({
        accountKey: editorBinding.accountKey,
        workoutDate: editorBinding.workoutDate,
        sessionKey: editorBinding.sessionKey,
        session: sessionObj,
        actionType: 'save_detailed',
        targetResult: resultToSave,
        writeMode: effectiveLogId !== null ? 'update_existing' : 'create_only',
        expectedLogId: effectiveLogId,
        expectedRowVersion: effectiveLogId !== null ? (editorBinding.existingRowVersion ?? 1) : null,
        preserveDetailedOnServer: false,
        confirmedExercises: cloneExerciseLogs(exerciseLogs),
        confirmedDetailVersion: detailEditVersionRef.current,
        confirmedStatusVersion: statusEditVersionRef.current,
      });
    },
    [
      activeSessionHasConflict,
      dayLogs,
      editorBinding,
      editorReadyForActive,
      executeOperation,
      exerciseLogs,
      interactionLocked,
      sessionStatus,
      sessions,
    ]
  );

  const handleQuickComplete = useCallback(
    async (s: PlannedSession, result: 'completed' | 'skipped') => {
      if (interactionLocked) return;
      const isActiveSession = activeSessionKey === s.sessionKey;
      if (isActiveSession && (activeSessionHasConflict || recoverableDraft)) return;

      const targetDate = date;
      const existing = findExistingForSession(s, targetDate, dayLogs);
      const hasDetailedServer = isDetailedServerLog(existing);
      const hasUnsavedDraftOnTarget = isActiveSession && detailDirtyRef.current;

      if (hasDetailedServer || hasUnsavedDraftOnTarget) {
        setError('');
        setNotice('');
        setPendingQuickAction({
          accountKey,
          workoutDate: targetDate,
          sessionKey: s.sessionKey,
          session: s,
          result,
          existingLogId: existing ? existing.workout_log_id : null,
          existingRowVersion: existing?.row_version ?? null,
          existing: existing ?? null,
          hasUnsavedDetailDraft: hasUnsavedDraftOnTarget,
          openedDetailVersion: detailEditVersionRef.current,
          openedStatusVersion: statusEditVersionRef.current,
        });
        return;
      }

      await executeOperation({
        accountKey,
        workoutDate: targetDate,
        sessionKey: s.sessionKey,
        session: s,
        actionType: 'quick_status_only',
        targetResult: result,
        writeMode: existing ? 'update_existing' : 'create_only',
        expectedLogId: existing ? existing.workout_log_id : null,
        expectedRowVersion: existing ? (existing.row_version ?? 1) : null,
        preserveDetailedOnServer: false,
        confirmedExercises: cloneExerciseLogs(exerciseLogs),
        confirmedDetailVersion: detailEditVersionRef.current,
        confirmedStatusVersion: statusEditVersionRef.current,
      });
    },
    [
      accountKey,
      activeSessionHasConflict,
      activeSessionKey,
      date,
      dayLogs,
      executeOperation,
      exerciseLogs,
      interactionLocked,
      recoverableDraft,
    ]
  );

  const confirmQuickStatus = useCallback(
    async (mode: 'status_only' | 'discard_draft' | 'save_detailed_completed') => {
      if (!visiblePendingQuick) return;
      const target = visiblePendingQuick;
      if (mode === 'save_detailed_completed') {
        await handleSaveDetailed({ overrideResult: 'completed' });
        return;
      }
      const serverHasDetails = isDetailedServerLog(target.existing);
      await executeOperation({
        accountKey: target.accountKey,
        workoutDate: target.workoutDate,
        sessionKey: target.sessionKey,
        session: target.session,
        actionType: mode === 'discard_draft' ? 'quick_status_discard_draft' : 'quick_status_only',
        targetResult: target.result,
        writeMode: target.existingLogId !== null ? 'update_existing' : 'create_only',
        expectedLogId: target.existingLogId,
        expectedRowVersion: target.existingLogId !== null ? (target.existingRowVersion ?? 1) : null,
        preserveDetailedOnServer: serverHasDetails,
        confirmedExercises: cloneExerciseLogs(exerciseLogs),
        confirmedDetailVersion: target.openedDetailVersion,
        confirmedStatusVersion: target.openedStatusVersion,
      });
    },
    [executeOperation, exerciseLogs, handleSaveDetailed, visiblePendingQuick]
  );

  const retryConflictOperation = useCallback(
    async (opts?: {
      useLiveDraft?: boolean;
      overrideActionType?: 'save_detailed' | 'quick_status_only' | 'quick_status_discard_draft';
      overrideResult?: WorkoutStatus;
    }) => {
      if (!visibleConflict || visibleConflict.fetchStatus !== 'ready') return;
      const latest = visibleConflict.latestServerLog;
      const baseOp = visibleConflict.operation;
      let updatedDraft:
        | {
            exercises: WorkoutExerciseLog[];
            actionType: 'save_detailed' | 'quick_status_only' | 'quick_status_discard_draft';
            targetResult: WorkoutStatus;
            detailVersion: number;
            statusVersion: number;
          }
        | undefined;

      if (opts?.useLiveDraft) {
        const liveResolution = resolveConflictLiveDraftTarget({
          baseOp,
          liveStatus: sessionStatus,
          liveDetailVersion: detailEditVersionRef.current,
          liveStatusVersion: statusEditVersionRef.current,
        });
        const resolvedActionType =
          opts.overrideActionType ??
          (liveResolution.mode === 'quick_status_skipped'
            ? 'quick_status_only'
            : baseOp.actionType);
        const resolvedTargetResult =
          opts.overrideResult ??
          (liveResolution.mode === 'quick_status_skipped'
            ? 'skipped'
            : liveResolution.targetResult);

        updatedDraft = {
          exercises: exerciseLogs,
          actionType: resolvedActionType,
          targetResult: resolvedTargetResult,
          detailVersion: detailEditVersionRef.current,
          statusVersion: statusEditVersionRef.current,
        };
      }

      const retargeted = retargetOperationForConflict(baseOp, latest, updatedDraft);
      await executeOperation(retargeted, { fromConflictResolve: true });
    },
    [executeOperation, exerciseLogs, sessionStatus, visibleConflict]
  );

  const discardConflictAndLoadLatest = useCallback(() => {
    if (!visibleConflict) return;
    applySessionToEditor(visibleConflict.session, visibleConflict.workoutDate, dayLogs, { clearDraft: true });
    void loadHistoryLogs({ silent: true });
  }, [applySessionToEditor, dayLogs, loadHistoryLogs, visibleConflict]);

  const handleDelete = useCallback(
    async (workoutLogId: number, logDate: string) => {
      // 27: Do not delete while a day-load GET is in flight, preventing stale invalidation from stalling the editor.
      if (busy || dayLogsStatusRef.current === 'loading') return;
      const activeDate = currentDateRef.current;
      const startEpoch = contextEpochRef.current;
      writeSeqRef.current += 1;
      invalidateInFlightReads();

      await runWithBusy(async () => {
        setError('');
        try {
          await deleteRemoteWorkoutLog(workoutLogId);
          writeSeqRef.current += 1;
          // Invalidate any in-flight history GET and immediately remove deleted row
          historyReqIdRef.current += 1;
          setHistoryLogs((prev) => prev.filter((l) => l.workout_log_id !== workoutLogId));
          setLoadingHistory(false);
          void loadHistoryLogs({ silent: true });

          if (currentDateRef.current === activeDate && contextEpochRef.current === startEpoch) {
            if (logDate.slice(0, 10) === activeDate) {
              const nextDay = dayLogs.filter((l) => l.workout_log_id !== workoutLogId);
              setDayLogs(nextDay);
              if (editorBinding?.existingLogId === workoutLogId && !hasUnsavedChanges) {
                const sess = sessions.find((s) => s.sessionKey === activeSessionKey);
                if (sess) applySessionToEditor(sess, activeDate, nextDay);
              } else if (editorBinding?.existingLogId === workoutLogId && hasUnsavedChanges) {
                setEditorBinding((prev) =>
                  prev
                    ? { ...prev, existingLogId: null, existingRowVersion: null, sourceMode: 'empty' }
                    : prev
                );
              }
            }
          }
        } catch (err) {
          if (currentDateRef.current === activeDate && contextEpochRef.current === startEpoch) {
            setError(err instanceof Error ? err.message : 'Không xóa được bản ghi buổi tập.');
          }
        }
      });
    },
    [
      activeSessionKey,
      applySessionToEditor,
      busy,
      dayLogs,
      editorBinding,
      hasUnsavedChanges,
      invalidateInFlightReads,
      loadHistoryLogs,
      runWithBusy,
      sessions,
    ]
  );

  const conflictLiveDraftResolution =
    visibleConflict &&
    visibleConflict.sessionKey === activeSessionKey &&
    visibleConflict.operation.actionType === 'save_detailed'
      ? resolveConflictLiveDraftTarget({
          baseOp: visibleConflict.operation,
          liveStatus: sessionStatus,
          liveDetailVersion: detailEditVersion,
          liveStatusVersion: statusEditVersion,
        })
      : null;

  const conflictDraftChanged = Boolean(
    conflictLiveDraftResolution &&
      (conflictLiveDraftResolution.detailChanged || conflictLiveDraftResolution.statusChanged)
  );

  const deleteLocked = busy || dayLogsStatus === 'loading';

  return {
    accountKey,
    remoteWorkout,
    workoutError,
    loadingPlan,
    reloadWorkoutPlan,
    sessions,
    historyLogs,
    loadingHistory,
    dayLogs,
    dayLogsStatus,
    dayLogsError,
    dayDataReady,
    daySessions,
    sessionDataReady,
    editorReadyForActive,
    interactionLocked,
    deleteLocked,
    activeSessionHasConflict,
    busy,
    error,
    date,
    activeSessionKey,
    exerciseLogs,
    sessionStatus,
    detailDirty,
    statusDirty,
    hasUnsavedChanges,
    reloadingSaved,
    reloadSavedError,
    notice,
    visiblePendingQuick,
    pendingSwitch,
    visibleConflict,
    conflictDraftChanged,
    conflictLiveDraftResolution,
    recoverableDraft,
    loadDayLogs,
    requestDateChange,
    requestSessionChange,
    requestReloadSaved,
    confirmPendingSwitch,
    keepDraftAndConfirmPendingSwitch,
    cancelPendingSwitch: () => setPendingSwitch(null),
    restoreRecoverableDraft,
    discardRecoverableDraft,
    updateSetField,
    updateSetOutcome,
    markExerciseAllCompleted,
    applySuggestedWeight,
    updateSessionStatus,
    handleSaveDetailed,
    handleQuickComplete,
    confirmQuickStatus,
    saveDuration,
    cancelPendingQuick: () => setPendingQuickAction(null),
    refreshConflictLatest,
    retryConflictOperation,
    discardConflictAndLoadLatest,
    handleDelete,
  };
}
