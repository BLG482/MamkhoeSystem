import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Star, X } from 'lucide-react';
import { api, type ExerciseRating, type Week } from '../../api/health';

export type Exercise = Week['sessions'][number]['exercises'][number];
type Props = { exercise: Exercise; close: () => void; saved: (rating: ExerciseRating) => void };
const blank: ExerciseRating = {
  outcome: null,
  rating: null,
  fatigue: null,
  difficulty: null,
  would_repeat: null,
  skip_reason: null,
  comment: null,
};
const reasons = [
  'Không đủ thời gian',
  'Thiếu dụng cụ',
  'Quá khó',
  'Không thích bài này',
  'Không thoải mái khi tập',
  'Khác',
];
const outcomes = [
  ['completed', 'Đã tập xong'],
  ['partial', 'Một phần'],
  ['skipped', 'Bỏ qua'],
] as const;

export function ExerciseRatingDialog({ exercise, close, saved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<ExerciseRating>(exercise.feedback ?? blank);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const skipped = data.outcome === 'skipped';
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function score(field: 'rating' | 'fatigue' | 'difficulty', label: string, words: string[]) {
    const value = data[field];
    return (
      <div className="wr-field">
        <div className="wr-question">
          {label}
          <small>{value ? words[value - 1] : ''}</small>
        </div>
        <div className={'wr-scale ' + field} role="group" aria-label={label}>
          {words.map((word, i) => (
            <button
              type="button"
              key={word}
              aria-label={word}
              title={word}
              aria-pressed={value === i + 1}
              className={field === 'rating' && (value ?? 0) > i ? 'lit' : ''}
              onClick={() => setData({ ...data, [field]: value === i + 1 ? null : i + 1 })}
            >
              {field === 'rating' ? <Star size={24} fill="currentColor" /> : i + 1}
            </button>
          ))}
        </div>
        {field !== 'rating' && (
          <div className="wr-range">
            <small>{words[0]}</small>
            <small>{words[4]}</small>
          </div>
        )}
      </div>
    );
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (pending || !data.outcome) return;
    const body = {
      ...data,
      comment: data.comment?.trim() || null,
      skip_reason: data.outcome === 'completed' ? null : data.skip_reason,
      ...(skipped ? { rating: null, difficulty: null, fatigue: null } : {}),
    };
    setPending(true);
    setError('');
    try {
      await api('/feedback/exercises/' + exercise.planned_exercise_id, 'PUT', body);
      saved(body);
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="wr-dialog"
      aria-labelledby="wr-name"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) close();
      }}
    >
      <form onSubmit={save}>
        <button type="button" disabled={pending} className="wr-close" onClick={close} aria-label="Đóng">
          <X size={19} />
        </button>
        <small>Đánh giá bài tập</small>
        <h2 id="wr-name">{exercise.exercise_name}</h2>
        <fieldset disabled={pending}>
          <div className="wr-scale" role="group" aria-label="Kết quả tập">
            {outcomes.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={data.outcome === key}
                onClick={() => setData({ ...data, outcome: key })}
              >
                {label}
              </button>
            ))}
          </div>
          {data.outcome && data.outcome !== 'completed' && (
            <label className="wr-field">
              Lý do
              <select
                value={data.skip_reason || ''}
                onChange={(e) => setData({ ...data, skip_reason: e.target.value || null })}
              >
                <option value="">Chọn lý do (tùy chọn)</option>
                {data.skip_reason && !reasons.includes(data.skip_reason) && (
                  <option>{data.skip_reason}</option>
                )}
                {reasons.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
          )}
          {data.outcome && !skipped && (
            <>
              {score('rating', 'Bạn thích bài này không?', [
                'Rất không thích',
                'Không thích',
                'Bình thường',
                'Thích',
                'Rất thích',
              ])}
              {score('fatigue', 'Mức mệt sau khi tập', [
                'Không mệt',
                'Hơi mệt',
                'Vừa phải',
                'Mệt',
                'Rất mệt',
              ])}
            </>
          )}
          {data.outcome && (
            <details className="wr-extra">
              <summary>Nhận xét thêm</summary>
              {!skipped && score('difficulty', 'Độ khó', ['Rất dễ', 'Dễ', 'Vừa sức', 'Khó', 'Rất khó'])}
              <label>
                Muốn tập lại?
                <select
                  value={data.would_repeat == null ? '' : String(data.would_repeat)}
                  onChange={(e) =>
                    setData({
                      ...data,
                      would_repeat: e.target.value === '' ? null : e.target.value === 'true',
                    })
                  }
                >
                  <option value="">Chưa quyết định</option>
                  <option value="true">Có</option>
                  <option value="false">Không</option>
                </select>
              </label>
              <textarea
                aria-label="Nhận xét bài tập"
                placeholder="Ghi chú (tùy chọn)"
                maxLength={1000}
                value={data.comment || ''}
                onChange={(e) => setData({ ...data, comment: e.target.value })}
              />
            </details>
          )}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="btn-pill btn-teal" disabled={!data.outcome || pending}>
            {pending ? 'Đang lưu…' : 'Lưu đánh giá'}
          </button>
        </fieldset>
      </form>
    </dialog>
  );
}
