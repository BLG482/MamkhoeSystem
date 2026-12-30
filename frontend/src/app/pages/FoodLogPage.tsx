import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router';
import { AlertTriangle, Check, Plus, SkipForward, Trash2, Utensils } from 'lucide-react';
import {
  createFoodLog,
  deleteRemoteFoodLog,
  getFoodLogs,
  session,
  type RemoteFoodLog,
  type RemoteFoodSummary,
} from '../../api/health';
import { useNutrition } from '../useNutrition';
import type { PlannedMeal } from '../../types';

const EMPTY_SUMMARY: RemoteFoodSummary = {
  energy_kcal: 0,
  protein_g: 0,
  carbohydrate_g: 0,
  fat_g: 0,
  sodium_mg: 0,
  fiber_verified_min_g: 0,
  has_unknown_nutrition: false,
  all_fiber_known: true,
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function FoodLogContent() {
  const { current: remoteNutrition, error: nutritionError } = useNutrition();
  const [logs, setLogs] = useState<RemoteFoodLog[]>([]);
  const [summary, setSummary] = useState<RemoteFoodSummary>(EMPTY_SUMMARY);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [customGramsByMeal, setCustomGramsByMeal] = useState<Record<string, number>>({});
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Off-plan custom meal form (nullable nutrition fields)
  const [customName, setCustomName] = useState('');
  const [customGrams, setCustomGrams] = useState('250');
  const [customKcal, setCustomKcal] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [formNotice, setFormNotice] = useState('');

  const loadDayLogs = useCallback(async (targetDate: string) => {
    setLoadingLogs(true);
    setError('');
    try {
      const res = await getFoodLogs(targetDate);
      setLogs(res.logs);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được nhật ký ăn uống.');
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    void loadDayLogs(date);
  }, [date, loadDayLogs]);

  const handleLogPlannedMeal = async (meal: PlannedMeal, result: 'logged' | 'skipped') => {
    if (busy) return;
    const rawGrams = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
    const targetGrams = Math.max(1, Math.min(5000, Math.round(rawGrams || meal.totalGrams || 100)));
    const ratio = meal.totalGrams > 0 ? targetGrams / meal.totalGrams : 1;

    setBusy(true);
    setError('');
    setFormNotice('');
    try {
      const res = await createFoodLog({
        planned_meal_key: meal.mealKey.slice(0, 36),
        eaten_date: date,
        result,
        note: `${meal.role}: ${meal.name}`,
        items:
          result === 'skipped'
            ? []
            : [
                {
                  food_name: meal.name,
                  quantity: 1,
                  unit_label: 'phần',
                  quantity_g: targetGrams,
                  energy_kcal: round1(meal.kcal * ratio),
                  protein_g: round1(meal.protein * ratio),
                  carbohydrate_g: round1(meal.carbs * ratio),
                  fat_g: round1(meal.fat * ratio),
                  sodium_mg: Math.round(meal.sodiumMg * ratio),
                  fiber_total_g: meal.fiberTotalKnown ? round1(meal.fiberVerifiedMinG * ratio) : null,
                  fiber_verified_min_g: round1(meal.fiberVerifiedMinG * ratio),
                  nutrition_source: 'plan_snapshot',
                },
              ],
      });
      setLogs(res.logs);
      setSummary(res.summary);
      setFormNotice(
        result === 'skipped'
          ? `Đã ghi nhận bỏ qua "${meal.name}".`
          : `Đã lưu "${meal.name}" vào nhật ký ngày ${date}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được nhật ký bữa ăn.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddOffPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!customName.trim() || !customGrams || Number(customGrams) <= 0) {
      setFormNotice('Vui lòng nhập tên món và khối lượng lớn hơn 0 gram.');
      return;
    }

    const toNullable = (val: string) => (val.trim() === '' ? null : Number(val));
    setBusy(true);
    setError('');
    setFormNotice('');
    try {
      const res = await createFoodLog({
        eaten_date: date,
        result: 'logged',
        note: 'Bữa ngoài kế hoạch',
        items: [
          {
            food_name: customName.trim(),
            quantity: 1,
            unit_label: 'g',
            quantity_g: Number(customGrams),
            energy_kcal: toNullable(customKcal),
            protein_g: toNullable(customProtein),
            carbohydrate_g: toNullable(customCarbs),
            fat_g: toNullable(customFat),
            fiber_total_g: null,
            fiber_verified_min_g: null,
            nutrition_source: 'user_custom',
          },
        ],
      });
      setLogs(res.logs);
      setSummary(res.summary);
      setCustomName('');
      setCustomKcal('');
      setCustomProtein('');
      setCustomCarbs('');
      setCustomFat('');
      setFormNotice('Đã lưu món ngoài kế hoạch vào tài khoản.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được món ngoài kế hoạch.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (foodLogId: number) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteRemoteFoodLog(foodLogId);
      await loadDayLogs(date);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không rút được bản ghi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Nhật ký ăn uống thực tế</h1>
          <p>
            Kế hoạch đã áp dụng không tự tính là đã ăn. Nếu bạn tự khai món và bỏ trống số liệu chưa rõ, hệ thống sẽ giữ là chưa có thông tin thay vì tự tính thành 0.
          </p>
        </div>
        <label className="date-picker-pill">
          <span>Ngày ghi nhận</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </section>

      {(error || nutritionError) && (
        <div className="null-inline-alert" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>{error || nutritionError}</span>
        </div>
      )}

      <section className="panel-card meal-log-summary-card">
        <div className="meal-log-totals">
          <div>
            <span>Tổng kcal đã xác minh</span>
            <b>{summary.energy_kcal} kcal</b>
          </div>
          <div>
            <span>Chất đạm</span>
            <b>{summary.protein_g} g</b>
          </div>
          <div>
            <span>Tinh bột</span>
            <b>{summary.carbohydrate_g} g</b>
          </div>
          <div>
            <span>Chất béo</span>
            <b>{summary.fat_g} g</b>
          </div>
        </div>

        {(summary.has_unknown_nutrition || !summary.all_fiber_known) && (
          <div className="null-inline-alert" role="status">
            <AlertTriangle size={16} />
            <span>
              {summary.has_unknown_nutrition
                ? 'Tổng trên là một phần vì có món tự khai chưa rõ thông tin dinh dưỡng (không tự tính thành 0). '
                : ''}
              {!summary.all_fiber_known ? 'Tổng chất xơ chưa đầy đủ trên toàn bộ món đã ghi.' : ''}
            </span>
          </div>
        )}
      </section>

      <div className="two-col-grid">
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>Bữa trong thực đơn đang áp dụng</h2>
            </div>
            <span className="panel-icon">
              <Utensils size={18} />
            </span>
          </div>

          {!remoteNutrition ? (
            <div className="meal-log-empty">
              <p>
                Bạn chưa áp dụng thực đơn nào. Vẫn có thể ghi món ngoài kế hoạch bên phải hoặc{' '}
                <Link to="/de-xuat/dinh-duong">đề xuất thực đơn</Link>.
              </p>
            </div>
          ) : (
            <div className="planned-log-list">
              {remoteNutrition.meals.map((meal) => {
                const existing = logs.find((l) => l.planned_meal_key === meal.mealKey.slice(0, 36));
                const gramsValue = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
                return (
                  <div key={meal.mealKey} className="planned-log-item">
                    <div className="planned-log-top">
                      <div>
                        <span className="food-tag">{meal.role}</span>
                        <h3>{meal.name}</h3>
                        <small>
                          Gợi ý: {meal.kcal} kcal, {meal.totalGrams} g
                        </small>
                      </div>
                      {existing && (
                        <span
                          className={`status-pill ${
                            existing.result === 'skipped' ? 'stopped' : 'active'
                          }`}
                        >
                          {existing.result === 'skipped' ? 'Đã bỏ qua' : 'Đã ghi nhận'}
                        </span>
                      )}
                    </div>

                    <div className="planned-log-controls">
                      <label className="gram-adjust">
                        Thực tế (g)
                        <input
                          type="number"
                          min={10}
                          max={2000}
                          value={gramsValue}
                          onChange={(e) =>
                            setCustomGramsByMeal({
                              ...customGramsByMeal,
                              [meal.mealKey]: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-forest btn-sm"
                        onClick={() => void handleLogPlannedMeal(meal, 'logged')}
                      >
                        <Check size={14} /> Ghi đã ăn
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-outline btn-sm"
                        onClick={() => void handleLogPlannedMeal(meal, 'skipped')}
                      >
                        <SkipForward size={14} /> Bỏ qua
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>Tự khai món ăn ngoài kế hoạch</h2>
            </div>
            <span className="panel-icon">
              <Plus size={18} />
            </span>
          </div>

          <form className="form-fields" onSubmit={(e) => void handleAddOffPlan(e)}>
            <label>
              Tên món ăn thực tế
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Ví dụ: Phở bò tái, cà phê sữa"
              />
            </label>
            <div className="field-grid two">
              <label>
                Khối lượng (gram)
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={customGrams}
                  onChange={(e) => setCustomGrams(e.target.value)}
                />
              </label>
              <label>
                Năng lượng (kcal)
                <input
                  type="number"
                  min={0}
                  value={customKcal}
                  onChange={(e) => setCustomKcal(e.target.value)}
                  placeholder="Bỏ trống nếu chưa rõ"
                />
              </label>
            </div>
            <div className="field-grid three">
              <label>
                Đạm (g)
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={customProtein}
                  onChange={(e) => setCustomProtein(e.target.value)}
                  placeholder="Chưa rõ"
                />
              </label>
              <label>
                Carb (g)
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={customCarbs}
                  onChange={(e) => setCustomCarbs(e.target.value)}
                  placeholder="Chưa rõ"
                />
              </label>
              <label>
                Béo (g)
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={customFat}
                  onChange={(e) => setCustomFat(e.target.value)}
                  placeholder="Chưa rõ"
                />
              </label>
            </div>

            <div className="panel-foot-actions">
              <button type="submit" disabled={busy} className="btn-pill btn-forest btn-sm">
                <Plus size={15} /> {busy ? 'Đang lưu...' : 'Thêm vào nhật ký'}
              </button>
              {formNotice && <span className="save-toast">{formNotice}</span>}
            </div>
          </form>
        </section>
      </div>

      <section className="panel-card log-history-card">
        <h2>Nhật ký ngày {date} ({logs.length})</h2>
        {loadingLogs ? (
          <p className="muted-line">Đang tải nhật ký ăn uống...</p>
        ) : logs.length === 0 ? (
          <p className="muted-line">Chưa có bản ghi ăn uống nào trong ngày này.</p>
        ) : (
          <div className="meal-log-list">
            {logs.map((log) => {
              const isOffPlan = !log.planned_meal_key;
              const label =
                log.note || (log.planned_meal_key ? 'Bữa theo kế hoạch' : 'Bữa ngoài kế hoạch');
              return (
                <div key={log.food_log_id} className="meal-log-row">
                  <div className="meal-log-info">
                    <b>
                      {label}
                      {isOffPlan && <span className="food-tag">Ngoài kế hoạch</span>}
                      {log.result === 'skipped' && <span className="status-pill stopped">Bỏ qua</span>}
                    </b>
                    {log.result === 'skipped' ? (
                      <small>Bạn đã xác nhận bỏ qua bữa này.</small>
                    ) : (
                      log.items.map((item, idx) => {
                        const missingMacro =
                          item.energy_kcal == null ||
                          item.protein_g == null ||
                          item.carbohydrate_g == null ||
                          item.fat_g == null;
                        return (
                          <small key={item.food_log_item_id ?? idx}>
                            {item.food_name} ({Number(item.quantity_g)} g),{' '}
                            {missingMacro
                              ? 'chưa có thông tin dinh dưỡng'
                              : `${Number(item.energy_kcal)} kcal, đạm ${Number(item.protein_g)}g, carb ${Number(item.carbohydrate_g)}g, béo ${Number(item.fat_g)}g`}
                          </small>
                        );
                      })
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    className="icon-button"
                    aria-label="Rút bản ghi"
                    title="Rút bản ghi khỏi thống kê"
                    onClick={() => void handleDelete(log.food_log_id)}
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

export function FoodLogPage() {
  const { login } = useOutletContext<{ login: () => void }>();
  const auth = session();

  if (auth?.token) {
    return <FoodLogContent />;
  }

  return (
    <div className="container page-section">
      <div className="empty-filter-box">
        <Utensils size={36} className="admin-shield-icon" />
        <h2>Đăng nhập để ghi nhật ký ăn uống</h2>
        <p>
          Tất cả bữa ăn đã ghi, món tự khai và thống kê năng lượng hằng ngày của bạn được đồng bộ an toàn theo tài khoản.
        </p>
        <div className="cta-band-actions">
          <button type="button" className="btn-pill btn-forest" onClick={login}>
            Đăng nhập
          </button>
          <Link to="/dang-ky?redirect=/nhat-ky/an-uong" className="btn-pill btn-outline">
            Tạo tài khoản
          </Link>
        </div>
      </div>
    </div>
  );
}
