import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, X } from 'lucide-react';
import { api, type Week } from '../../api/health';

type Session = Week['sessions'][number];
type Day = { date: Date; iso: string; workout?: Session };

export function dayLabel(date: Date) {
  return date.toLocaleDateString('vi-VN', { weekday: 'short', day: 'numeric', month: 'numeric' });
}

function muscleGroups(session: Session) {
  const groups = new Map<string, string>();
  for (const ex of session.exercises) {
    const detail = ex.detail_snapshot;
    const key = detail?.body_group || detail?.body_group_vi;
    if (key) groups.set(key, detail?.body_group_vi || key);
  }
  return groups;
}

function overlapWarnings(days: Day[], from: number, to: number) {
  const proposed = days.map((d) => d.workout);
  [proposed[from], proposed[to]] = [proposed[to], proposed[from]];
  const warnings: string[] = [];
  for (let i = 1; i < days.length; i++) {
    if (![i - 1, i].includes(from) && ![i - 1, i].includes(to)) continue;
    const prev = proposed[i - 1];
    const next = proposed[i];
    if (!prev || !next) continue;
    const left = muscleGroups(prev);
    const shared = [...muscleGroups(next)].filter(([key]) => left.has(key));
    if (shared.length) {
      warnings.push(
        `${dayLabel(days[i - 1].date)} và ${dayLabel(days[i].date)} cùng tập ${shared.map(([, label]) => label).join(', ')}.`,
      );
    }
  }
  return warnings;
}

type Props = {
  plan: Week;
  days: Day[];
  from: number;
  initialTarget?: number;
  close: () => void;
  saved: (plan: Week, day: number, message: string) => void;
};

export function RescheduleDialog({ plan, days, from, initialTarget, close, saved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [to, setTo] = useState(initialTarget);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const source = days[from].workout!;
  const other = to === undefined ? undefined : days[to].workout;
  const warnings = to === undefined ? [] : overlapWarnings(days, from, to);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function save() {
    if (pending || to === undefined) return;
    setPending(true);
    setError('');
    try {
      const updated = await api<Week>(
        `/plans/${plan.plan_id}/sessions/${source.session_key}/date`, 'PUT',
        { target_date: days[to].iso, expected_row_version: plan.row_version },
      );
      saved(updated, to, other
        ? `Đã đổi chỗ hai buổi ${dayLabel(days[from].date)} và ${dayLabel(days[to].date)}.`
        : `Đã chuyển buổi tập sang ${dayLabel(days[to].date)}.`);
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="wr-dialog mk-move" aria-labelledby="move-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}
    >
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <button type="button" className="wr-close" aria-label="Đóng" disabled={pending} onClick={close}>
          <X size={19} />
        </button>
        <h2 id="move-title">Đổi ngày tập</h2>
        <p><strong>{dayLabel(days[from].date)}</strong> · {source.session_name}</p>
        <fieldset disabled={pending}>
          <legend>Chọn ngày mới</legend>
          {days.map(({ date, iso, workout }, i) => i !== from && (
            <button type="button" key={iso} aria-pressed={to === i} className="mk-move-day"
              onClick={() => { setTo(i); setError(''); }}
            >
              <strong>{dayLabel(date)}</strong>
              <span>{workout ? workout.session_name : 'Ngày nghỉ'}</span>
              {workout && <ArrowLeftRight size={16} aria-label="Đổi chỗ" />}
            </button>
          ))}
        </fieldset>
        <div aria-live="polite">
          {other && <p>Buổi <strong>{other.session_name}</strong> sẽ chuyển sang {dayLabel(days[from].date)}.</p>}
          {warnings.length > 0 && (
            <div className="mk-move-warning">
              <strong><AlertTriangle size={16} /> Trùng nhóm cơ hai ngày liên tiếp</strong>
              {warnings.map((warning) => <div key={warning}>{warning}</div>)}
            </div>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="mk-form-actions">
          <button type="button" className="btn-pill btn-outline" disabled={pending} onClick={close}>Hủy</button>
          <button type="submit" className="btn-pill btn-teal" disabled={pending || to === undefined}>
            {pending ? 'Đang lưu…' : other
              ? warnings.length ? 'Vẫn đổi chỗ' : 'Đổi chỗ'
              : warnings.length ? 'Vẫn đổi ngày' : 'Lưu ngày tập'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
