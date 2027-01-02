import { ExerciseRatingDialog, type Exercise } from './ExerciseRatingDialog';
import { ExerciseImages, useExerciseImages } from './ExerciseImages';
import { ExerciseSwapDialog } from './ExerciseSwapDialog';
import { dayLabel, RescheduleDialog } from './RescheduleDialog';
import type { ExerciseRating } from '../../api/health';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, CalendarClock, Dumbbell, Check, Star, ChevronDown, RefreshCw } from 'lucide-react';
import {
  api,
  getWeek,
  listWeeks,
  session,
  type Bundle,
  type Summary,
  type Week,
} from '../../api/health';
import '../../styles/week.css';

export function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

const status = {
  preview: 'Bản xem trước',
  applied: 'Đang áp dụng',
  stopped: 'Đã dừng',
  replaced: 'Đã thay thế',
};
export const workoutGoals: Record<string, string> = {
  muscle_gain: 'Tăng cơ',
  fat_loss: 'Giảm mỡ',
  maintenance: 'Duy trì',
  endurance: 'Tăng sức bền',
  flexibility: 'Tăng độ linh hoạt',
};

export function programPosition(plan: Week) {
  const week = plan.program_week_index || 1;
  const weeks = plan.validation_snapshot?.program?.weeks ?? Math.max(8, week);
  return { week, weeks, last: week >= weeks };
}

function ProgramSummary({ plan }: { plan: Week }) {
  const program = plan.validation_snapshot?.program;
  const { week, weeks, last } = programPosition(plan);
  const progress = plan.workout_progress;
  const applied = plan.status === 'applied';
  const ended = plan.period_end < localDay();
  if (!program && !applied) return null;
  return (
    <div className="mk-program">
      <div className="mk-program-line">
        <strong>{program ? workoutGoals[program.goal] : 'Chương trình tập luyện'}</strong>
        <span>Tuần {week}/{weeks}</span>
      </div>
      <progress aria-label="Tuần trong chương trình" max={weeks} value={week} />
      {progress && (
        <p>Nhật ký ghi nhận {progress.week_completed}/{plan.sessions.length} buổi hoàn thành tuần này
          {' · '}{progress.completed}/{progress.total} buổi từ đầu chương trình.</p>
      )}
      {plan.status === 'preview' && program && (
        <p>{program.continuing
          ? 'Tuần mới dùng lại mục tiêu và hồ sơ tập luyện của bạn.'
          : 'Mục tiêu và thiết lập tập luyện chỉ được lưu khi bạn áp dụng lịch.'}</p>
      )}
      {applied && (
        <div className="mk-program-line">
          <p>{last
            ? ended ? 'Đã hết tuần cuối. Hãy xem lại nhật ký và tổng kết chương trình.' : 'Tuần cuối của chương trình.'
            : ended ? 'Tuần này đã kết thúc. Bạn có thể tiếp tục từ hôm nay.' : 'Có thể xem trước tuần tới mà vẫn giữ lịch này.'}</p>
          {last ? (
            <Link className="btn-pill btn-forest-soft btn-sm" to="/de-xuat/tap-luyen?new=1">Chương trình mới</Link>
          ) : (
            <Link className="btn-pill btn-forest btn-sm" to={'/de-xuat/tap-luyen?continue=' + plan.plan_id}>
              Tiếp tục tuần sau
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
export const gear: Record<string, string> = {
  'Body Only': 'Không dụng cụ',
  Dumbbell: 'Tạ đơn',
  Barbell: 'Tạ đòn',
  Machine: 'Máy tập',
  Bands: 'Dây kháng lực',
  Cable: 'Cáp kéo',
  Kettlebells: 'Tạ ấm',
  'Medicine Ball': 'Bóng tạ',
  'Exercise Ball': 'Bóng tập',
  'E-Z Curl Bar': 'Thanh tạ cong',
  'Foam Roll': 'Con lăn',
};

function WeekFeedback({ plan }: { plan: Week }) {
  const [rating, setRating] = useState(plan.feedback?.rating || 0);
  const [comment, setComment] = useState(plan.feedback?.comment || '');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api('/plans/' + plan.plan_id + '/feedback', 'PUT', { rating, comment: comment.trim() });
      setNotice('Đã lưu đánh giá.');
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="mk-feedback">
      <summary>Đánh giá lịch tập</summary>
      <fieldset disabled={busy}>
        <div className="mk-choices">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              aria-pressed={rating === n}
              onClick={() => {
                setRating(n);
                setNotice('');
              }}
            >
              {n} ★
            </button>
          ))}
        </div>
        <textarea
          aria-label="Nhận xét lịch tập"
          maxLength={1000}
          placeholder="Nhận xét của bạn (tùy chọn)"
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setNotice('');
          }}
        />
        <button className="btn-pill btn-teal btn-sm" disabled={!rating} onClick={save}>
          Lưu đánh giá
        </button>
        <p role="status">{notice}</p>
      </fieldset>
    </details>
  );
}

function TrainingConsent() {
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let live = true;
    api<Bundle>('/profile')
      .then((data) => {
        if (live) setEnabled(data.profile?.training_consent ?? false);
      })
      .catch(() => {
        if (live) setNotice('Không tải được tùy chọn chia sẻ.');
      });
    return () => {
      live = false;
    };
  }, []);
  async function update() {
    setBusy(true);
    setEnabled(!enabled);
    setNotice('Đang lưu…');
    try {
      const data = await api<{ training_consent: boolean; row_version: number }>(
        '/profile/training-consent',
        'PUT',
        { training_consent: !enabled },
      );
      setEnabled(data.training_consent);
      setNotice('Đã lưu lựa chọn.');
    } catch (err) {
      setEnabled(enabled);
      setNotice((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mk-consent">
      <label>
        <input
          type="checkbox"
          disabled={busy || enabled === undefined}
          checked={!!enabled}
          onChange={update}
        />
        Cho phép dùng phản hồi mới để huấn luyện AI
      </label>
      <p>
        Không bắt buộc. Chỉ dùng mã tập luyện và kết quả đánh giá, không dùng ghi chú. Tắt để loại dữ
        liệu khỏi các lần xuất tiếp theo.
      </p>
      <small role="status">{notice}</small>
    </div>
  );
}

export function WeekView({ plan, onChange }: { plan: Week; onChange: (p: Week) => void }) {
  const { media, credits } = useExerciseImages();
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(plan.period_start + 'T12:00:00');
    date.setDate(date.getDate() + i);
    const iso = localDay(date);
    return { date, iso, workout: plan.sessions.find((s) => s.scheduled_date === iso) };
  });
  const [day, setDay] = useState(
    Math.max(
      0,
      days.findIndex((d) => localDay(d.date) === localDay()),
    ),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const current = days[day].workout;
  const [editing, setEditing] = useState<Exercise>();
  const [swapping, setSwapping] = useState<Exercise>();
  const [moving, setMoving] = useState<{ from: number; initialTarget?: number }>();
  const [dragFrom, setDragFrom] = useState<number>();
  const [dragOver, setDragOver] = useState<number>();
  const [ratings, setRatings] = useState<Record<number, ExerciseRating>>({});
  const [notice, setNotice] = useState('');
  const applied = plan.status === 'applied';
  const program = plan.validation_snapshot?.program;
  const changesGoal = !!program && !!program.base_goal_id && program.goal !== program.base_goal;
  const canSwap = plan.status === 'preview' || plan.status === 'applied';
  const canMove = canSwap && !pending;
  function endDrag() {
    setDragFrom(undefined);
    setDragOver(undefined);
  }
  async function change() {
    setPending(true);
    setError('');
    try {
      const action = plan.status === 'preview' ? 'apply' : 'stop';
      const saved = await api<Week>('/plans/' + plan.plan_id + '/' + action, 'POST', {
        expected_row_version: plan.row_version,
        confirm_goal_change: changesGoal,
        complete_program: finishing,
      });
      onChange(saved);
      setConfirm(false);
      setFinishing(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel-card mk-week mk-schedule">
      <header className="mk-week-head">
        <h2>
          <CalendarDays size={18} />
          {days[0].date.toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' })} –{' '}
          {days[6].date.toLocaleDateString('vi-VN')}
        </h2>
        <span>{plan.status === 'stopped' && plan.workout_progress?.goal_status === 'completed'
          ? 'Đã hoàn thành' : status[plan.status]}</span>
      </header>
      <ProgramSummary plan={plan} />
      {plan.validation_snapshot?.model_version && (
        <div className="mk-v3-banner">
          <strong>
            {plan.validation_snapshot.adaptation_mode === 'personalized_with_feedback'
              ? `Đã điều chỉnh theo ${plan.validation_snapshot.feedback_history_sessions ?? 0} buổi đánh giá gần đây (${plan.validation_snapshot.feedback_history_rows ?? 0} lượt)`
              : 'Lịch tập cá nhân hóa theo hồ sơ hiện tại'}
          </strong>
          <small>
            {plan.validation_snapshot.adaptation_mode === 'personalized_with_feedback'
              ? 'Hệ thống ưu tiên các đánh giá mới nhất của bạn để giữ lịch tập luôn vừa sức.'
              : 'Áp dụng lịch và đánh giá từng bài sau khi tập để các tuần tiếp theo sát hơn với bạn.'}
          </small>
        </div>
      )}
      {canMove && <p className="mk-drag-hint">Kéo buổi tập sang ngày nghỉ để dời lịch hoặc sang buổi khác để đổi chỗ.</p>}
      <div className="mk-days" onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(undefined);
      }}>
        {days.map(({ date, workout }, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={i === day}
            title={dayLabel(date) + ' · ' + (workout?.session_name || 'Ngày nghỉ')}
            draggable={canMove && !!workout}
            data-dragging={dragFrom === i}
            data-drop={dragOver === i}
            onDragStart={(event) => {
              if (!canMove || !workout) return event.preventDefault();
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', workout.session_name);
              setDragFrom(i);
            }}
            onDragOver={(event) => {
              if (!canMove || dragFrom === undefined) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = dragFrom === i ? 'none' : 'move';
              setDragOver(dragFrom === i ? undefined : i);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (canMove && dragFrom !== undefined && dragFrom !== i) {
                setMoving({ from: dragFrom, initialTarget: i });
              }
              endDrag();
            }}
            onDragEnd={endDrag}
            onClick={() => {
              setDay(i);
              setNotice('');
            }}
          >
            <small>{['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][date.getDay()]}</small>
            <strong>{date.getDate()}</strong>
            <small>{workout ? Number(workout.estimated_duration_minutes) + '′' : 'Nghỉ'}</small>
          </button>
        ))}
      </div>
      <div role="status" className="mk-saved">{notice}</div>
      {current ? (
        <>
          <div className="mk-session-title">
            <div>
              <h3>{current.session_name}</h3>
              <span>
                {current.exercises.length} bài · ~{Number(current.estimated_duration_minutes)} phút
              </span>
            </div>
            {canMove && (
              <button type="button" className="mk-swap mk-move-button" onClick={() => setMoving({ from: day })}>
                <CalendarClock size={16} /> Đổi ngày tập
              </button>
            )}
          </div>
          {current.exercises.map((ex, i) => {
            const feedback = ratings[ex.planned_exercise_id] ?? ex.feedback;
            const equipment = ex.detail_snapshot?.equipment;
            const equipmentLabel =
              ex.detail_snapshot?.equipment_vi || (equipment ? gear[equipment] || equipment : '');
            const partLabel = ex.detail_snapshot?.body_part_vi;
            const reps = ex.reps_min === ex.reps_max ? ex.reps_min : ex.reps_min + '–' + ex.reps_max;
            return (
              <div className="mk-exercise" key={ex.planned_exercise_id}>
                <b>{String(i + 1).padStart(2, '0')}</b>
                <div>
                  <strong>{ex.exercise_name}</strong>
                  {ex.source_exercise_ref && <ExerciseImages images={media[ex.source_exercise_ref]} credits={credits} name={ex.exercise_name}/>}
                  <p>
                    {ex.sets} hiệp ×{' '}
                    {ex.prescription_type === 'duration' ? ex.duration_seconds + ' giây' : reps + ' lần'}{' '}
                    {partLabel && ' · ' + partLabel}
                    {equipment && equipment !== 'Body Only' && ' · ' + equipmentLabel}
                    {' · Nghỉ '}
                    {ex.rest_seconds} giây
                  </p>
                  {ex.detail_snapshot?.description_display?.status === 'source_description' && (
                    <details className="mk-exercise-guide">
                      <summary>Hướng dẫn tập</summary>
                      <p>{ex.detail_snapshot.description_display.text}</p>
                    </details>
                  )}
                </div>
                {(canSwap || applied) && (
                  <div className="mk-ex-actions">
                    {canSwap && (
                      <button
                        className="mk-swap"
                        type="button"
                        aria-label={'Đổi bài ' + ex.exercise_name}
                        onClick={() => setSwapping({ ...ex, feedback })}
                      >
                        <RefreshCw size={14} />
                        Đổi bài
                      </button>
                    )}
                    {applied && (
                      <button
                        className="mk-rate"
                        type="button"
                        data-rated={!!feedback}
                        aria-label={(feedback ? 'Sửa đánh giá ' : 'Đánh giá ') + ex.exercise_name}
                        onClick={() => setEditing({ ...ex, feedback })}
                      >
                        {feedback ? <Check size={15} /> : <Star size={15} />}
                        {feedback
                          ? feedback.outcome === 'skipped'
                            ? 'Đã bỏ qua'
                            : feedback.rating
                              ? feedback.rating + ' / 5'
                              : 'Đã lưu'
                          : 'Đánh giá'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </>
      ) : (
        <h3>Ngày nghỉ · Không có bài tập</h3>
      )}
      {moving && (
        <RescheduleDialog
          {...moving}
          plan={plan}
          days={days}
          close={() => setMoving(undefined)}
          saved={(updated, next, message) => {
            setMoving(undefined);
            setDay(next);
            setNotice(message);
            setError('');
            onChange(updated);
          }}
        />
      )}
      {editing && (
        <ExerciseRatingDialog
          exercise={editing}
          close={() => setEditing(undefined)}
          saved={(value) => {
            setRatings((old) => ({ ...old, [editing.planned_exercise_id]: value }));
            setNotice('Đã lưu đánh giá cho ' + editing.exercise_name + '.');
            setEditing(undefined);
          }}
        />
      )}
      {swapping && (
        <ExerciseSwapDialog
          plan={plan}
          exercise={swapping}
          gearMap={gear}
          hasFeedback={!!(ratings[swapping.planned_exercise_id] ?? swapping.feedback)}
          close={() => setSwapping(undefined)}
          swapped={(updatedPlan, fromName, toName) => {
            setRatings((old) => {
              const next = { ...old };
              delete next[swapping.planned_exercise_id];
              return next;
            });
            setSwapping(undefined);
            setNotice(`Đã đổi bài ${fromName} → ${toName}.`);
            onChange(updatedPlan);
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {applied && plan.goal_id && programPosition(plan).last && !confirm && (
        <button type="button" className="btn-pill btn-teal btn-sm" onClick={() => {
          setFinishing(true);
          setConfirm(true);
        }}>Hoàn tất chương trình</button>
      )}
      <details className="mk-more" open={(confirm && applied && !finishing) || undefined}>
        <summary>
          Tùy chọn lịch tuần <ChevronDown size={16} />
        </summary>
        <p>Lịch tham khảo từ dữ liệu mô phỏng. Thời lượng ước tính gồm khởi động và thả lỏng.</p>
        {applied && <WeekFeedback plan={plan} />}
        {applied && <TrainingConsent />}
        {applied && !confirm && (
          <button type="button" className="mk-stop" onClick={() => setConfirm(true)}>
            Dừng lịch tập
          </button>
        )}
      </details>
      {(plan.status === 'preview' || (applied && confirm)) &&
        (confirm ? (
          <div>
            <p>
              {finishing ? 'Đánh dấu mục tiêu đã hoàn thành và kết thúc lịch này? Nhật ký và đánh giá vẫn được giữ.'
                : applied ? 'Bạn muốn dừng lịch này?'
                : changesGoal ? `Kết thúc mục tiêu ${workoutGoals[program!.base_goal!] || 'hiện tại'} và bắt đầu ${workoutGoals[program!.goal]} từ tuần 1? Nhật ký và đánh giá cũ vẫn được giữ.`
                : program && !program.base_plan_id ? 'Lưu hồ sơ tập luyện và áp dụng chương trình này?'
                : 'Áp dụng lịch này sẽ thay thế ngay lịch tập đang dùng. Tiếp tục?'}
              {!applied && plan.period_start > localDay() && ' Tuần mới chưa bắt đầu. Nếu vẫn đang tập tuần này, hãy để lịch mới ở Bản xem trước.'}
            </p>
            <button className="btn-pill btn-teal" disabled={pending} onClick={change}>
              {pending ? 'Đang lưu…' : changesGoal && !applied ? 'Xác nhận đổi mục tiêu' : 'Xác nhận'}
            </button>
            <button
              className="btn-pill btn-outline"
              disabled={pending}
              onClick={() => { setConfirm(false); setFinishing(false); }}
            >
              Hủy
            </button>
          </div>
        ) : (
          <button className="btn-pill btn-teal" onClick={() => setConfirm(true)}>
            {plan.status === 'preview' ? 'Áp dụng lịch tập' : 'Dừng lịch tập'}
          </button>
        ))}
    </section>
  );
}

export function SavedWeeks({ tab }: { tab: 'applied' | 'history' | 'preview' }) {
  const [rows, setRows] = useState<Summary[]>([]);
  const [plan, setPlan] = useState<Week>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [id, setId] = useState<number>();
  useEffect(() => {
    let live = true;
    if (!session()) return;
    setLoading(true);
    setError('');
    listWeeks()
      .then(async (all) => {
        const matching = all.filter((row) =>
          tab === 'history' ? ['stopped', 'replaced'].includes(row.status) : row.status === tab,
        );
        const selected = matching.find((x) => x.plan_id === id) || matching[0];
        const result = selected && (await getWeek(selected.plan_id));
        if (live) {
          setRows(matching);
          setPlan(result);
        }
      })
      .catch((err) => {
        if (live) setError(err.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [tab, refresh, id]);
  if (!session()) return null;
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={() => setRefresh((v) => v + 1)}>Thử lại</button>
      </p>
    );
  if (loading) return <p>Đang tải lịch tập…</p>;
  if (!plan)
    return (
      <p className="panel-card mk-week">
        {tab === 'applied'
          ? 'Chưa có lịch tập đang áp dụng.'
          : tab === 'preview'
            ? 'Chưa có bản xem trước lịch tập.'
            : 'Chưa có lịch tập cũ.'}
      </p>
    );
  return (
    <>
      {rows.length > 1 && (
        <label className="mk-week-select">
          <Dumbbell size={17} /> Phiên bản lịch tập
          <select value={plan.plan_id} onChange={(e) => setId(Number(e.target.value))}>
            {rows.map((r) => (
              <option key={r.plan_id} value={r.plan_id}>
                #{r.revision} · {r.period_start} – {r.period_end}
              </option>
            ))}
          </select>
        </label>
      )}
      <WeekView
        key={plan.plan_id}
        plan={plan}
        onChange={(next) => {
          setPlan(next);
          if ((tab === 'applied' && next.status !== 'applied') || (tab === 'preview' && next.status !== 'preview')) {
            setRefresh((v) => v + 1);
          }
        }}
      />
    </>
  );
}
