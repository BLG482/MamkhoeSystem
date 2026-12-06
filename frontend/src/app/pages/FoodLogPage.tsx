import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Check, Plus, SkipForward, Trash2, Utensils } from 'lucide-react';
import {
  deleteFoodLog,
  getAppliedPlan,
  readFoodLogs,
  saveFoodLog,
} from '../../data/appStore';
import type { FoodLogRecord, PlanRecord, PlannedMeal } from '../../types';

export function FoodLogPage() {
  const [appliedNutrition, setAppliedNutrition] = useState<PlanRecord | undefined>(() =>
    getAppliedPlan('nutrition')
  );
  const [logs, setLogs] = useState<FoodLogRecord[]>(() => readFoodLogs());
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [customGramsByMeal, setCustomGramsByMeal] = useState<Record<string, number>>({});

  // Off-plan custom meal form (nullable nutrition fields!)
  const [customName, setCustomName] = useState('');
  const [customGrams, setCustomGrams] = useState('250');
  const [customKcal, setCustomKcal] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [formNotice, setFormNotice] = useState('');

  useEffect(() => {
    const sync = () => {
      setAppliedNutrition(getAppliedPlan('nutrition'));
      setLogs(readFoodLogs());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const dayLogs = useMemo(() => logs.filter((l) => l.date === date), [logs, date]);

  const summary = useMemo(() => {
    let kcal = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let hasUnknownNutrition = false;
    let hasUnknownFiber = false;

    dayLogs.forEach((log) => {
      if (log.result === 'skipped') return;
      log.items.forEach((item) => {
        if (item.kcal === null || item.protein === null || item.carbs === null || item.fat === null) {
          hasUnknownNutrition = true;
        } else {
          kcal += item.kcal;
          protein += item.protein;
          carbs += item.carbs;
          fat += item.fat;
        }
        if (!item.fiberTotalKnown) {
          hasUnknownFiber = true;
        }
      });
    });

    return {
      kcal: Math.round(kcal * 10) / 10,
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      hasUnknownNutrition,
      hasUnknownFiber,
    };
  }, [dayLogs]);

  const handleLogPlannedMeal = (meal: PlannedMeal, result: 'logged' | 'skipped') => {
    const targetGrams = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
    const ratio = meal.totalGrams > 0 ? targetGrams / meal.totalGrams : 1;

    setLogs(
      saveFoodLog({
        date,
        plannedMealKey: meal.mealKey,
        mealLabel: `${meal.role}: ${meal.name}`,
        eatenAt: new Date().toISOString(),
        result,
        isOffPlan: false,
        items:
          result === 'skipped'
            ? []
            : [
                {
                  name: meal.name,
                  grams: Math.round(targetGrams),
                  kcal: Math.round(meal.kcal * ratio * 10) / 10,
                  protein: Math.round(meal.protein * ratio * 10) / 10,
                  carbs: Math.round(meal.carbs * ratio * 10) / 10,
                  fat: Math.round(meal.fat * ratio * 10) / 10,
                  fiberVerifiedMinG: Math.round(meal.fiberVerifiedMinG * ratio * 10) / 10,
                  fiberTotalKnown: meal.fiberTotalKnown,
                  nutritionSource: 'plan_snapshot',
                },
              ],
      })
    );
  };

  const handleAddOffPlan = (e: FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customGrams || Number(customGrams) <= 0) {
      setFormNotice('Vui lòng nhập tên món và khối lượng (gram > 0).');
      return;
    }

    const toNullable = (val: string) => (val.trim() === '' ? null : Number(val));

    setLogs(
      saveFoodLog({
        date,
        mealLabel: 'Bữa ngoài kế hoạch',
        eatenAt: new Date().toISOString(),
        result: 'logged',
        isOffPlan: true,
        items: [
          {
            name: customName.trim(),
            grams: Number(customGrams),
            kcal: toNullable(customKcal),
            protein: toNullable(customProtein),
            carbs: toNullable(customCarbs),
            fat: toNullable(customFat),
            fiberVerifiedMinG: null,
            fiberTotalKnown: false,
            nutritionSource: 'user_custom',
          },
        ],
      })
    );
    setCustomName('');
    setCustomKcal('');
    setCustomProtein('');
    setCustomCarbs('');
    setCustomFat('');
    setFormNotice('Đã ghi nhận món ngoài kế hoạch.');
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">UC-30 · UC-34 · NHẬT KÝ ĂN UỐNG THỰC TẾ</span>
          <h1>Ghi nhận bữa ăn theo kế hoạch & ngoài kế hoạch</h1>
          <p>
            Kế hoạch đã áp dụng không tự tính là đã ăn. Các món tự khai bỏ trống dinh dưỡng được lưu <code>NULL</code> và cảnh báo thiếu dữ liệu, không gán 0 kcal.
          </p>
        </div>
        <label className="date-picker-pill">
          <span>Ngày ghi nhận:</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </section>

      <section className="panel-card meal-log-summary-card">
        <div className="meal-log-totals">
          <div>
            <span>Tổng kcal đã xác minh</span>
            <b>{summary.kcal} kcal</b>
          </div>
          <div>
            <span>Chất đạm</span>
            <b>{summary.protein} g</b>
          </div>
          <div>
            <span>Tinh bột</span>
            <b>{summary.carbs} g</b>
          </div>
          <div>
            <span>Chất béo</span>
            <b>{summary.fat} g</b>
          </div>
        </div>

        {(summary.hasUnknownNutrition || summary.hasUnknownFiber) && (
          <div className="null-inline-alert" role="status">
            <AlertTriangle size={16} />
            <span>
              {summary.hasUnknownNutrition
                ? 'Tổng trên là một phần (có món tự khai chưa rõ dinh dưỡng = NULL, không tự quy về 0). '
                : ''}
              {summary.hasUnknownFiber ? 'Tổng chất xơ chưa đầy đủ trên toàn bộ món.' : ''}
            </span>
          </div>
        )}
      </section>

      <div className="two-col-grid">
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <span className="eyebrow-tag">THEO KẾ HOẠCH ĐANG ÁP DỤNG</span>
              <h2>Bữa trong thực đơn</h2>
            </div>
            <span className="panel-icon">
              <Utensils size={18} />
            </span>
          </div>

          {!appliedNutrition?.nutritionPlan ? (
            <div className="meal-log-empty">
              <p>
                Chưa có thực đơn đang áp dụng. Bạn vẫn có thể ghi bữa ngoài kế hoạch bên phải hoặc{' '}
                <Link to="/de-xuat/dinh-duong">đề xuất thực đơn</Link>.
              </p>
            </div>
          ) : (
            <div className="planned-log-list">
              {appliedNutrition.nutritionPlan.meals.map((meal) => {
                const existing = dayLogs.find((l) => l.plannedMealKey === meal.mealKey);
                const gramsValue = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
                return (
                  <div key={meal.mealKey} className="planned-log-item">
                    <div className="planned-log-top">
                      <div>
                        <span className="food-tag">{meal.role}</span>
                        <h3>{meal.name}</h3>
                        <small>
                          Gợi ý: {meal.kcal} kcal · {meal.totalGrams} g
                        </small>
                      </div>
                      {existing && (
                        <span className={`status-pill ${existing.result === 'skipped' ? 'stopped' : 'active'}`}>
                          {existing.result === 'skipped' ? 'Đã bỏ qua' : 'Đã ghi nhận'}
                        </span>
                      )}
                    </div>

                    <div className="planned-log-controls">
                      <label className="gram-adjust">
                        Lượng thực tế (g):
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
                        className="btn-pill btn-teal btn-sm"
                        onClick={() => handleLogPlannedMeal(meal, 'logged')}
                      >
                        <Check size={14} /> Ghi đã ăn
                      </button>
                      <button
                        type="button"
                        className="btn-pill btn-outline btn-sm"
                        onClick={() => handleLogPlannedMeal(meal, 'skipped')}
                      >
                        <SkipForward size={14} /> Bỏ qua bữa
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
              <span className="eyebrow-tag">NGOÀI KẾ HOẠCH (USER_CUSTOM)</span>
              <h2>Tự khai món ăn thêm</h2>
            </div>
            <span className="panel-icon">
              <Plus size={18} />
            </span>
          </div>

          <form className="form-fields" onSubmit={handleAddOffPlan}>
            <label>
              Tên món ăn thực tế
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Ví dụ: Phở bò tái / Cà phê sữa..."
              />
            </label>
            <div className="field-grid two">
              <label>
                Khối lượng (gram)
                <input
                  type="number"
                  min={1}
                  value={customGrams}
                  onChange={(e) => setCustomGrams(e.target.value)}
                />
              </label>
              <label>
                Năng lượng (kcal — bỏ trống = NULL)
                <input
                  type="number"
                  min={0}
                  value={customKcal}
                  onChange={(e) => setCustomKcal(e.target.value)}
                  placeholder="Để trống nếu chưa rõ"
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
                  placeholder="NULL"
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
                  placeholder="NULL"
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
                  placeholder="NULL"
                />
              </label>
            </div>

            <div className="panel-foot-actions">
              <button type="submit" className="btn-pill btn-coral btn-sm">
                <Plus size={15} /> GHI MÓN NGOÀI KẾ HOẠCH
              </button>
              {formNotice && <span className="save-toast">{formNotice}</span>}
            </div>
          </form>
        </section>
      </div>

      <section className="panel-card log-history-card">
        <h2>Nhật ký còn hiệu lực ngày {date} ({dayLogs.length})</h2>
        {dayLogs.length === 0 ? (
          <p className="muted-line">Chưa có bản ghi ăn uống nào trong ngày này.</p>
        ) : (
          <div className="meal-log-list">
            {dayLogs.map((log) => (
              <div key={log.id} className="meal-log-row">
                <div className="meal-log-info">
                  <b>
                    {log.mealLabel}{' '}
                    {log.isOffPlan && <span className="food-tag">Ngoài kế hoạch</span>}
                    {log.result === 'skipped' && <span className="status-pill stopped">Bỏ qua</span>}
                  </b>
                  {log.result === 'skipped' ? (
                    <small>Người dùng đã xác nhận bỏ qua bữa này.</small>
                  ) : (
                    log.items.map((item, idx) => (
                      <small key={idx}>
                        {item.name} ({item.grams} g) ·{' '}
                        {item.kcal === null
                          ? 'Dinh dưỡng: Chưa rõ (NULL)'
                          : `${item.kcal} kcal · Đạm ${item.protein}g · Carb ${item.carbs}g · Béo ${item.fat}g`}
                      </small>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Rút bản ghi"
                  title="Rút bản ghi khỏi thống kê"
                  onClick={() => setLogs(deleteFoodLog(log.id))}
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
