import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ClipboardList } from 'lucide-react';
import { nutritionMealTitle } from '../../api/nutritionTitles';
import { api, session, type Summary } from '../../api/health';

type Saved = Summary & {
  validation_snapshot?: {
    totals?: Record<string, number>;
    validation?: { totals?: Record<string, number>; total_kcal?: number };
  } | null;
  meals: {
    planned_meal_id: number;
    meal_name: string;
    meal_role: string;
    source_meal_ref?: string | null;
    items: { food_name: string; source_food_ref?: string | null; quantity_g: number }[];
  }[];
};

export function SavedNutrition({ tab }: { tab: 'applied' | 'preview' | 'history' }) {
  const token = session()?.token;
  const [rows, setRows] = useState<Saved[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    setRows([]);
    setError('');
    if (token)
      api<Summary[]>('/plans?domain=nutrition')
        .then((list) =>
          Promise.all(
            list
              .filter((p) => (tab === 'history' ? ['stopped', 'replaced'].includes(p.status) : p.status === tab))
              .map((p) => api<Saved>('/plans/' + p.plan_id)),
          ),
        )
        .then((plans) => {
          if (live) setRows(plans);
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [token, tab, reload]);

  async function action(plan: Saved, what: 'apply' | 'stop') {
    setPending(true);
    setError('');
    try {
      await api('/plans/' + plan.plan_id + '/' + what, 'POST', { expected_row_version: plan.row_version });
      if (session()?.token === token) setReload((x) => x + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  if (!token) return null;

  return (
    <section className="stack-col">
      {error && (
        <p role="alert" className="status-alert-card error">
          {error}
        </p>
      )}
      {rows.map((p) => {
        const totalKcal =
          p.validation_snapshot?.validation?.totals?.kcal ??
          p.validation_snapshot?.validation?.total_kcal ??
          p.validation_snapshot?.totals?.kcal;
        return (
          <article className="panel-card saved-nutrition-card" key={p.plan_id}>
            <div className="plan-card-header">
              <div>
                <span className={`status-pill ${p.status === 'applied' ? 'active' : p.status}`}>
                  {p.status === 'applied'
                    ? 'Đang áp dụng'
                    : p.status === 'preview'
                    ? 'Bản xem trước'
                    : p.status === 'replaced'
                    ? 'Đã thay thế'
                    : 'Đã dừng'}
                </span>
                <h2>
                  Thực đơn ngày {p.period_start.split('-').reverse().join('/')}
                  {typeof totalKcal === 'number' && (
                    <small className="plan-kcal-meta">
                      {' '}
                      · {totalKcal.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kcal
                    </small>
                  )}
                </h2>
              </div>
              <div className="plan-card-actions">
                {p.status === 'applied' && (
                  <Link to="/nhat-ky/an-uong" className="btn-pill btn-forest btn-sm">
                    <ClipboardList size={14} /> Ghi nhật ký ăn uống
                  </Link>
                )}
                {p.status === 'preview' && (
                  <button
                    type="button"
                    className="btn-pill btn-forest btn-sm"
                    disabled={pending}
                    onClick={() => action(p, 'apply')}
                  >
                    Áp dụng thực đơn
                  </button>
                )}
                {p.status === 'applied' && (
                  <button
                    type="button"
                    className="btn-pill btn-outline btn-sm danger-outline"
                    disabled={pending}
                    onClick={() => action(p, 'stop')}
                  >
                    Dừng thực đơn
                  </button>
                )}
              </div>
            </div>

            <div className="saved-meals-accordion">
              {p.meals.map((m) => (
                <details key={m.planned_meal_id}>
                  <summary>
                    <b>{m.meal_role}</b> ·{' '}
                    {nutritionMealTitle(
                      m.source_meal_ref,
                      m.meal_name,
                      m.meal_role,
                      m.items.map((item) => ({ id: item.source_food_ref, grams: Number(item.quantity_g) })),
                    )}
                  </summary>
                  <ul>
                    {m.items.map((item, i) => (
                      <li key={i}>
                        {item.food_name} · {Number(item.quantity_g).toLocaleString('vi-VN')} g
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </article>
        );
      })}
    </section>
  );
}
