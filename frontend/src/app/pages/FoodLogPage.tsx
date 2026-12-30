import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router';
import {
  AlertTriangle,
  Check,
  Plus,
  Search,
  SkipForward,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  createFoodLog,
  deleteRemoteFoodLog,
  getFoodLogs,
  session,
  type RemoteFoodLog,
  type RemoteFoodSummary,
} from '../../api/health';
import {
  QUICK_VN_FOOD_CODES,
  scaleVnFood,
  searchVnFoods,
  VN_FOODS,
  type VnFoodItem,
} from '../../data/vnFoods';
import { today } from '../../api/profile';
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
const pct = (val: number, max: number) =>
  max > 0 ? Math.min(100, Math.max(0, Math.round((val / max) * 100))) : 0;

function getMealSortOrder(log: RemoteFoodLog): number {
  const note = (log.note || '').trim().toLocaleLowerCase('vi');
  if (note.startsWith('bữa sáng:')) return 1;
  if (note.startsWith('bữa phụ sáng:')) return 2;
  if (note.startsWith('bữa trưa:')) return 3;
  if (note.startsWith('bữa phụ chiều:')) return 4;
  if (note.startsWith('bữa tối:')) return 5;
  if (note.startsWith('bữa phụ tối:')) return 6;
  return 7;
}

function FoodLogContent() {
  const { current: remoteNutrition, error: nutritionError } = useNutrition();
  const [logs, setLogs] = useState<RemoteFoodLog[]>([]);
  const [summary, setSummary] = useState<RemoteFoodSummary>(EMPTY_SUMMARY);
  const [date, setDate] = useState(today);
  const [customGramsByMeal, setCustomGramsByMeal] = useState<Record<string, number>>({});
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [loadedDate, setLoadedDate] = useState('');
  const requestId = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Quick Vietnamese food search & off-plan custom meal form
  const [foodQuery, setFoodQuery] = useState('');
  const [selectedCatalogFood, setSelectedCatalogFood] = useState<VnFoodItem | null>(null);
  const [customName, setCustomName] = useState('');
  const [customGrams, setCustomGrams] = useState('250');
  const [customKcal, setCustomKcal] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [formNotice, setFormNotice] = useState('');

  const loadDayLogs = useCallback(async (targetDate: string) => {
    const id = ++requestId.current;
    setLoadingLogs(true);
    setLoadedDate('');
    setLogs([]);
    setSummary(EMPTY_SUMMARY);
    setError('');
    try {
      const res = await getFoodLogs(targetDate);
      if (requestId.current !== id) return;
      setLoadedDate(targetDate);
      setLogs(res.logs);
      setSummary(res.summary);
    } catch (err) {
      if (requestId.current === id) setError(err instanceof Error ? err.message : 'Không tải được nhật ký ăn uống.');
    } finally {
      if (requestId.current === id) setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    setFormNotice('');
    if (date) void loadDayLogs(date);
    return () => { requestId.current += 1; };
  }, [date, loadDayLogs]);

  const dayReady = Boolean(date) && loadedDate === date && !loadingLogs && logs.every((log) => log.eaten_date.slice(0, 10) === date);
  const locked = busy || !dayReady;

  const searchMatches = useMemo(() => searchVnFoods(foodQuery, 8), [foodQuery]);
  const quickFoods = useMemo(
    () =>
      QUICK_VN_FOOD_CODES.map((code) => VN_FOODS.find((f) => f.code === code)).filter(
        Boolean
      ) as VnFoodItem[],
    []
  );
  const suggestionSnacks = useMemo(
    () =>
      ['sua-chua-hy-lap', 'trung-ga-luoc', 'uc-ga-ap-chao']
        .map((code) => VN_FOODS.find((f) => f.code === code))
        .filter(Boolean) as VnFoodItem[],
    []
  );

  const applyCatalogFood = (food: VnFoodItem) => {
    const scaled = scaleVnFood(food, food.defaultGrams);
    setSelectedCatalogFood(food);
    setFoodQuery('');
    setCustomName(food.name);
    setCustomGrams(String(food.defaultGrams));
    setCustomKcal(String(scaled.kcal));
    setCustomProtein(String(scaled.protein));
    setCustomCarbs(String(scaled.carbs));
    setCustomFat(String(scaled.fat));
    setFormNotice(`Đã điền nhanh "${food.name}" (${food.unitHint}). Bạn có thể chỉnh gram để tự tính lại.`);
  };

  const handleGramsChange = (rawVal: string) => {
    setCustomGrams(rawVal);
    if (selectedCatalogFood && rawVal.trim() !== '') {
      const g = Number(rawVal);
      if (Number.isFinite(g) && g > 0) {
        const scaled = scaleVnFood(selectedCatalogFood, g);
        setCustomKcal(String(scaled.kcal));
        setCustomProtein(String(scaled.protein));
        setCustomCarbs(String(scaled.carbs));
        setCustomFat(String(scaled.fat));
      }
    }
  };

  const currentPlanMealKeys = useMemo(
    () => new Set((remoteNutrition?.meals || []).map((m) => m.mealKey.slice(0, 36))),
    [remoteNutrition]
  );

  const stalePlanLogs = useMemo(
    () =>
      currentPlanMealKeys.size === 0
        ? []
        : logs.filter(
            (l) => Boolean(l.planned_meal_key) && !currentPlanMealKeys.has(l.planned_meal_key!)
          ),
    [logs, currentPlanMealKeys]
  );

  const sortedLogs = useMemo(
    () =>
      [...logs].sort((a, b) => {
        const ordDiff = getMealSortOrder(a) - getMealSortOrder(b);
        if (ordDiff !== 0) return ordDiff;
        return a.food_log_id - b.food_log_id;
      }),
    [logs]
  );

  const handleLogPlannedMeal = async (meal: PlannedMeal, result: 'logged' | 'skipped') => {
    if (locked) return;
    const rawGrams = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
    const targetGrams = Math.max(1, Math.min(5000, Math.round(rawGrams || meal.totalGrams || 100)));
    const ratio = meal.totalGrams > 0 ? targetGrams / meal.totalGrams : 1;
    const mealKey = meal.mealKey.slice(0, 36);
    const rolePrefix = `${meal.role.trim().toLocaleLowerCase('vi')}:`;

    setBusy(true);
    setError('');
    setFormNotice('');
    try {
      // Remove superseded logs for the same meal slot from an earlier plan on the same date
      const superseded = logs.filter(
        (l) =>
          l.planned_meal_key &&
          l.planned_meal_key !== mealKey &&
          (l.note || '').trim().toLocaleLowerCase('vi').startsWith(rolePrefix)
      );
      for (const old of superseded) {
        await deleteRemoteFoodLog(old.food_log_id, date);
      }

      const res = await createFoodLog({
        planned_meal_key: mealKey,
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
    if (locked) return;
    if (!customName.trim() || !customGrams || Number(customGrams) <= 0) {
      setFormNotice('Vui lòng nhập tên món và khối lượng lớn hơn 0 gram.');
      return;
    }

    const grams = Number(customGrams);
    const toNullable = (val: string) => (val.trim() === '' ? null : Number(val));
    const catalogScaled = selectedCatalogFood ? scaleVnFood(selectedCatalogFood, grams) : null;

    setBusy(true);
    setError('');
    setFormNotice('');
    try {
      const res = await createFoodLog({
        eaten_date: date,
        result: 'logged',
        note: selectedCatalogFood ? 'Món nhanh (tham khảo)' : 'Bữa ngoài kế hoạch',
        items: [
          {
            source_food_ref: selectedCatalogFood ? `vn:${selectedCatalogFood.code}` : null,
            food_name: customName.trim(),
            quantity: 1,
            unit_label: 'g',
            quantity_g: grams,
            energy_kcal: toNullable(customKcal),
            protein_g: toNullable(customProtein),
            carbohydrate_g: toNullable(customCarbs),
            fat_g: toNullable(customFat),
            sodium_mg: catalogScaled ? catalogScaled.sodiumMg : null,
            fiber_total_g: catalogScaled ? catalogScaled.fiber : null,
            fiber_verified_min_g: catalogScaled ? catalogScaled.fiber : null,
            nutrition_source: selectedCatalogFood ? 'catalog' : 'user_custom',
          },
        ],
      });
      setLogs(res.logs);
      setSummary(res.summary);
      setSelectedCatalogFood(null);
      setCustomName('');
      setCustomKcal('');
      setCustomProtein('');
      setCustomCarbs('');
      setCustomFat('');
      setFormNotice('Đã lưu món vào nhật ký tài khoản.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được món ngoài kế hoạch.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (foodLogId: number) => {
    if (locked) return;
    setBusy(true);
    setError('');
    try {
      await deleteRemoteFoodLog(foodLogId, date);
      await loadDayLogs(date);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không rút được bản ghi.');
    } finally {
      setBusy(false);
    }
  };

  const handleCleanupStale = async () => {
    if (locked || stalePlanLogs.length === 0) return;
    setBusy(true);
    setError('');
    setFormNotice('');
    try {
      for (const old of stalePlanLogs) {
        await deleteRemoteFoodLog(old.food_log_id, date);
      }
      await loadDayLogs(date);
      setFormNotice(`Đã dọn ${stalePlanLogs.length} bữa từ thực đơn cũ.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không dọn được các bữa thực đơn cũ.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearDay = async () => {
    if (locked || logs.length === 0) return;
    if (!window.confirm(`Xóa toàn bộ ${logs.length} bản ghi ăn uống trong ngày ${date}?`)) return;
    setBusy(true);
    setError('');
    setFormNotice('');
    try {
      for (const row of logs) {
        await deleteRemoteFoodLog(row.food_log_id, date);
      }
      await loadDayLogs(date);
      setFormNotice(`Đã xóa toàn bộ nhật ký ngày ${date}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xóa được nhật ký ngày.');
    } finally {
      setBusy(false);
    }
  };

  const loggedItems = logs.filter((log) => log.result === 'logged').flatMap((log) => log.items);
  const formatTotal = (field: 'energy_kcal' | 'protein_g' | 'carbohydrate_g' | 'fat_g', unit: string) => {
    if (!dayReady) return '—';
    const known = loggedItems.filter((item) => item[field] != null).length;
    if (!known && loggedItems.length) return 'Chưa rõ';
    return (known < loggedItems.length ? '≥ ' : '') + summary[field] + ' ' + unit;
  };
  const targetKcal = remoteNutrition ? Math.round(remoteNutrition.totalKcal) : 0;
  const targetProtein = remoteNutrition ? Math.round(remoteNutrition.targets.proteinMin) : 0;
  const remKcal = targetKcal - Math.round(summary.energy_kcal);
  const remProtein = round1(targetProtein - summary.protein_g);
  const overKcal = remKcal < -150;

  let budgetMessage = '';
  if (remoteNutrition) {
    if (summary.has_unknown_nutrition) {
      budgetMessage = 'Một số món thiếu số liệu. Hãy bổ sung thông tin trước khi tính lượng còn thiếu.';
    } else if (!logs.some((log) => log.result === 'logged')) {
      budgetMessage = `Ngày này chưa có bữa ăn nào được ghi. Ngân sách mục tiêu khoảng ${targetKcal} kcal và tối thiểu ${targetProtein} g đạm.`;
    } else if (overKcal) {
      budgetMessage = `Bạn đã vượt khoảng ${Math.abs(remKcal)} kcal so với kế hoạch ngày. Hãy ưu tiên rau xanh, nước lọc và giảm món ngọt/chiên rán ở bữa còn lại.`;
    } else if (remProtein > 12 && remKcal > 150) {
      budgetMessage = `Còn dư khoảng ${remKcal} kcal và thiếu ${remProtein} g đạm để đạt mục tiêu. Bạn có thể chọn nhanh một món giàu đạm bên dưới.`;
    } else if (remKcal >= -150 && remKcal <= 150) {
      budgetMessage = 'Tuyệt vời! Bạn đã nạp khá sát mục tiêu năng lượng hôm nay.';
    } else {
      budgetMessage = `Còn dư khoảng ${remKcal} kcal trong ngày hôm nay${remProtein > 0 ? `, nên ưu tiên thêm khoảng ${remProtein} g đạm` : ''}.`;
    }
  }

  const loggedPlannedCount = remoteNutrition
    ? remoteNutrition.meals.filter((m) =>
        logs.some((l) => l.planned_meal_key === m.mealKey.slice(0, 36) && l.result === 'logged')
      ).length
    : 0;

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Nhật ký ăn uống thực tế</h1>
          <p>
            Kế hoạch đã áp dụng không tự tính là đã ăn. Bạn có thể tìm nhanh món Việt phổ biến để tự điền dinh dưỡng, hoặc tự khai và bỏ trống số liệu chưa rõ.
          </p>
        </div>
        <div className="head-quick-links">
          <Link to="/ke-hoach?tab=grocery" className="btn-pill btn-outline btn-sm">
            Danh sách đi chợ
          </Link>
          <label className="date-picker-pill">
            <span>Ngày ghi nhận</span>
            <input type="date" disabled={busy} value={date} onChange={(e) => { if (e.target.value) setDate(e.target.value); }} />
          </label>
        </div>
      </section>

      {error && !dayReady && !loadingLogs && (
        <button type="button" className="btn-pill btn-outline btn-sm" onClick={() => void loadDayLogs(date)}>Tải lại nhật ký</button>
      )}
      {(error || nutritionError) && (
        <div className="null-inline-alert" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>{error || nutritionError}</span>
        </div>
      )}

      <section className="panel-card meal-log-summary-card">
        <div className="meal-log-totals five">
          <div>
            <span>Tổng kcal đã xác minh</span>
            <b>{formatTotal('energy_kcal', 'kcal')}</b>
          </div>
          <div>
            <span>Chất đạm</span>
            <b>{formatTotal('protein_g', 'g')}</b>
          </div>
          <div>
            <span>Tinh bột</span>
            <b>{formatTotal('carbohydrate_g', 'g')}</b>
          </div>
          <div>
            <span>Chất béo</span>
            <b>{formatTotal('fat_g', 'g')}</b>
          </div>
          <div>
            <span>Chất xơ</span>
            <b>{summary.all_fiber_known ? '' : '≥ '}{summary.fiber_verified_min_g} g</b>
          </div>
        </div>

        {(summary.has_unknown_nutrition || !summary.all_fiber_known) && (
          <div className="null-inline-alert" role="status">
            <AlertTriangle size={16} />
            <span>
              {summary.has_unknown_nutrition
                ? 'Tổng trên là một phần vì có món tự khai chưa rõ thông tin dinh dưỡng (không tự tính thành 0). '
                : ''}
              {!summary.all_fiber_known
                ? 'Một số món bạn ghi chưa có đủ số liệu chất xơ, nên con số chất xơ phía trên là mức tối thiểu đã xác minh.'
                : ''}
            </span>
          </div>
        )}
      </section>

      {dayReady && remoteNutrition && (
        <section className={`panel-card daily-budget-card ${overKcal ? 'is-over' : ''}`}>
          <div className="panel-head">
            <div>
              <h2>Ngân sách dinh dưỡng trong ngày</h2>
              <p className="muted-line">{budgetMessage}</p>
            </div>
            <span className="panel-icon">
              <Sparkles size={18} />
            </span>
          </div>

          {!summary.has_unknown_nutrition && <div className="budget-meters">
            <div className="budget-meter-item">
              <div className="budget-meter-top">
                <span>Năng lượng</span>
                <b>
                  {Math.round(summary.energy_kcal)} / {targetKcal} kcal ({remKcal >= 0 ? `còn ${remKcal}` : `vượt ${Math.abs(remKcal)}`} kcal)
                </b>
              </div>
              <div className="budget-bar">
                <i
                  className={overKcal ? 'over' : ''}
                  style={{ width: `${pct(summary.energy_kcal, targetKcal)}%` }}
                />
              </div>
            </div>

            <div className="budget-meter-item">
              <div className="budget-meter-top">
                <span>Chất đạm tối thiểu</span>
                <b>
                  {summary.protein_g} / {targetProtein} g ({remProtein > 0 ? `thiếu ${remProtein} g` : 'đã đạt'})
                </b>
              </div>
              <div className="budget-bar">
                <i
                  className="protein"
                  style={{ width: `${pct(summary.protein_g, targetProtein)}%` }}
                />
              </div>
            </div>
          </div>}

          {!summary.has_unknown_nutrition && !overKcal && (remProtein > 12 || remKcal > 150) && (
            <div className="budget-quick-suggestions">
              <small>Gợi ý bù đạm nhanh:</small>
              <div className="vn-food-chips">
                {suggestionSnacks.map((food) => {
                  const s = scaleVnFood(food, food.defaultGrams);
                  return (
                    <button
                      key={food.code}
                      type="button"
                      className="vn-food-chip"
                      onClick={() => applyCatalogFood(food)}
                    >
                      + {food.name} ({s.kcal} kcal · {s.protein}g đạm)
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="two-col-grid">
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>Bữa trong thực đơn đang áp dụng</h2>
            </div>
            {remoteNutrition ? (
              <span className="planned-progress-pill">
                {loggedPlannedCount}/{remoteNutrition.meals.length} bữa
              </span>
            ) : (
              <span className="panel-icon">
                <Utensils size={18} />
              </span>
            )}
          </div>

          {!remoteNutrition ? (
            <div className="meal-log-empty">
              <p>
                Bạn chưa áp dụng thực đơn nào. Vẫn có thể ghi món ngoài kế hoạch bên phải hoặc{' '}
                <Link to="/de-xuat/dinh-duong">đề xuất thực đơn</Link>.
              </p>
            </div>
          ) : (
            <div className="planned-log-list compact">
              {remoteNutrition.meals.map((meal) => {
                const existing = logs.find((l) => l.planned_meal_key === meal.mealKey.slice(0, 36));
                const gramsValue = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
                const stateClass =
                  existing?.result === 'logged'
                    ? 'is-logged'
                    : existing?.result === 'skipped'
                    ? 'is-skipped'
                    : '';
                return (
                  <div key={meal.mealKey} className={`planned-log-item compact ${stateClass}`}>
                    <div className="planned-meal-head">
                      <div className="planned-meal-meta">
                        <span className="food-tag compact">{meal.role}</span>
                        <span className="planned-meal-kcal">
                          {Math.round(meal.kcal)} kcal · {meal.totalGrams} g
                        </span>
                      </div>
                      {existing && (
                        <span
                          className={`status-pill compact ${
                            existing.result === 'skipped' ? 'stopped' : 'active'
                          }`}
                        >
                          {existing.result === 'skipped' ? 'Bỏ qua' : 'Đã ghi'}
                        </span>
                      )}
                    </div>

                    <h3 className="planned-meal-title">{meal.name}</h3>

                    <div className="planned-meal-bar">
                      <label className="gram-adjust compact" title="Khối lượng thực tế (g)">
                        <input
                          type="number"
                          min={10}
                          max={2000}
                          value={gramsValue}
                          aria-label={`Khối lượng thực tế ${meal.role} (g)`}
                          onChange={(e) =>
                            setCustomGramsByMeal({
                              ...customGramsByMeal,
                              [meal.mealKey]: Number(e.target.value),
                            })
                          }
                        />
                        <span>g</span>
                      </label>
                      <div className="planned-meal-actions">
                        <button
                          type="button"
                          disabled={locked}
                          className="btn-pill btn-forest btn-xs"
                          onClick={() => void handleLogPlannedMeal(meal, 'logged')}
                        >
                          <Check size={13} /> Đã ăn
                        </button>
                        <button
                          type="button"
                          disabled={locked}
                          className="btn-pill btn-outline btn-xs"
                          onClick={() => void handleLogPlannedMeal(meal, 'skipped')}
                        >
                          <SkipForward size={13} /> Bỏ qua
                        </button>
                      </div>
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

          <div className="vn-food-lookup">
            <div className="vn-food-search-wrap">
              <Search size={15} />
              <input
                type="search"
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
                placeholder="Tìm nhanh món Việt (vd: phở bò, cơm tấm, ức gà...)"
                aria-label="Tìm nhanh món ăn Việt Nam"
              />
            </div>

            {searchMatches.length > 0 && (
              <div className="vn-food-dropdown" role="listbox">
                {searchMatches.map((food) => {
                  const s = scaleVnFood(food, food.defaultGrams);
                  return (
                    <button
                      key={food.code}
                      type="button"
                      className="vn-food-option"
                      onClick={() => applyCatalogFood(food)}
                    >
                      <div>
                        <b>{food.name}</b>
                        <small>{food.unitHint}</small>
                      </div>
                      <span>
                        {s.kcal} kcal · {s.protein}g đạm
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="vn-food-chips">
              {quickFoods.map((food) => (
                <button
                  key={food.code}
                  type="button"
                  className={`vn-food-chip ${selectedCatalogFood?.code === food.code ? 'active' : ''}`}
                  onClick={() => applyCatalogFood(food)}
                >
                  {food.name}
                </button>
              ))}
            </div>
          </div>

          <form className="form-fields" onSubmit={(e) => void handleAddOffPlan(e)}>
            <label>
              Tên món ăn thực tế
              <input
                type="text"
                value={customName}
                onChange={(e) => {
                  setCustomName(e.target.value);
                  if (selectedCatalogFood && e.target.value !== selectedCatalogFood.name) {
                    setSelectedCatalogFood(null);
                  }
                }}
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
                  onChange={(e) => handleGramsChange(e.target.value)}
                />
              </label>
              <label>
                Năng lượng (kcal)
                <input
                  type="number"
                  min={0}
                  step="0.1"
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
            {selectedCatalogFood && (
              <small className="vn-food-note">
                Số liệu tham khảo từ danh mục món Việt (tự tính theo {customGrams} g). Chất xơ ước tính:{' '}
                <b>{scaleVnFood(selectedCatalogFood, Number(customGrams) || 0).fiber} g</b>.
              </small>
            )}

            <div className="panel-foot-actions">
              <button type="submit" disabled={locked} className="btn-pill btn-forest btn-sm">
                <Plus size={15} /> {busy ? 'Đang lưu...' : 'Thêm vào nhật ký'}
              </button>
              {formNotice && <span className="save-toast">{formNotice}</span>}
            </div>
          </form>
        </section>
      </div>

      <section className="panel-card log-history-card">
        <div className="panel-head" style={{ marginBottom: 10 }}>
          <div>
            <h2>Nhật ký ngày {date} ({logs.length})</h2>
            {stalePlanLogs.length > 0 && (
              <p className="muted-line">
                Có {stalePlanLogs.length} bữa được ghi từ thực đơn cũ trước khi bạn đổi sang thực đơn mới — dễ làm tổng kcal bị cộng trùng.
              </p>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {stalePlanLogs.length > 0 && (
              <button
                type="button"
                disabled={locked}
                className="btn-pill btn-forest-soft btn-sm"
                onClick={() => void handleCleanupStale()}
              >
                Dọn {stalePlanLogs.length} bữa thực đơn cũ
              </button>
            )}
            {logs.length > 0 && (
              <button
                type="button"
                disabled={locked}
                className="btn-pill btn-outline btn-sm"
                onClick={() => void handleClearDay()}
              >
                <Trash2 size={13} /> Xóa cả ngày
              </button>
            )}
          </div>
        </div>
        {loadingLogs ? (
          <p className="muted-line">Đang tải nhật ký ăn uống...</p>
        ) : sortedLogs.length === 0 ? (
          <p className="muted-line">Chưa có bản ghi ăn uống nào trong ngày này.</p>
        ) : (
          <div className="meal-log-list">
            {sortedLogs.map((log) => {
              const isOffPlan = !log.planned_meal_key;
              const isStalePlan =
                Boolean(log.planned_meal_key) &&
                currentPlanMealKeys.size > 0 &&
                !currentPlanMealKeys.has(log.planned_meal_key!);
              const label =
                log.note || (log.planned_meal_key ? 'Bữa theo kế hoạch' : 'Bữa ngoài kế hoạch');
              return (
                <div key={log.food_log_id} className="meal-log-row">
                  <div className="meal-log-info">
                    <b>
                      {label}
                      {isStalePlan && <span className="status-pill replaced">Thực đơn cũ</span>}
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
                    disabled={locked}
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
