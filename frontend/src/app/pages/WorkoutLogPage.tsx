import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, Dumbbell, Plus, SkipForward, Trash2 } from 'lucide-react';
import {
  deleteWorkoutLog,
  getAppliedPlan,
  readWorkoutLogs,
  saveWorkoutLog,
} from '../../data/appStore';
import type {
  PlanRecord,
  PlannedSession,
  WorkoutExerciseLog,
  WorkoutLogRecord,
} from '../../types';

export function WorkoutLogPage() {
  const [appliedWorkout, setAppliedWorkout] = useState<PlanRecord | undefined>(() =>
    getAppliedPlan('workout')
  );
  const [logs, setLogs] = useState<WorkoutLogRecord[]>(() => readWorkoutLogs());
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [activeSessionKey, setActiveSessionKey] = useState<string>('');
  const [exerciseLogs, setExerciseLogs] = useState<WorkoutExerciseLog[]>([]);
  const [sessionStatus, setSessionStatus] = useState<'in_progress' | 'completed' | 'partial' | 'skipped'>('completed');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const sync = () => {
      setAppliedWorkout(getAppliedPlan('workout'));
      setLogs(readWorkoutLogs());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const sessions = appliedWorkout?.workoutPlan?.selectedProgram.sessions || [];

  useEffect(() => {
    if (sessions.length > 0 && !activeSessionKey) {
      loadSessionIntoEditor(sessions[0]);
    }
  }, [sessions]);

  const loadSessionIntoEditor = (session: PlannedSession) => {
    setActiveSessionKey(session.sessionKey);
    setExerciseLogs(
      session.exercises.map((ex) => ({
        name: ex.name,
        result: 'completed',
        sets: Array.from({ length: ex.sets }, (_, idx) => ({
          setOrder: idx + 1,
          reps: ex.prescriptionType === 'reps' ? 12 : null,
          durationSeconds: ex.prescriptionType === 'duration' ? 30 : null,
          weightKg: null,
          outcome: 'completed',
        })),
      }))
    );
    setNotice('');
  };

  const updateSetField = (
    exIdx: number,
    setIdx: number,
    field: 'reps' | 'weightKg',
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

  const handleSaveDetailed = () => {
    const sessionObj = sessions.find((s) => s.sessionKey === activeSessionKey);
    setLogs(
      saveWorkoutLog({
        date,
        plannedSessionKey: sessionObj?.sessionKey,
        sessionName: sessionObj ? `${sessionObj.dayLabel}: ${sessionObj.name}` : 'Buổi tập tự do',
        result: sessionStatus,
        recordingMode: 'detailed',
        exercises: sessionStatus === 'skipped' ? [] : exerciseLogs,
      })
    );
    setNotice('Đã lưu nhật ký chi tiết từng hiệp (mức tạ bỏ trống giữ NULL).');
  };

  const handleQuickComplete = (session: PlannedSession, result: 'completed' | 'skipped') => {
    // Quick complete records only the session outcome without fabricating unverified set/rep rows
    setLogs(
      saveWorkoutLog({
        date,
        plannedSessionKey: session.sessionKey,
        sessionName: `${session.dayLabel}: ${session.name}`,
        result,
        recordingMode: 'quick',
        exercises: [],
        note: result === 'completed' ? 'Xác nhận nhanh buổi tập (không tự sinh số hiệp/mức tạ).' : 'Bỏ qua buổi tập.',
      })
    );
    setNotice(`Đã ghi trạng thái "${result === 'completed' ? 'Hoàn thành' : 'Bỏ qua'}" cho ${session.dayLabel}.`);
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">UC-35 · UC-40 · NHẬT KÝ TẬP LUYỆN THỰC TẾ</span>
          <h1>Ghi nhận buổi tập, bài tập & từng hiệp (workout_sets)</h1>
          <p>
            Phân biệt Đang tập / Hoàn thành / Một phần / Bỏ qua. Mức tạ chưa xác định được lưu <code>NULL</code>; xác nhận nhanh không tự sinh số hiệp giả.
          </p>
        </div>
        <label className="date-picker-pill">
          <span>Ngày tập:</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </section>

      {sessions.length === 0 ? (
        <div className="empty-filter-box">
          <h2>Chưa có lịch tập tuần đang áp dụng</h2>
          <p>Hãy tạo và xác nhận áp dụng một chương trình Boostcamp để ghi nhận theo buổi kế hoạch.</p>
          <Link to="/de-xuat/tap-luyen" className="btn-pill btn-coral">
            ĐỀ XUẤT LỊCH TẬP TUẦN
          </Link>
        </div>
      ) : (
        <div className="two-col-grid">
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <span className="eyebrow-tag">CHỌN BUỔI TRONG LỊCH</span>
                <h2>{appliedWorkout?.workoutPlan?.selectedProgram.name}</h2>
              </div>
              <span className="panel-icon">
                <Dumbbell size={18} />
              </span>
            </div>

            <div className="planned-log-list">
              {sessions.map((s) => {
                const existing = logs.find((l) => l.plannedSessionKey === s.sessionKey);
                return (
                  <div
                    key={s.sessionKey}
                    className={`planned-log-item ${activeSessionKey === s.sessionKey ? 'selected-session' : ''}`}
                  >
                    <div className="planned-log-top">
                      <div>
                        <span className="food-tag">{s.dayLabel}</span>
                        <h3>{s.name}</h3>
                        <small>{s.exercises.length} bài · ~{s.estimatedDurationMinutes} phút</small>
                      </div>
                      {existing && (
                        <span className={`status-pill ${existing.result === 'skipped' ? 'stopped' : 'active'}`}>
                          {existing.result === 'completed'
                            ? 'Hoàn thành'
                            : existing.result === 'partial'
                            ? 'Một phần'
                            : existing.result === 'in_progress'
                            ? 'Đang tập'
                            : 'Bỏ qua'}
                        </span>
                      )}
                    </div>

                    <div className="planned-log-controls">
                      <button
                        type="button"
                        className="btn-pill btn-teal btn-sm"
                        onClick={() => loadSessionIntoEditor(s)}
                      >
                        Mở ghi từng hiệp
                      </button>
                      <button
                        type="button"
                        className="btn-pill btn-teal-soft btn-sm"
                        onClick={() => handleQuickComplete(s, 'completed')}
                      >
                        <Check size={14} /> Xong nhanh
                      </button>
                      <button
                        type="button"
                        className="btn-pill btn-outline btn-sm"
                        onClick={() => handleQuickComplete(s, 'skipped')}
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
                <span className="eyebrow-tag">WORKOUT_LOGS · CHI TIẾT HIỆP</span>
                <h2>Ghi nhận từng hiệp thực tế</h2>
              </div>
              <select
                aria-label="Trạng thái buổi tập"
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

            <div className="sets-editor-list">
              {exerciseLogs.map((ex, exIdx) => (
                <div key={`${ex.name}-${exIdx}`} className="exercise-log-block">
                  <b>
                    {exIdx + 1}. {ex.name}
                  </b>
                  <div className="sets-rows">
                    {ex.sets.map((s, setIdx) => (
                      <div key={s.setOrder} className="set-input-row">
                        <span>Hiệp {s.setOrder}</span>
                        <input
                          type="number"
                          min={0}
                          value={s.reps ?? ''}
                          onChange={(e) => updateSetField(exIdx, setIdx, 'reps', e.target.value)}
                          placeholder="Reps"
                          aria-label={`Số lần lặp hiệp ${s.setOrder}`}
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={s.weightKg ?? ''}
                          onChange={(e) => updateSetField(exIdx, setIdx, 'weightKg', e.target.value)}
                          placeholder="Tạ kg (NULL)"
                          aria-label={`Mức tạ hiệp ${s.setOrder}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="panel-foot-actions">
              <button type="button" className="btn-pill btn-coral btn-sm" onClick={handleSaveDetailed}>
                <Plus size={15} /> LƯU NHẬT KÝ BUỔI TẬP
              </button>
              {notice && <span className="save-toast">{notice}</span>}
            </div>
          </section>
        </div>
      )}

      <section className="panel-card log-history-card">
        <h2>Lịch sử buổi tập đã ghi nhận ({logs.length})</h2>
        {logs.length === 0 ? (
          <p className="muted-line">Chưa có buổi tập nào được ghi nhận.</p>
        ) : (
          <div className="meal-log-list">
            {logs.map((log) => (
              <div key={log.id} className="meal-log-row">
                <div className="meal-log-info">
                  <b>
                    {log.sessionName} ({log.date}){' '}
                    <span className={`status-pill ${log.result === 'skipped' ? 'stopped' : 'active'}`}>
                      {log.result}
                    </span>
                  </b>
                  <small>
                    Chế độ: {log.recordingMode === 'quick' ? 'Xác nhận nhanh' : `Chi tiết ${log.exercises.length} bài`}
                    {log.note ? ` · ${log.note}` : ''}
                  </small>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Xóa nhật ký buổi tập"
                  onClick={() => setLogs(deleteWorkoutLog(log.id))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
