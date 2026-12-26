import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import {
  getExerciseSwapOptions,
  swapPlanExercise,
  type SwapAlternative,
  type SwapOptionsResponse,
  type Week,
} from '../../api/health';
import type { Exercise } from './ExerciseRatingDialog';

type Props = {
  plan: Week;
  exercise: Exercise;
  gearMap: Record<string, string>;
  hasFeedback: boolean;
  close: () => void;
  swapped: (plan: Week, fromName: string, toName: string) => void;
};

export function ExerciseSwapDialog({ plan, exercise, gearMap, hasFeedback, close, swapped }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [loading, setLoading] = useState(true);
  const [options, setOptions] = useState<SwapOptionsResponse | null>(null);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    getExerciseSwapOptions(plan.plan_id, exercise.planned_exercise_id)
      .then((res) => {
        if (live) setOptions(res);
      })
      .catch((err) => {
        if (live) setError((err as Error).message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [plan.plan_id, exercise.planned_exercise_id, reloadTick]);

  async function choose(alt: SwapAlternative) {
    if (pickingId) return;
    setPickingId(alt.source_exercise_ref);
    setError('');
    try {
      const res = await swapPlanExercise(plan.plan_id, exercise.planned_exercise_id, {
        replacement_exercise_id: alt.source_exercise_ref,
        expected_row_version: plan.row_version,
      });
      swapped(res.plan, res.swapped_from, res.swapped_to);
    } catch (err) {
      setError((err as Error).message);
      setPickingId(null);
    }
  }

  const groupLabel =
    options?.body_group_vi ||
    exercise.detail_snapshot?.body_group_vi ||
    exercise.detail_snapshot?.body_part_vi ||
    '';

  return (
    <dialog
      ref={dialog}
      className="wr-dialog wr-swap-dialog"
      aria-labelledby="wr-swap-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!pickingId) close();
      }}
    >
      <div className="wr-swap-body">
        <button
          type="button"
          disabled={!!pickingId}
          className="wr-close"
          onClick={close}
          aria-label="Đóng"
        >
          <X size={19} />
        </button>
        <small>
          Đổi bài tập cùng nhóm cơ{groupLabel ? ` · ${groupLabel}` : ''}
          {options?.model_version ? ` · AI ${options.model_version}` : ''}
        </small>
        <h2 id="wr-swap-title">{exercise.exercise_name}</h2>
        <p className="wr-swap-sub">
          Các bài thay thế được AI V3 lọc theo dụng cụ, trình độ, chấn thương và lịch sử đánh giá của
          bạn, tránh trùng bài đang có trong buổi.
        </p>

        {hasFeedback && (
          <p className="wr-swap-note">
            Vị trí này đã có đánh giá trước đó — đổi sang bài mới sẽ đặt lại đánh giá của bài tập này.
          </p>
        )}

        {error && (
          <p role="alert" className="wr-swap-error">
            {error}{' '}
            {!loading && !options && (
              <button type="button" onClick={() => setReloadTick((v) => v + 1)}>
                Thử lại
              </button>
            )}
          </p>
        )}

        {loading ? (
          <p className="wr-swap-loading">
            <RefreshCw size={15} className="spin" /> AI V3 đang xếp hạng các bài thay thế phù hợp…
          </p>
        ) : options?.alternatives?.length ? (
          <>
            <div className="wr-swap-list">
              {options.alternatives.map((alt, idx) => {
                const eq = alt.detail_snapshot?.equipment;
                const eqLabel =
                  alt.detail_snapshot?.equipment_vi || (eq ? gearMap[eq] || eq : '');
                const partLabel = alt.detail_snapshot?.body_part_vi;
                const reps =
                  alt.reps_min === alt.reps_max
                    ? alt.reps_min
                    : `${alt.reps_min}–${alt.reps_max}`;
                const busy = pickingId === alt.source_exercise_ref;
                return (
                  <div className="wr-swap-item" key={alt.source_exercise_ref}>
                    <div className="wr-swap-info">
                      <div className="wr-swap-head">
                        <span className={idx === 0 ? 'wr-swap-badge top' : 'wr-swap-badge'}>
                          {idx === 0 ? (
                            <>
                              <Sparkles size={12} /> Gợi ý #1
                            </>
                          ) : (
                            `#${idx + 1}`
                          )}
                        </span>
                        {alt.detail_snapshot?.in_other_week_day && (
                          <span className="wr-swap-tag">Có ở ngày khác</span>
                        )}
                      </div>
                      <strong>{alt.exercise_name}</strong>
                      <small className="wr-swap-meta">
                        {alt.sets} hiệp ×{' '}
                        {alt.prescription_type === 'duration'
                          ? `${alt.duration_seconds} giây`
                          : `${reps} lần`}
                        {partLabel ? ` · ${partLabel}` : ''}
                        {eq && eq !== 'Body Only' ? ` · ${eqLabel}` : ' · Không dụng cụ'}
                        {` · Nghỉ ${alt.rest_seconds} giây`}
                      </small>
                    </div>
                    <button
                      type="button"
                      className={idx === 0 ? 'btn-pill btn-teal btn-sm' : 'btn-pill btn-outline btn-sm'}
                      disabled={!!pickingId}
                      onClick={() => choose(alt)}
                    >
                      {busy ? 'Đang đổi…' : 'Chọn bài'}
                    </button>
                  </div>
                );
              })}
            </div>
            {options.total_eligible > options.alternatives.length && (
              <small className="wr-swap-foot">
                Hiển thị top {options.alternatives.length} / {options.total_eligible} bài phù hợp
                nhất theo điểm xếp hạng AI V3.
              </small>
            )}
          </>
        ) : (
          !error && (
            <p className="wr-swap-note">
              {options?.error_message ||
                'Không còn bài tập thay thế phù hợp với dụng cụ và chấn thương hiện tại.'}
            </p>
          )
        )}
      </div>
    </dialog>
  );
}
