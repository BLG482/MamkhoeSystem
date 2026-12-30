import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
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
import {
  createWorkoutLog,
  deleteRemoteWorkoutLog,
  getWorkoutLogs,
  session,
  type RemoteWorkoutLog,
} from '../../api/health';
import { today } from '../../api/profile';
import { useWorkout } from '../useWorkout';
import type { PlannedSession, WorkoutExerciseLog } from '../../types';

const STATUS_LABEL: Record<string, string> = {
  completed: 'Hoàn thành',
  partial: 'Một phần',
  in_progress: 'Đang tập',
  skipped: 'Bỏ qua',
};

type OverloadHint = {
  message: string;
  suggestedWeightKg: number | null;
};

function computeOverloadHint(exerciseName: string, logs: RemoteWorkoutLog[]): OverloadHint | null {
  const key = exerciseName.trim().toLowerCase();
  if (!key) return null;

  for (const log of logs) {
    if (log.recording_mode !== 'detailed' || log.result === 'skipped') continue;
    const match = log.exercises.find(
      (ex) => ex.exercise_name.trim().toLowerCase() === key && ex.sets.length > 0
    );
    if (!match) continue;

    const dateLabel = String(log.workout_date).slice(0, 10).split('-').reverse().join('/');
    const allCompleted =
      match.result === 'completed' && match.sets.every((s) => s.outcome === 'completed');
    const weights = match.sets
      .map((s) => (s.weight_kg != null ? Number(s.weight_kg) : 0))
      .filter((w) => Number.isFinite(w) && w > 0);

    if (weights.length > 0) {
      const maxWeight = Math.max(...weights);
      const reps = match.sets.map((s) => (s.reps != null ? Number(s.reps) : 0)).filter((r) => r > 0);
      const avgReps = reps.length ? Math.round(reps.reduce((a, b) => a + b, 0) / reps.length) : 0;
      if (allCompleted) {
        const step = maxWeight >= 20 ? 2.5 : 1;
        const nextWeight = Math.round((maxWeight + step) * 2) / 2;
        return {
          message: `Lần trước (${dateLabel}): ${match.sets.length} hiệp${avgReps ? ` × ${avgReps} lần` : ''} mức ${maxWeight} kg (đạt hết) → Hôm nay thử ${nextWeight} kg.`,
          suggestedWeightKg: nextWeight,
        };
      }
      return {
        message: `Lần trước (${dateLabel}) chưa đạt trọn bộ ở ${maxWeight} kg → Nên giữ mức ${maxWeight} kg để ổn định kỹ thuật.`,
        suggestedWeightKg: maxWeight,
      };
    }

    if (match.prescription_type === 'duration') {
      const durs = match.sets
        .map((s) => (s.duration_seconds != null ? Number(s.duration_seconds) : 0))
        .filter((d) => d > 0);
      const avgDur = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
      return {
        message: allCompleted
          ? `Lần trước (${dateLabel}): ${match.sets.length} hiệp${avgDur ? ` × ${avgDur}s` : ''} (đạt hết) → Thử tăng thêm 5–10 giây mỗi hiệp.`
          : `Lần trước (${dateLabel}): giữ mốc ${avgDur || 30}s và tập trung giữ form chắc hơn.`,
        suggestedWeightKg: null,
      };
    }

    const reps = match.sets.map((s) => (s.reps != null ? Number(s.reps) : 0)).filter((r) => r > 0);
    const avgReps = reps.length ? Math.round(reps.reduce((a, b) => a + b, 0) / reps.length) : 0;
    return {
      message: allCompleted
        ? `Lần trước (${dateLabel}): ${match.sets.length} hiệp${avgReps ? ` × ${avgReps} lần` : ''} (đạt hết) → Hôm nay thử tăng thêm 1–2 lần mỗi hiệp.`
        : `Lần trước (${dateLabel}): giữ mốc ${avgReps || 10} lần và kiểm soát nhịp độ tốt hơn.`,
      suggestedWeightKg: null,
    };
  }

  return null;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

function WorkoutLogContent() {
  const { current: remoteWorkout, error: workoutError } = useWorkout();
  const [logs, setLogs] = useState<RemoteWorkoutLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [date, setDate] = useState(today);
  const [activeSessionKey, setActiveSessionKey] = useState<string>('');
  const [exerciseLogs, setExerciseLogs] = useState<WorkoutExerciseLog[]>([]);
  const [sessionStatus, setSessionStatus] = useState<
    'in_progress' | 'completed' | 'partial' | 'skipped'
  >('completed');
  const [notice, setNotice] = useState('');

  // Rest timer state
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

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    setError('');
    try {
      const rows = await getWorkoutLogs();
      setLogs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được nhật ký tập luyện.');
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const sessions = remoteWorkout?.sessions || [];

  const loadSessionIntoEditor = useCallback((s: PlannedSession) => {
    setActiveSessionKey(s.sessionKey);
    setExerciseLogs(
      s.exercises.map((ex) => ({
        name: ex.name,
        result: 'completed',
        sets: Array.from({ length: ex.sets }, (_, idx) => ({
          setOrder: idx + 1,
          reps: ex.prescriptionType === 'reps' ? parseInt(ex.repsText, 10) || 10 : null,
          durationSeconds: ex.prescriptionType === 'duration' ? parseInt(ex.repsText, 10) || 30 : null,
          weightKg: null,
          outcome: 'completed',
        })),
      }))
    );
    setNotice('');
  }, []);

  useEffect(() => {
    if (sessions.length > 0 && !activeSessionKey) {
      loadSessionIntoEditor(sessions[0]);
    }
  }, [sessions, activeSessionKey, loadSessionIntoEditor]);

  const selected = sessions.find((s) => s.sessionKey === activeSessionKey);
  const timed = (index: number) => selected?.exercises[index]?.prescriptionType === 'duration';

  const updateSetField = (
    exIdx: number,
    setIdx: number,
    field: 'reps' | 'durationSeconds' | 'weightKg',
    rawVal: string
  ) => {
    setExerciseLogs((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, j) => {
            if (j !== setIdx) return s;
            const val = rawVal.trim() === '' ? null : Number(rawVal);
            return { ...s, [field]: val };
          }),
        };
      })
    );
  };

  const applySuggestedWeight = (exIdx: number, weightKg: number) => {
    setExerciseLogs((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) => ({ ...s, weightKg })),
        };
      })
    );
    setNotice(`Đã điền mức tạ gợi ý ${weightKg} kg cho tất cả các hiệp.`);
  };

  const handleSaveDetailed = async () => {
    if (busy) return;
    const sessionObj = sessions.find((s) => s.sessionKey === activeSessionKey);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await createWorkoutLog({
        planned_session_key: sessionObj ? sessionObj.sessionKey.slice(0, 36) : null,
        workout_date: date,
        result: sessionStatus,
        recording_mode: 'detailed',
        note: sessionObj ? `${sessionObj.dayLabel}: ${sessionObj.name}` : 'Buổi tập tự do',
        exercises:
          sessionStatus === 'skipped'
            ? []
            : exerciseLogs.map((ex, idx) => ({
                exercise_name: ex.name,
                prescription_type: timed(idx) ? 'duration' : 'reps',
                result: ex.result,
                sets: ex.sets.map((s) => ({
                  set_order: s.setOrder,
                  set_type: 'working',
                  outcome: s.outcome,
                  reps: s.reps,
                  duration_seconds: s.durationSeconds,
                  weight_kg: s.weightKg,
                })),
              })),
      });
      setLogs(res.logs);
      setNotice('Đã lưu nhật ký chi tiết từng hiệp vào tài khoản (mức tạ bỏ trống để là chưa có thông tin).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được buổi tập.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickComplete = async (s: PlannedSession, result: 'completed' | 'skipped') => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await createWorkoutLog({
        planned_session_key: s.sessionKey.slice(0, 36),
        workout_date: date,
        result,
        recording_mode: 'quick',
        exercises: [],
        note: `${s.dayLabel}: ${s.name}`,
      });
      setLogs(res.logs);
      setNotice(
        `Đã lưu trạng thái "${result === 'completed' ? 'Hoàn thành' : 'Bỏ qua'}" cho ${s.dayLabel}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được trạng thái buổi tập.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (workoutLogId: number) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteRemoteWorkoutLog(workoutLogId);
      setLogs((prev) => prev.filter((l) => l.workout_log_id !== workoutLogId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xóa được bản ghi buổi tập.');
    } finally {
      setBusy(false);
    }
  };

  const timerPct =
    restTotalSec > 0 ? Math.min(100, Math.max(0, ((restTotalSec - restRemainingSec) / restTotalSec) * 100)) : 0;

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Nhật ký tập luyện thực tế</h1>
          <p>
            Ghi nhận rõ trạng thái buổi tập, xem gợi ý tăng tạ từ buổi trước và dùng đồng hồ đếm ngược nghỉ giữa hiệp.
          </p>
        </div>
        <label className="date-picker-pill">
          <span>Ngày tập</span>
          <input type="date" disabled={busy} value={date} onChange={(e) => { if (e.target.value) setDate(e.target.value); }} />
        </label>
      </section>

      {(error || workoutError) && (
        <div className="null-inline-alert" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>{error || workoutError}</span>
        </div>
      )}

      {sessions.length === 0 ? (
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
              </div>
              <span className="panel-icon">
                <Dumbbell size={18} />
              </span>
            </div>

            <div className="planned-log-list">
              {sessions.map((s) => {
                const existing = logs.find((l) => l.workout_date.slice(0, 10) === date && l.planned_session_key === s.sessionKey.slice(0, 36));
                return (
                  <div
                    key={s.sessionKey}
                    className={`planned-log-item ${
                      activeSessionKey === s.sessionKey ? 'selected-session' : ''
                    }`}
                  >
                    <div className="planned-log-top">
                      <div>
                        <span className="food-tag">{s.dayLabel}</span>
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
                        className="btn-pill btn-forest btn-sm"
                        onClick={() => loadSessionIntoEditor(s)}
                      >
                        Ghi từng hiệp
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-forest-soft btn-sm"
                        onClick={() => void handleQuickComplete(s, 'completed')}
                      >
                        <Check size={14} /> Xong nhanh
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-outline btn-sm"
                        onClick={() => void handleQuickComplete(s, 'skipped')}
                      >
                        <SkipForward size={14} /> Bỏ qua
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Chi tiết từng hiệp thực tế</h2>
              </div>
              <select
                aria-label="Trạng thái buổi tập"
                style={{ width: 'auto', minWidth: 165 }}
                value={sessionStatus}
                onChange={(e) =>
                  setSessionStatus(
                    e.target.value as 'in_progress' | 'completed' | 'partial' | 'skipped'
                  )
                }
              >
                <option value="in_progress">Đang tập</option>
                <option value="completed">Hoàn thành</option>
                <option value="partial">Thực hiện một phần</option>
                <option value="skipped">Bỏ qua buổi</option>
              </select>
            </div>

            {/* Rest Timer */}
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

            <div className="sets-editor-list">
              {exerciseLogs.map((ex, exIdx) => {
                const restSec = selected?.exercises[exIdx]?.restSeconds || 60;
                const hint = computeOverloadHint(ex.name, logs);
                return (
                  <details key={`${activeSessionKey}-${exIdx}`} className="exercise-log-block">
                    <summary className="exercise-summary-row">
                      <span>
                        {exIdx + 1}. {ex.name} · {ex.sets.length} hiệp
                      </span>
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
                            className="btn-pill btn-forest-soft btn-sm"
                            onClick={() => applySuggestedWeight(exIdx, hint.suggestedWeightKg!)}
                          >
                            Áp dụng {hint.suggestedWeightKg} kg
                          </button>
                        )}
                      </div>
                    )}

                    <div className="sets-rows">
                      {ex.sets.map((s, setIdx) => (
                        <div key={s.setOrder} className="set-input-row">
                          <span>Hiệp {s.setOrder}</span>
                          <input
                            type="number"
                            min={0}
                            value={s.durationSeconds ?? s.reps ?? ''}
                            onChange={(e) =>
                              updateSetField(
                                exIdx,
                                setIdx,
                                timed(exIdx) ? 'durationSeconds' : 'reps',
                                e.target.value
                              )
                            }
                            placeholder={timed(exIdx) ? 'Giây' : 'Số lần lặp'}
                            aria-label={`${timed(exIdx) ? 'Giây' : 'Số lần lặp'} hiệp ${s.setOrder}`}
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={s.weightKg ?? ''}
                            onChange={(e) => updateSetField(exIdx, setIdx, 'weightKg', e.target.value)}
                            placeholder="Mức tạ kg (để trống nếu chưa rõ)"
                            aria-label={`Mức tạ hiệp ${s.setOrder}`}
                          />
                        </div>
                      ))}
                    </div>
                  </details>
                );
              })}
            </div>

            <div className="panel-foot-actions">
              <button
                type="button"
                disabled={busy}
                className="btn-pill btn-forest btn-sm"
                onClick={() => void handleSaveDetailed()}
              >
                <Plus size={15} /> {busy ? 'Đang lưu...' : 'Lưu nhật ký buổi tập'}
              </button>
              {notice && <span className="save-toast">{notice}</span>}
            </div>
          </section>
        </div>
      )}

      <section className="panel-card log-history-card">
        <h2>Lịch sử buổi tập đã ghi nhận ({logs.length})</h2>
        {loadingLogs ? (
          <p className="muted-line">Đang tải lịch sử buổi tập...</p>
        ) : logs.length === 0 ? (
          <p className="muted-line">Chưa có buổi tập nào được ghi nhận.</p>
        ) : (
          <div className="meal-log-list">
            {logs.map((log) => {
              const matched = sessions.find((s) => s.sessionKey.slice(0, 36) === log.planned_session_key);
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
                      Chế độ:{' '}
                      {log.recording_mode === 'quick'
                        ? 'Xác nhận nhanh (không tự tạo hiệp/tạ)'
                        : `Chi tiết ${log.exercises.length} bài`}
                    </small>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    className="icon-button"
                    aria-label="Xóa nhật ký buổi tập"
                    onClick={() => void handleDelete(log.workout_log_id)}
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
