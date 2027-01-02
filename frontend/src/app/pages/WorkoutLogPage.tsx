import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router';
import {
  AlertTriangle,
  Check,
  Dumbbell,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { session, type RemoteWorkoutLog } from '../../api/health';
import { today } from '../../api/profile';
import type { PlannedSession } from '../../types';
import { useWorkoutLogController } from './useWorkoutLogController';
import { useDesktop } from '../useDesktop';
import {
  computeOverloadHint,
  findExistingForSession,
  isDetailedServerLog,
  isRecordedWorkoutSet,
  parsePlannedTargetValue,
  STATUS_LABEL,
  summarizeDetailedLog,
  summarizeDraftSets,
  type WorkoutStatus,
} from './workoutLogState';

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function sessionTiming(s: PlannedSession, date: string) {
  if (!s.scheduledDate) return s.dayLabel;
  if (s.scheduledDate === date) return 'Đúng lịch';
  return (s.scheduledDate < date ? 'Tập bù' : 'Tập sớm') + ' · lịch ' + s.dayLabel;
}

function DurationEditor({ log, disabled, save }: {
  log: RemoteWorkoutLog; disabled: boolean; save: (log: RemoteWorkoutLog, minutes: number | null) => Promise<void>;
}) {
  const saved = log.actual_duration_seconds;
  const [value, setValue] = useState(saved ? String(Math.round(saved / 60)) : '');
  const minutes = Number(value);
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440;
  return (
    <div className="duration-editor">
      <label>Thời lượng thực tế (phút)
        <input type="number" min={1} max={1440} step={1} value={value} placeholder="Chưa ghi"
          disabled={disabled} onChange={e => setValue(e.target.value)} />
      </label>
      <button type="button" className="btn-pill btn-outline btn-sm"
        disabled={disabled || !valid || minutes * 60 === saved}
        onClick={() => void save(log, minutes)}>Lưu thời lượng</button>
      {!!saved && <button type="button" className="btn-pill btn-outline btn-sm"
        disabled={disabled} onClick={() => void save(log, null)}>Xóa thời lượng</button>}
      {value && !valid && <small role="alert">Nhập số phút nguyên từ 1 đến 1440.</small>}
    </div>
  );
}

function WorkoutLogContent() {
  const desktop = useDesktop();
  const location = useLocation();
  const linkedSession = new URLSearchParams(location.search).get('buoi');
  const c = useWorkoutLogController(location.state?.workoutDate, linkedSession);
  const {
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
    editorReadyForActive,
    interactionLocked,
    activeSessionHasConflict,
    busy,
    error,
    date,
    activeSessionKey,
    exerciseLogs,
    sessionStatus,
    detailDirty,
    reloadingSaved,
    reloadSavedError,
    notice,
    visiblePendingQuick,
    pendingSwitch,
    visibleConflict,
    conflictDraftChanged,
    conflictLiveDraftResolution,
    recoverableDraft,
    deleteLocked,
  } = c;

  // Rest timer state (UI-only)
  const [restTotalSec, setRestTotalSec] = useState(60);
  const [restRemainingSec, setRestRemainingSec] = useState(60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerFinished, setTimerFinished] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    if (restRemainingSec <= 0) {
      setTimerRunning(false);
      setTimerFinished(true);
      playBeep();
      return;
    }
    const id = window.setInterval(() => {
      setRestRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setTimerFinished(true);
          playBeep();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, restRemainingSec]);

  const startRestTimer = (seconds: number) => {
    const safe = Math.max(10, Math.min(600, Math.round(seconds || 60)));
    setRestTotalSec(safe);
    setRestRemainingSec(safe);
    setTimerFinished(false);
    setTimerRunning(true);
  };

  const resetRestTimer = () => {
    setTimerRunning(false);
    setTimerFinished(false);
    setRestRemainingSec(restTotalSec);
  };

  const editor = useRef<HTMLElement>(null);
  const initialDate = useRef(date);
  const openedDate = useRef<string | null>(null);
  const handled = useRef('');
  const [requested, setRequested] = useState('');
  const [focus, setFocus] = useState<{ key: string; index: number }>();
  const binding = date + '/' + activeSessionKey;
  const index = focus?.key === binding && exerciseLogs[focus.index] ? focus.index : -1;
  const { requestSessionChange } = c;

  useEffect(() => {
    if (interactionLocked || !editorReadyForActive || handled.current === location.key) return;
    handled.current = location.key;
    const target = sessions.find((s) => s.sessionKey === linkedSession);
    if (target) {
      setRequested(target.sessionKey);
      requestSessionChange(target);
    }
  }, [location, linkedSession, sessions, interactionLocked, editorReadyForActive, requestSessionChange]);

  useEffect(() => {
    if (!editorReadyForActive || pendingSwitch || visibleConflict || visiblePendingQuick || error) return;
    if (openedDate.current === date) return;
    const changed = date !== (openedDate.current ?? initialDate.current);
    openedDate.current = date;
    if (requested || !daySessions.some(({ session }) => session.sessionKey === activeSessionKey)) return;
    const panel = editor.current;
    const exercise = panel?.querySelector<HTMLDetailsElement>('details.exercise-log-block');
    if (exercise) exercise.open = true;
    if (changed) panel?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [date, daySessions, activeSessionKey, editorReadyForActive, requested,
      pendingSwitch, visibleConflict, visiblePendingQuick, error]);

  useEffect(() => {
    if (pendingSwitch || recoverableDraft || visibleConflict || visiblePendingQuick || error) {
      document.querySelector('.training-log [role="alertdialog"], .training-log .workout-draft-banner, .training-log [role="alert"]')
        ?.scrollIntoView({ block: 'center', behavior: 'instant' });
      return;
    }
    if (!requested || requested !== activeSessionKey || !editorReadyForActive) return;
    setRequested('');
    const unfinished = exerciseLogs.findIndex((ex) => ex.sets.some((s) => s.outcome === 'pending'));
    setFocus({ key: binding, index: index >= 0 ? index : Math.max(0, unfinished) });
  }, [requested, activeSessionKey, binding, editorReadyForActive, exerciseLogs, index,
      pendingSwitch, recoverableDraft, visibleConflict, visiblePendingQuick, error]);

  useEffect(() => {
    if (!focus || focus.key !== binding) return;
    const panel = editor.current;
    const exercise = panel?.querySelector<HTMLDetailsElement>('details.exercise-log-block:not([hidden])');
    if (exercise) exercise.open = true;
    const target = desktop ? panel : panel?.querySelector('.workout-day-note, .exercise-switch') ?? panel;
    target?.scrollIntoView({ block: 'start', behavior: 'instant' });
    panel?.focus({ preventScroll: true });
  }, [focus, binding, desktop]);

  useEffect(() => {
    setTimerRunning(false);
    setTimerFinished(false);
    setRestRemainingSec(60);
    setRestTotalSec(60);
    // A deep link may already have queued focus for the new session in this render.
    setFocus((current) => current?.key === binding ? current : undefined);
  }, [binding]);

  const selected = sessions.find((s) => s.sessionKey === activeSessionKey);
  const selectedLog = daySessions.find(({ session }) => session === selected)?.log;
  const openSession = (s: PlannedSession) => {
    setRequested(s.sessionKey);
    requestSessionChange(s);
  };
  const future = date > today();
  const timed = (index: number) => selected?.exercises[index]?.prescriptionType === 'duration';
  const timerPct =
    restTotalSec > 0
      ? Math.min(100, Math.max(0, ((restTotalSec - restRemainingSec) / restTotalSec) * 100))
      : 0;
  const loadIssueMessage = workoutError || dayLogsError;

  return (
    <div className="container page-section daily-log training-log">
      <section className="page-head-block">
        <div>
          <h1>Nhật ký tập luyện thực tế</h1>
          {!future && <p>Chọn Xong nhanh để ghi cả buổi hoặc Ghi từng hiệp để nhập số lần và mức tạ.</p>}
        </div>
        <label className="date-picker-pill">
          <span>Ngày tập</span>
          <input
            type="date"
            disabled={busy}
            value={date}
            onChange={(e) => {
              if (e.target.value) c.requestDateChange(e.target.value);
            }}
          />
        </label>
      </section>

      {future && (
        <p className="null-inline-alert" role="status">
          Bạn đang xem trước lịch tập. Đến ngày tập, bạn có thể ghi kết quả hoặc đánh dấu bỏ qua.
        </p>
      )}
      {(error || reloadSavedError || loadIssueMessage) && (
        <div className="null-inline-alert" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>{error || reloadSavedError || loadIssueMessage}</span>
          {reloadSavedError && !loadIssueMessage && (
            <button
              type="button"
              disabled={busy || reloadingSaved}
              className="btn-pill btn-outline btn-xs"
              style={{ marginLeft: 'auto' }}
              onClick={c.requestReloadSaved}
            >
              Thử lại tải bản đã lưu
            </button>
          )}
          {loadIssueMessage && (
            <button
              type="button"
              disabled={busy}
              className="btn-pill btn-outline btn-xs"
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                if (workoutError) void reloadWorkoutPlan();
                if (dayLogsStatus === 'error') void c.loadDayLogs(date);
              }}
            >
              Thử lại
            </button>
          )}
        </div>
      )}

      {pendingSwitch && (
        <div className="inline-confirm-card info" role="alertdialog" aria-label="Thay đổi chưa lưu">
          <b>
            <AlertTriangle size={15} /> Bạn có thay đổi chưa lưu ở ngày {date}
          </b>
          <p>
            {pendingSwitch.kind === 'reload_saved' ? (
              <>
                Nếu tải lại bản đã lưu từ máy chủ, các chỉnh sửa chưa lưu hiện tại sẽ bị bỏ.
              </>
            ) : (
              <>
                Nếu chuyển sang{' '}
                <b>
                  {pendingSwitch.kind === 'date'
                    ? `ngày ${pendingSwitch.nextDate}`
                    : `${pendingSwitch.nextSession.dayLabel}: ${pendingSwitch.nextSession.name}`}
                </b>
                , các chỉnh sửa chưa lưu hiện tại sẽ bị bỏ để tránh mang dữ liệu cũ sang buổi khác.
              </>
            )}
          </p>
          <div className="inline-confirm-actions">
            {pendingSwitch.kind !== 'reload_saved' && (
              <button
                type="button"
                disabled={busy}
                className="btn-pill btn-forest btn-xs"
                onClick={c.keepDraftAndConfirmPendingSwitch}
              >
                Giữ bản nháp và chuyển
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              className="btn-pill btn-forest-soft btn-xs"
              onClick={c.confirmPendingSwitch}
            >
              {pendingSwitch.kind === 'reload_saved'
                ? 'Bỏ thay đổi và tải lại bản đã lưu'
                : 'Bỏ thay đổi và chuyển'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="btn-pill btn-outline btn-xs"
              onClick={() => { setRequested(''); c.cancelPendingSwitch(); }}
            >
              Ở lại để lưu
            </button>
          </div>
        </div>
      )}

      {recoverableDraft && (() => {
        const activeSess = sessions.find((s) => s.sessionKey === activeSessionKey);
        const serverExisting = activeSess ? findExistingForSession(activeSess, date, dayLogs) : undefined;
        const serverChanged =
          (serverExisting?.workout_log_id ?? null) !== recoverableDraft.baseLogId ||
          (serverExisting?.row_version ?? null) !== recoverableDraft.baseRowVersion;
        return (
          <div
            className="inline-confirm-card info workout-draft-banner"
            role="region"
            aria-label="Bản nháp cục bộ chưa lưu"
          >
            <b>
              <AlertTriangle size={15} /> Có bản nháp cục bộ chưa lưu cho buổi ngày {recoverableDraft.workoutDate}
            </b>
            <p>
              Đang hiển thị dữ liệu thật từ máy chủ
              {serverExisting
                ? ` (#${serverExisting.workout_log_id}, v${serverExisting.row_version ?? 1} · ${STATUS_LABEL[serverExisting.result] || serverExisting.result})`
                : ' (chưa có bản ghi nào)'}
              . Bản nháp trên trình duyệt: <b>{summarizeDraftSets(recoverableDraft.exerciseLogs)}</b> ·
              trạng thái <b>{STATUS_LABEL[recoverableDraft.sessionStatus] || recoverableDraft.sessionStatus}</b>.
              {' '}Chọn tiếp tục hoặc bỏ bản nháp trước khi sửa buổi này.
              {serverChanged && (
                <> Lưu ý: bản máy chủ đã thay đổi sau khi lưu nháp — khi lưu lại hệ thống sẽ đối chiếu xung đột.</>
              )}
            </p>
            <div className="inline-confirm-actions">
              <button
                type="button"
                disabled={interactionLocked}
                className="btn-pill btn-forest btn-xs"
                onClick={c.restoreRecoverableDraft}
              >
                Tiếp tục bản nháp
              </button>
              <button
                type="button"
                disabled={busy}
                className="btn-pill btn-outline btn-xs"
                onClick={c.discardRecoverableDraft}
              >
                Bỏ bản nháp này
              </button>
            </div>
          </div>
        );
      })()}

      {visibleConflict && (() => {
        const op = visibleConflict.operation;
        const isQuickConflict = op.actionType !== 'save_detailed';
        const latest = visibleConflict.latestServerLog;
        const latestHasDetails = isDetailedServerLog(latest);
        const showDraftContext = detailDirty && visibleConflict.sessionKey === activeSessionKey;
        return (
          <div className="inline-confirm-card" role="alertdialog" aria-label="Xung đột phiên bản buổi tập">
            <b>
              <AlertTriangle size={15} /> Xung đột dữ liệu buổi "{visibleConflict.session.name}" ngày{' '}
              {visibleConflict.workoutDate}
            </b>
            <p>
              {visibleConflict.message}{' '}
              {isQuickConflict ? (
                showDraftContext ? (
                  <>
                    Thao tác trước đó là chỉ đổi trạng thái sang{' '}
                    <b>{STATUS_LABEL[op.targetResult] || op.targetResult}</b> (không thay hiệp/tạ).
                    Bản nháp của bạn (<b>{summarizeDraftSets(exerciseLogs)}</b>) vẫn được giữ nguyên.
                  </>
                ) : (
                  <>
                    Thao tác trước đó là chỉ đổi trạng thái sang{' '}
                    <b>{STATUS_LABEL[op.targetResult] || op.targetResult}</b> (không lấy hiệp mặc định để ghi đè dữ liệu máy chủ).
                  </>
                )
              ) : (
                <>
                  Thao tác trước đó dự định lưu chi tiết với trạng thái{' '}
                  <b>{STATUS_LABEL[op.targetResult] || op.targetResult}</b> (
                  <b>{summarizeDraftSets(op.confirmedExercises)}</b>). Nút Lưu thường đã tạm khóa để
                  tránh ghi đè bằng mã bản ghi cũ
                  {visibleConflict.staleLogId ? ` (#${visibleConflict.staleLogId})` : ''}.
                </>
              )}
            </p>

            {conflictDraftChanged && conflictLiveDraftResolution && (
              <p className="muted-line" style={{ color: '#9a3412', fontWeight: 600 }}>
                {conflictLiveDraftResolution.mode === 'quick_status_skipped' ? (
                  <>
                    Bạn vừa đổi trạng thái sang <b>Bỏ qua</b> sau khi xung đột xảy ra (bản nháp:{' '}
                    <b>{summarizeDraftSets(exerciseLogs)}</b>). Thao tác Bỏ qua chỉ đổi trạng thái,
                    không lưu các hiệp chi tiết; vui lòng chọn giữ hoặc bỏ bản nháp.
                  </>
                ) : (
                  <>
                    Bạn vừa chỉnh sửa bản nháp sau khi xung đột xảy ra (
                    <b>{summarizeDraftSets(exerciseLogs)}</b> · trạng thái sắp gửi:{' '}
                    <b>
                      {STATUS_LABEL[conflictLiveDraftResolution.targetResult] ||
                        conflictLiveDraftResolution.targetResult}
                    </b>
                    ). Vui lòng xác nhận lại nội dung đã cập nhật trước khi gửi lên máy chủ.
                  </>
                )}
              </p>
            )}

            {visibleConflict.fetchStatus === 'loading' ? (
              <p className="muted-line">Đang tải bản ghi mới nhất từ máy chủ để đối chiếu...</p>
            ) : visibleConflict.fetchStatus === 'error' ? (
              <>
                <p className="muted-line">{visibleConflict.fetchError}</p>
                <div className="inline-confirm-actions">
                  <button
                    type="button"
                    disabled={busy}
                    className="btn-pill btn-forest btn-xs"
                    onClick={() =>
                      void c.refreshConflictLatest(
                        visibleConflict.workoutDate,
                        visibleConflict.session
                      )
                    }
                  >
                    Tải lại bản mới nhất
                  </button>
                </div>
              </>
            ) : latest ? (
              <>
                <p>
                  Bản hiện hành trên máy chủ: <b>#{latest.workout_log_id}</b> (v
                  {latest.row_version ?? 1}) ·{' '}
                  <b>{STATUS_LABEL[latest.result] || latest.result}</b> ·{' '}
                  {latest.recording_mode === 'quick'
                    ? 'Chế độ nhanh (không có hiệp)'
                    : summarizeDetailedLog(latest)}
                  .
                </p>
                <div className="inline-confirm-actions">
                  {isQuickConflict ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-forest btn-xs"
                        onClick={() => void c.retryConflictOperation()}
                      >
                        Xác nhận chỉ đổi trạng thái bản #{latest.workout_log_id} sang "
                        {STATUS_LABEL[op.targetResult] || op.targetResult}"
                        {latestHasDetails ? ' (giữ nguyên các hiệp)' : ''}
                      </button>
                      {op.targetResult === 'completed' && showDraftContext && (
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest-soft btn-xs"
                          onClick={() =>
                            void c.retryConflictOperation({
                              useLiveDraft: true,
                              overrideActionType: 'save_detailed',
                              overrideResult: 'completed',
                            })
                          }
                        >
                          Lưu chi tiết bản nháp và hoàn thành lên bản #{latest.workout_log_id}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-outline btn-xs"
                        onClick={c.discardConflictAndLoadLatest}
                      >
                        {showDraftContext
                          ? 'Tải bản mới từ máy chủ (bỏ nháp)'
                          : 'Hủy và tải bản mới (không ghi)'}
                      </button>
                    </>
                  ) : (
                    <>
                      {conflictDraftChanged && conflictLiveDraftResolution ? (
                        conflictLiveDraftResolution.mode === 'quick_status_skipped' ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              className="btn-pill btn-forest btn-xs"
                              onClick={() =>
                                void c.retryConflictOperation({
                                  useLiveDraft: true,
                                  overrideActionType: 'quick_status_only',
                                  overrideResult: 'skipped',
                                })
                              }
                            >
                              Chỉ đổi trạng thái bản #{latest.workout_log_id} sang "Bỏ qua", giữ bản nháp
                              {latestHasDetails ? ' (giữ nguyên các hiệp)' : ''}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              className="btn-pill btn-outline btn-xs"
                              onClick={() =>
                                void c.retryConflictOperation({
                                  useLiveDraft: true,
                                  overrideActionType: 'quick_status_discard_draft',
                                  overrideResult: 'skipped',
                                })
                              }
                            >
                              Bỏ nháp và chỉ đổi trạng thái bản #{latest.workout_log_id} sang "Bỏ qua"
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            className="btn-pill btn-forest btn-xs"
                            onClick={() =>
                              void c.retryConflictOperation({ useLiveDraft: true })
                            }
                          >
                            Xác nhận áp dụng bản nháp đã cập nhật lên bản #{latest.workout_log_id}
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest btn-xs"
                          onClick={() => void c.retryConflictOperation()}
                        >
                          Áp dụng bản nháp lên bản mới (#{latest.workout_log_id})
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-outline btn-xs"
                        onClick={c.discardConflictAndLoadLatest}
                      >
                        Tải bản mới từ máy chủ (bỏ nháp)
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    className="btn-pill btn-outline btn-xs"
                    onClick={() =>
                      void c.refreshConflictLatest(
                        visibleConflict.workoutDate,
                        visibleConflict.session
                      )
                    }
                  >
                    Làm mới đối chiếu
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Bản ghi cũ
                  {visibleConflict.staleLogId ? ` #${visibleConflict.staleLogId}` : ''} đã bị xóa ở
                  phiên khác nên hiện không còn bản đang hoạt động.
                </p>
                <div className="inline-confirm-actions">
                  {isQuickConflict ? (
                    <button
                      type="button"
                      disabled={busy}
                      className="btn-pill btn-forest btn-xs"
                      onClick={() => void c.retryConflictOperation()}
                    >
                      Tạo mới trạng thái "{STATUS_LABEL[op.targetResult] || op.targetResult}" (chế độ nhanh)
                    </button>
                  ) : conflictDraftChanged && conflictLiveDraftResolution ? (
                    conflictLiveDraftResolution.mode === 'quick_status_skipped' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest btn-xs"
                          onClick={() =>
                            void c.retryConflictOperation({
                              useLiveDraft: true,
                              overrideActionType: 'quick_status_only',
                              overrideResult: 'skipped',
                            })
                          }
                        >
                          Tạo mới trạng thái "Bỏ qua" (chế độ nhanh), giữ bản nháp
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-outline btn-xs"
                          onClick={() =>
                            void c.retryConflictOperation({
                              useLiveDraft: true,
                              overrideActionType: 'quick_status_discard_draft',
                              overrideResult: 'skipped',
                            })
                          }
                        >
                          Bỏ nháp và tạo mới trạng thái "Bỏ qua"
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-forest btn-xs"
                        onClick={() => void c.retryConflictOperation({ useLiveDraft: true })}
                      >
                        Xác nhận tạo lại bản mới từ bản nháp đã cập nhật
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      className="btn-pill btn-forest btn-xs"
                      onClick={() => void c.retryConflictOperation()}
                    >
                      Tạo lại bản ghi mới từ bản nháp
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    className="btn-pill btn-outline btn-xs"
                    onClick={c.discardConflictAndLoadLatest}
                  >
                    {showDraftContext ? 'Bỏ nháp và làm mới ngày này' : 'Hủy và làm mới ngày này'}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {loadingPlan ? (
        <div className="empty-filter-box">
          <h2>Đang tải lịch tập tuần...</h2>
          <p>Vui lòng chờ hệ thống đồng bộ lịch tập và nhật ký ngày {date}.</p>
        </div>
      ) : workoutError ? (
        <div className="empty-filter-box">
          <h2>Không tải được lịch tập tuần</h2>
          <p>{workoutError}</p>
          <button
            type="button"
            className="btn-pill btn-forest"
            onClick={() => void reloadWorkoutPlan()}
          >
            Thử lại
          </button>
        </div>
      ) : sessions.length === 0 ? (
        <div className="empty-filter-box">
          <h2>Chưa có lịch tập tuần đang áp dụng</h2>
          <p>Hãy tạo và áp dụng một lịch tập tuần để ghi nhận theo từng buổi kế hoạch.</p>
          <Link to="/de-xuat/tap-luyen" className="btn-pill btn-forest">
            Đề xuất lịch tập tuần
          </Link>
        </div>
      ) : (
        <div className="two-col-grid">
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>{remoteWorkout?.name}</h2>
                {dayLogsStatus === 'loading' && (
                  <small className="muted-line">Đang đồng bộ nhật ký ngày {date}...</small>
                )}
              </div>
              <span className="panel-icon">
                <Dumbbell size={18} />
              </span>
            </div>

            {visiblePendingQuick && (() => {
              const livePendingHasDraft =
                visiblePendingQuick.sessionKey === activeSessionKey && detailDirty;
              return (
                <div
                  className="inline-confirm-card"
                  role="alertdialog"
                  aria-label="Xác nhận cập nhật trạng thái buổi tập"
                >
                  <b>
                    <AlertTriangle size={15} />{' '}
                    {livePendingHasDraft
                      ? `Bạn đang có chi tiết chưa lưu ở buổi "${visiblePendingQuick.session.name}" (${visiblePendingQuick.workoutDate})`
                      : `Buổi "${visiblePendingQuick.session.name}" ngày ${visiblePendingQuick.workoutDate} đã có chi tiết từng hiệp`}
                  </b>
                  <p>
                    {livePendingHasDraft ? (
                      visiblePendingQuick.result === 'completed' ? (
                        <>
                          Bản nháp trên màn hình (<b>{summarizeDraftSets(exerciseLogs)}</b>) chưa được
                          lưu. Chọn <b>Lưu chi tiết và hoàn thành</b> để lưu cả các hiệp, hoặc{' '}
                          <b>Chỉ đổi trạng thái, giữ bản nháp</b> nếu bạn chỉ muốn cập nhật trạng thái.
                        </>
                      ) : (
                        <>
                          Thao tác <b>Bỏ qua</b> không lưu các hiệp/mức tạ bạn đang nhập (
                          <b>{summarizeDraftSets(exerciseLogs)}</b>). Bạn có thể giữ bản nháp để lưu
                          sau hoặc bỏ nháp rõ ràng.
                        </>
                      )
                    ) : (
                      <>
                        Bản ghi hiện tại đang lưu{' '}
                        <b>
                          {visiblePendingQuick.existing
                            ? summarizeDetailedLog(visiblePendingQuick.existing)
                            : 'chi tiết từng hiệp'}
                        </b>
                        . Chọn <b>Đổi trạng thái (giữ nguyên các hiệp)</b> để chỉ chuyển sang{' '}
                        <b>
                          {STATUS_LABEL[visiblePendingQuick.result] || visiblePendingQuick.result}
                        </b>{' '}
                        mà không làm mất số lần, mức tạ và ghi chú đã lưu.
                      </>
                    )}
                  </p>
                  <div className="inline-confirm-actions">
                    {livePendingHasDraft && visiblePendingQuick.result === 'completed' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest btn-xs"
                          onClick={() => void c.confirmQuickStatus('save_detailed_completed')}
                        >
                          Lưu chi tiết và hoàn thành
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest-soft btn-xs"
                          onClick={() => void c.confirmQuickStatus('status_only')}
                        >
                          Chỉ đổi trạng thái, giữ bản nháp
                        </button>
                      </>
                    ) : livePendingHasDraft && visiblePendingQuick.result === 'skipped' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest btn-xs"
                          onClick={() => void c.confirmQuickStatus('status_only')}
                        >
                          Chỉ đổi trạng thái sang Bỏ qua, giữ bản nháp
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-outline btn-xs"
                          onClick={() => void c.confirmQuickStatus('discard_draft')}
                        >
                          Bỏ nháp và chỉ lưu trạng thái Bỏ qua
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-forest btn-xs"
                        onClick={() => void c.confirmQuickStatus('status_only')}
                      >
                        Đổi trạng thái (giữ nguyên các hiệp)
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      className="btn-pill btn-outline btn-xs"
                      onClick={c.cancelPendingQuick}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              );
            })()}

            {dayDataReady && !daySessions.length && (
              <p className="workout-day-note" role="status">
                {dayLogs.length ? 'Có nhật ký ngoài lịch tập hiện tại.'
                  : remoteWorkout && date >= remoteWorkout.periodStart && date <= remoteWorkout.periodEnd
                    ? 'Ngày nghỉ theo lịch.' : 'Ngày này nằm ngoài tuần tập hiện tại.'}
                {!future && ' Bạn có thể chọn một buổi bên dưới để tập bù hoặc tập sớm.'}
              </p>
            )}
            <div className="planned-log-list">
              {sessions.map((s) => {
                const existing = dayDataReady ? findExistingForSession(s, date, dayLogs) : undefined;
                const isSessionConflicted = Boolean(
                  visibleConflict && visibleConflict.sessionKey === s.sessionKey
                );
                const awaitingDraft = Boolean(recoverableDraft && recoverableDraft.sessionKey === s.sessionKey);
                return (
                  <div
                    key={s.sessionKey}
                    className={`planned-log-item ${
                      dayDataReady && activeSessionKey === s.sessionKey ? 'selected-session' : ''
                    }`}
                  >
                    <div className="planned-log-top">
                      <div>
                        <span className="food-tag">
                          {s.scheduledDate === date ? 'Đúng lịch · ' + s.dayLabel
                            : existing || activeSessionKey === s.sessionKey ? sessionTiming(s, date) : s.dayLabel}
                        </span>
                        <h3>{s.name}</h3>
                        <small>
                          {s.exercises.length} bài, khoảng {s.estimatedDurationMinutes} phút
                        </small>
                      </div>
                      {existing && (
                        <span
                          className={`status-pill ${
                            existing.result === 'skipped' ? 'stopped' : 'active'
                          }`}
                        >
                          {STATUS_LABEL[existing.result] || existing.result}
                        </span>
                      )}
                    </div>

                    <div className="planned-log-controls">
                      <button
                        type="button"
                        disabled={interactionLocked}
                        className="btn-pill btn-forest btn-sm"
                        onClick={() => openSession(s)}
                      >
                        {future ? 'Xem từng hiệp' : 'Ghi từng hiệp'}
                      </button>
                      <button
                        type="button"
                        disabled={future || interactionLocked || isSessionConflicted || awaitingDraft}
                        className="btn-pill btn-forest-soft btn-sm"
                        onClick={() => void c.handleQuickComplete(s, 'completed')}
                      >
                        <Check size={14} /> Xong nhanh
                      </button>
                      <button
                        type="button"
                        disabled={future || interactionLocked || isSessionConflicted || awaitingDraft}
                        className="btn-pill btn-outline btn-sm"
                        onClick={() => void c.handleQuickComplete(s, 'skipped')}
                      >
                        <SkipForward size={14} /> Bỏ qua
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel-card training-editor" ref={editor} tabIndex={-1}>
            <div className="panel-head">
              <div>
                <h2>Chi tiết từng hiệp thực tế</h2>
                <small className="muted-line">
                  {dayLogsStatus === 'loading'
                    ? `Đang tải bản ghi ngày ${date}...`
                    : dayLogsStatus === 'error'
                      ? 'Chưa tải được dữ liệu ngày này — đã tạm khóa lưu.'
                      : selected
                        ? `${selected.name} · ${date.split('-').reverse().join('/')} · ${sessionTiming(selected, date)}${
                            detailDirty ? ' · có chi tiết chưa lưu' : ''
                          }`
                        : ''}
                </small>
              </div>
              <select
                aria-label="Trạng thái buổi tập"
                disabled={future || interactionLocked || !editorReadyForActive}
                style={{ width: 'auto', minWidth: 165 }}
                value={sessionStatus}
                onChange={(e) => c.updateSessionStatus(e.target.value as WorkoutStatus)}
              >
                <option value="in_progress">Đang tập</option>
                <option value="completed">Hoàn thành</option>
                <option value="partial">Thực hiện một phần</option>
                <option value="skipped">Bỏ qua buổi</option>
              </select>
            </div>

            {daySessions.length > 1 && (desktop ? (
              <div className="workout-day-options" role="group" aria-label="Buổi tập trong ngày">
                {daySessions.map(({ session: s, log }) => (
                  <button
                    type="button"
                    key={s.sessionKey}
                    className={`btn-pill btn-sm ${selected === s ? 'btn-forest' : 'btn-outline'}`}
                    aria-pressed={selected === s}
                    disabled={interactionLocked}
                    onClick={() => openSession(s)}
                  >
                    {s.name} · {isDetailedServerLog(log) ? 'Chi tiết' : log ? 'Ghi nhanh' : 'Theo lịch'}
                  </button>
                ))}
              </div>
            ) : (
              <select
                className="workout-day-options"
                aria-label="Buổi tập trong ngày"
                disabled={interactionLocked}
                value={activeSessionKey}
                onChange={(event) => {
                  const target = sessions.find((s) => s.sessionKey === event.target.value);
                  if (target) openSession(target);
                }}
              >
                {!daySessions.some(({ session }) => session === selected) &&
                  <option value={activeSessionKey}>{selected?.name}</option>}
                {daySessions.map(({ session: s, log }) => (
                  <option key={s.sessionKey} value={s.sessionKey}>
                    {s.name} · {isDetailedServerLog(log) ? 'Chi tiết' : log ? 'Ghi nhanh' : 'Theo lịch'}
                  </option>
                ))}
              </select>
            ))}
            {selectedLog?.row_version && ['completed', 'partial'].includes(selectedLog.result) && (
              <>
                <DurationEditor key={selectedLog.workout_log_id + '-' + selectedLog.row_version}
                  log={selectedLog} save={c.saveDuration} disabled={future || interactionLocked || !editorReadyForActive ||
                    c.hasUnsavedChanges || !!recoverableDraft || !!visibleConflict || reloadingSaved} />
                {c.hasUnsavedChanges && <small>Lưu nhật ký trước khi chỉnh thời lượng.</small>}
              </>
            )}
            {selectedLog?.recording_mode === 'quick' && !detailDirty && (
              <p className="workout-day-note">
                Buổi này đã ghi nhanh trạng thái “{STATUS_LABEL[selectedLog.result]}”. Bạn có thể bổ sung số liệu từng hiệp bên dưới.
              </p>
            )}
            {index >= 0 && (
              <div className="exercise-switch">
                <button type="button" disabled={index === 0}
                  onClick={() => setFocus({ key: binding, index: index - 1 })}>Bài trước</button>
                <strong aria-live="polite">Bài {index + 1}/{exerciseLogs.length}</strong>
                <button type="button" disabled={index === exerciseLogs.length - 1}
                  onClick={() => setFocus({ key: binding, index: index + 1 })}>Bài sau</button>
                <button type="button" onClick={() => setFocus(undefined)}>Xem tất cả bài</button>
              </div>
            )}
            <details className="training-rest" open={timerRunning || timerFinished || restRemainingSec !== restTotalSec}>
              <summary>Đồng hồ nghỉ giữa hiệp</summary>
            <div className={`rest-timer-bar ${timerFinished ? 'finished' : ''}`}>
              <div className="rest-timer-top">
                <div className="rest-timer-readout">
                  <Timer size={18} />
                  <span>Nghỉ giữa hiệp:</span>
                  <b>{formatTimer(restRemainingSec)}</b>
                </div>
                <div className="rest-timer-presets">
                  {[45, 60, 90, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className={`rest-preset-btn ${restTotalSec === sec ? 'active' : ''}`}
                      onClick={() => startRestTimer(sec)}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="rest-timer-progress">
                <i style={{ width: `${timerPct}%` }} />
              </div>

              <div className="rest-timer-actions">
                <button
                  type="button"
                  className="btn-pill btn-forest btn-sm"
                  onClick={() => {
                    if (restRemainingSec <= 0) {
                      startRestTimer(restTotalSec);
                    } else {
                      setTimerFinished(false);
                      setTimerRunning((v) => !v);
                    }
                  }}
                >
                  {timerRunning ? <Pause size={13} /> : <Play size={13} />}
                  {timerRunning ? 'Tạm dừng' : 'Bắt đầu'}
                </button>
                <button
                  type="button"
                  className="btn-pill btn-outline btn-sm"
                  onClick={() => {
                    setTimerFinished(false);
                    setRestTotalSec((t) => Math.max(t, restRemainingSec + 15));
                    setRestRemainingSec((r) => Math.min(600, r + 15));
                  }}
                >
                  +15s
                </button>
                <button
                  type="button"
                  className="btn-pill btn-outline btn-sm"
                  onClick={resetRestTimer}
                >
                  <RotateCcw size={13} /> Đặt lại
                </button>
                {timerFinished && (
                  <span className="rest-timer-done">
                    Hết giờ nghỉ — sẵn sàng vào hiệp tiếp theo!
                  </span>
                )}
              </div>
            </div>

            </details>
            {dayLogsStatus === 'loading' ? (
              <p className="muted-line" style={{ padding: '16px 0' }}>
                Đang tải chi tiết buổi tập đã lưu của ngày {date}...
              </p>
            ) : dayLogsStatus === 'error' ? (
              <div className="empty-filter-box" style={{ margin: '12px 0' }}>
                <p>{dayLogsError || 'Không tải được nhật ký buổi tập.'}</p>
                <button
                  type="button"
                  className="btn-pill btn-outline btn-sm"
                  onClick={() => void c.loadDayLogs(date)}
                >
                  Thử lại
                </button>
              </div>
            ) : (
              <div className="sets-editor-list">
                {exerciseLogs.map((ex, exIdx) => {
                  const planEx = selected?.exercises[exIdx];
                  const restSec = planEx?.restSeconds || 60;
                  const recordedCount = ex.sets.filter(isRecordedWorkoutSet).length;
                  const targetHint = planEx
                    ? `${parsePlannedTargetValue(planEx)} ${planEx.prescriptionType === 'duration' ? 'giây' : 'lần'}`
                    : '';
                  const hint = computeOverloadHint(
                    ex.name,
                    historyLogs,
                    date,
                    planEx?.sourceExerciseRef
                  );
                  return (
                    <details
                      key={`${date}-${activeSessionKey}-${exIdx}`}
                      className="exercise-log-block"
                      hidden={index >= 0 && index !== exIdx}
                    >
                      <summary className="exercise-summary-row">
                        <span>
                          {exIdx + 1}. {ex.name} ·{' '}
                          <span className="exercise-progress-pill">
                            {recordedCount}/{ex.sets.length} hiệp đã ghi
                          </span>
                        </span>
                        <span className="exercise-summary-actions">
                          <button
                            type="button"
                            disabled={future || interactionLocked || !editorReadyForActive}
                            className="btn-pill btn-forest-soft btn-xs"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              c.markExerciseAllCompleted(exIdx);
                            }}
                          >
                            Đạt hết bài này
                          </button>
                          <button
                            type="button"
                            className="exercise-rest-btn"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              startRestTimer(restSec);
                            }}
                          >
                            <Timer size={12} /> Nghỉ {restSec}s
                          </button>
                        </span>
                      </summary>

                      {hint && (
                        <div className="overload-hint-box">
                          <div className="overload-hint-text">
                            <TrendingUp size={15} />
                            <span>{hint.message}</span>
                          </div>
                          {hint.suggestedWeightKg !== null && (
                            <button
                              type="button"
                              disabled={future || interactionLocked || !editorReadyForActive ||
                                !ex.sets.some(s => s.outcome === 'pending' && s.weightKg == null)}
                              className="btn-pill btn-forest-soft btn-sm"
                              onClick={() =>
                                c.applySuggestedWeight(exIdx, hint.suggestedWeightKg!)
                              }
                            >
                              Áp dụng {hint.suggestedWeightKg} kg cho hiệp trống
                            </button>
                          )}
                        </div>
                      )}

                      {desktop && (
                        <div className="set-columns" aria-hidden="true">
                          <span>Hiệp</span>
                          <span>{timed(exIdx) ? 'Giây' : 'Số lần'}</span>
                          <span>Tạ (kg)</span>
                          <span>Kết quả</span>
                        </div>
                      )}
                      <div className="sets-rows">
                        {ex.sets.map((s, setIdx) => (
                          <div key={s.setOrder} className="set-input-row set-input-row-outcomes">
                            <span>Hiệp {s.setOrder}</span>
                            <input
                              type="number"
                              min={0}
                              disabled={future || interactionLocked || !editorReadyForActive}
                              value={s.durationSeconds ?? s.reps ?? ''}
                              onChange={(e) =>
                                c.updateSetField(
                                  exIdx,
                                  setIdx,
                                  timed(exIdx) ? 'durationSeconds' : 'reps',
                                  e.target.value
                                )
                              }
                              placeholder={
                                targetHint
                                  ? targetHint
                                  : timed(exIdx)
                                    ? 'Giây'
                                    : 'Số lần lặp'
                              }
                              aria-label={`${timed(exIdx) ? 'Giây' : 'Số lần lặp'} hiệp ${s.setOrder}`}
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              disabled={future || interactionLocked || !editorReadyForActive}
                              value={s.weightKg ?? ''}
                              onChange={(e) =>
                                c.updateSetField(exIdx, setIdx, 'weightKg', e.target.value)
                              }
                              placeholder="Tạ (kg)"
                              title="Để trống nếu chưa rõ mức tạ"
                              aria-label={`Mức tạ hiệp ${s.setOrder}`}
                            />
                            <div
                              className="set-outcome-group"
                              role="group"
                              aria-label={`Trạng thái hiệp ${s.setOrder}`}
                            >
                              {([
                                ['completed', 'Đạt'],
                                ['failed', 'Chưa đạt'],
                                ['skipped', 'Bỏ qua'],
                              ] as const).map(([val, label]) => {
                                const active = s.outcome === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    disabled={future || interactionLocked || !editorReadyForActive}
                                    aria-pressed={active}
                                    className={`set-outcome-btn is-${val} ${active ? 'is-active' : ''}`}
                                    onClick={() =>
                                      c.updateSetOutcome(
                                        exIdx,
                                        setIdx,
                                        active ? 'pending' : val
                                      )
                                    }
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  );
                })}
              </div>
            )}

            <div className="panel-foot-actions">
              <button
                type="button"
                disabled={future || interactionLocked || !editorReadyForActive || activeSessionHasConflict}
                className="btn-pill btn-forest btn-sm"
                onClick={() => void c.handleSaveDetailed()}
              >
                <Plus size={15} /> {busy ? 'Đang lưu...' : 'Lưu nhật ký buổi tập'}
              </button>
              <button
                type="button"
                disabled={interactionLocked || !editorReadyForActive || reloadingSaved}
                className="btn-pill btn-outline btn-sm"
                onClick={c.requestReloadSaved}
              >
                <RotateCcw size={13} /> {reloadingSaved ? 'Đang tải lại...' : 'Tải lại bản đã lưu'}
              </button>
              {notice && <span className="save-toast">{notice}</span>}
            </div>
          </section>
        </div>
      )}

      <section className="panel-card log-history-card">
        <h2>Lịch sử buổi tập đã ghi nhận ({historyLogs.length})</h2>
        {loadingHistory ? (
          <p className="muted-line">Đang tải lịch sử buổi tập...</p>
        ) : historyLogs.length === 0 ? (
          <p className="muted-line">Chưa có buổi tập nào được ghi nhận.</p>
        ) : (
          <div className="meal-log-list">
            {historyLogs.map((log) => {
              const matched = sessions.find(
                (s) => s.sessionKey.slice(0, 36) === log.planned_session_key
              );
              const title = matched
                ? `${matched.dayLabel}: ${matched.name}`
                : log.note || 'Buổi tập';
              return (
                <div key={log.workout_log_id} className="meal-log-row">
                  <div className="meal-log-info">
                    <b>
                      {title} ({String(log.workout_date).slice(0, 10)})
                      <span
                        className={`status-pill ${log.result === 'skipped' ? 'stopped' : 'active'}`}
                      >
                        {STATUS_LABEL[log.result] || log.result}
                      </span>
                    </b>
                    <small>
                      {!!log.actual_duration_seconds && Math.round(log.actual_duration_seconds / 60) + ' phút · '}
                      Chế độ:{' '}
                      {log.recording_mode === 'quick'
                        ? 'Xác nhận nhanh (không tự tạo hiệp/tạ)'
                        : `Chi tiết (${summarizeDetailedLog(log)})`}
                    </small>
                  </div>
                  <button
                    type="button"
                    disabled={deleteLocked}
                    title={
                      dayLogsStatus === 'loading'
                        ? 'Đang tải nhật ký ngày đang chọn...'
                        : undefined
                    }
                    className="icon-button"
                    aria-label="Xóa nhật ký buổi tập"
                    onClick={() => void c.handleDelete(log.workout_log_id, String(log.workout_date))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export function WorkoutLogPage() {
  const { login } = useOutletContext<{ login: () => void }>();
  const auth = session();

  if (auth?.token) {
    return <WorkoutLogContent />;
  }

  return (
    <div className="container page-section">
      <div className="empty-filter-box">
        <Dumbbell size={36} className="admin-shield-icon" />
        <h2>Đăng nhập để ghi nhật ký tập luyện</h2>
        <p>
          Trạng thái từng buổi tập, chi tiết hiệp/tạ và lịch sử tập luyện của bạn được đồng bộ an toàn theo tài khoản.
        </p>
        <div className="cta-band-actions">
          <button type="button" className="btn-pill btn-forest" onClick={login}>
            Đăng nhập
          </button>
          <Link to="/dang-ky?redirect=/nhat-ky/tap-luyen" className="btn-pill btn-outline">
            Tạo tài khoản
          </Link>
        </div>
      </div>
    </div>
  );
}
