import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { plannedItem, mealConflicts } from './mealLog';
import { MealReviewForm } from './MealReviewForm';
import { Link, useLocation, useOutletContext } from 'react-router';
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
  type RemoteFoodLogItem,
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
import { useDesktop } from '../useDesktop';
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

function summarizeAffectedFoodLogs(rows: RemoteFoodLog[]): {
  hasLogged: boolean;
  exactKcal: number | null;
  verifiedMinKcal: number;
  missingKcalData: boolean;
} {
  const loggedRows = rows.filter((r) => r.result === 'logged');
  if (loggedRows.length === 0) {
    return { hasLogged: false, exactKcal: 0, verifiedMinKcal: 0, missingKcalData: false };
  }
  let sum = 0;
  let missing = false;
  for (const row of loggedRows) {
    if (!row.items || row.items.length === 0) {
      missing = true;
      continue;
    }
    for (const item of row.items) {
      if (item.energy_kcal == null || !Number.isFinite(Number(item.energy_kcal))) {
        missing = true;
      } else {
        sum += Number(item.energy_kcal);
      }
    }
  }
  const rounded = round1(sum);
  return {
    hasLogged: true,
    exactKcal: missing ? null : rounded,
    verifiedMinKcal: rounded,
    missingKcalData: missing,
  };
}

function FoodLogContent() {
  const [date, setDate] = useState(today);
  const { current: remoteNutrition, error: nutritionError, loading: loadingPlan } = useNutrition(date);
  const [logs, setLogs] = useState<RemoteFoodLog[]>([]);
  const [summary, setSummary] = useState<RemoteFoodSummary>(EMPTY_SUMMARY);
  const [customGramsByMeal, setCustomGramsByMeal] = useState<Record<string, number>>({});
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [loadedDate, setLoadedDate] = useState('');
  const requestId = useRef(0);
  const currentDateRef = useRef(date);
  const dateEpochRef = useRef(0);
  const activeWritesRef = useRef(0);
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
  const location = useLocation();
  const desktop = useDesktop();
  const [undo, setUndo] = useState<{ id: number; name: string }>();
  const [recent, setRecent] = useState<RemoteFoodLogItem[]>([]);
  const [previous, setPrevious] = useState<RemoteFoodLogItem[]>([]);
  const [copied, setCopied] = useState<RemoteFoodLogItem>();
  const [showNutrition, setShowNutrition] = useState(false);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(undefined), 10000);
    return () => window.clearTimeout(timer);
  }, [undo]);
  useEffect(() => {
    let live = true;
    setUndo(undefined);
    setPrevious([]);
    setRecent([]);
    const items = (rows: RemoteFoodLog[]) => rows.filter((row) => row.result === 'logged')
      .flatMap((row) => row.items).filter((item) => Number(item.quantity_g) > 0);
    const last = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(last.getTime())) return;
    last.setUTCDate(last.getUTCDate() - 1);
    const dayBefore = last.toISOString().slice(0, 10);
    getFoodLogs(dayBefore).then(({ logs }) => {
      if (live) setPrevious(items(logs.filter((l) => l.eaten_date.slice(0, 10) === dayBefore)));
    }).catch(() => {});
    getFoodLogs().then(({ logs }) => {
      const foods = items(logs.filter((l) => !l.planned_meal_key && l.eaten_date.slice(0, 10) <= date));
      if (live) setRecent(foods.filter((f, i) => foods.findIndex((x) => x.food_name === f.food_name) === i).slice(0, 4));
    }).catch(() => {});
    return () => { live = false; };
  }, [date]);
  const [formNotice, setFormNotice] = useState('');
  const [pendingMealAction, setPendingMealAction] = useState<{
    targetDate: string;
    meal: PlannedMeal;
    result: 'logged' | 'skipped';
    existingLogs: RemoteFoodLog[];
    reason: 'same_meal' | 'stale_slot';
  } | null>(null);

  const changeDate = useCallback((nextDate: string) => {
    if (!nextDate || busy || nextDate === currentDateRef.current) return;
    currentDateRef.current = nextDate;
    dateEpochRef.current += 1;
    setCustomGramsByMeal({});
    setDate(nextDate);
  }, [busy]);

  const loadDayLogs = useCallback(async (targetDate: string, opts?: { preserveError?: boolean }) => {
    const id = ++requestId.current;
    const startEpoch = dateEpochRef.current;
    setLoadingLogs(true);
    setLoadedDate('');
    setLogs([]);
    setSummary(EMPTY_SUMMARY);
    if (!opts?.preserveError) setError('');
    try {
      const res = await getFoodLogs(targetDate);
      if (
        requestId.current !== id ||
        currentDateRef.current !== targetDate ||
        dateEpochRef.current !== startEpoch
      ) {
        return;
      }
      setLoadedDate(targetDate);
      setLogs(res.logs);
      setSummary(res.summary);
    } catch (err) {
      if (
        requestId.current === id &&
        currentDateRef.current === targetDate &&
        dateEpochRef.current === startEpoch
      ) {
        setError(err instanceof Error ? err.message : 'Không tải được nhật ký ăn uống.');
      }
    } finally {
      if (
        requestId.current === id &&
        currentDateRef.current === targetDate &&
        dateEpochRef.current === startEpoch
      ) {
        setLoadingLogs(false);
      }
    }
  }, []);

  useEffect(() => {
    currentDateRef.current = date;
    setFormNotice('');
    setPendingMealAction(null);
    if (date) void loadDayLogs(date);
    return () => { requestId.current += 1; };
  }, [date, loadDayLogs]);

  const dayReady = Boolean(date) && loadedDate === date && !loadingLogs && logs.every((log) => log.eaten_date.slice(0, 10) === date);
  const locked = busy || !dayReady;
  const jumped = useRef('');
  useEffect(() => {
    if (loadingPlan || !dayReady || location.hash !== '#mon-ngoai' || jumped.current === location.key) return;
    jumped.current = location.key;
    document.getElementById('mon-ngoai')?.scrollIntoView({ behavior: 'instant' });
  }, [location, dayReady, loadingPlan]);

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
    setCopied(undefined);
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

  const scaleCopy = (item: RemoteFoodLogItem, grams: number) => {
    const scale = (n: number | null) => n == null ? '' : String(round1(Number(n) * grams / item.quantity_g));
    setCustomKcal(scale(item.energy_kcal));
    setCustomProtein(scale(item.protein_g));
    setCustomCarbs(scale(item.carbohydrate_g));
    setCustomFat(scale(item.fat_g));
  };

  const usePreviousItem = (item: RemoteFoodLogItem) => {
    setSelectedCatalogFood(null);
    setCopied(item);
    setFoodQuery('');
    setCustomName(item.food_name);
    setCustomGrams(String(item.quantity_g));
    scaleCopy(item, item.quantity_g);
    setFormNotice('Đã điền lại món. Kiểm tra khẩu phần rồi chọn Thêm vào nhật ký.');
  };

  const handleGramsChange = (rawVal: string) => {
    if (copied && Number(rawVal) > 0) scaleCopy(copied, Number(rawVal));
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

  const appliedPlanDate = remoteNutrition?.date ? String(remoteNutrition.date).slice(0, 10) : '';
  const isPlanDay = Boolean(remoteNutrition && appliedPlanDate && date === appliedPlanDate);

  const currentPlanMealKeys = useMemo(
    () => new Set((isPlanDay ? remoteNutrition?.meals || [] : []).map((m) => m.mealKey.slice(0, 36))),
    [isPlanDay, remoteNutrition]
  );

  // Only detect stale/replaced plan logs when viewing the exact date of the applied plan.
  const stalePlanLogs = useMemo(
    () =>
      !isPlanDay || currentPlanMealKeys.size === 0
        ? []
        : logs.filter(
            (l) => Boolean(l.planned_meal_key) && !currentPlanMealKeys.has(l.planned_meal_key!)
          ),
    [isPlanDay, logs, currentPlanMealKeys]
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

  const runWithBusy = async (fn: () => Promise<void>) => {
    activeWritesRef.current += 1;
    setBusy(true);
    try {
      await fn();
    } finally {
      activeWritesRef.current = Math.max(0, activeWritesRef.current - 1);
      setBusy(activeWritesRef.current > 0);
    }
  };

  const submitPlannedMeal = async (
    meal: PlannedMeal,
    result: 'logged' | 'skipped',
    options: {
      targetDate?: string;
      replaceIds?: number[];
      replaceExistingPlanned?: boolean;
      modeLabel?: string;
    }
  ) => {
    const targetDate = options.targetDate || currentDateRef.current;
    const startEpoch = dateEpochRef.current;
    const replaceIds = options.replaceIds ?? [];
    const safeReplaceExisting = replaceIds.length > 0 ? false : Boolean(options.replaceExistingPlanned);

    const rawGrams = customGramsByMeal[meal.mealKey] ?? meal.totalGrams;
    const mealKey = meal.mealKey.slice(0, 36);

    await runWithBusy(async () => {
      if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
        setError('');
        setFormNotice('');
      }
      try {
        const res = await createFoodLog({
          planned_meal_key: mealKey,
          eaten_date: targetDate,
          result,
          note: `${meal.role}: ${meal.name}`,
          replace_food_log_ids: replaceIds,
          replace_existing_planned: safeReplaceExisting,
          items: result === 'skipped' ? [] : [plannedItem(meal, rawGrams)],
        });
        if (currentDateRef.current !== targetDate || dateEpochRef.current !== startEpoch) {
          return;
        }
        setLoadedDate(targetDate);
        setLogs(res.logs);
        setSummary(res.summary);
        setUndo(replaceIds.length || safeReplaceExisting ? undefined : { id: res.food_log_id, name: meal.name });
        setPendingMealAction(null);
        setFormNotice(
          result === 'skipped'
            ? `Đã ghi nhận bỏ qua "${meal.name}" ngày ${targetDate}.`
            : `${options.modeLabel || 'Đã lưu'} "${meal.name}" vào nhật ký ngày ${targetDate}.`
        );
      } catch (err) {
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          setPendingMealAction(null);
          setError(err instanceof Error ? err.message : 'Không lưu được nhật ký bữa ăn.');
          void loadDayLogs(targetDate, { preserveError: true });
        }
      }
    });
  };

  const handleLogPlannedMeal = async (meal: PlannedMeal, result: 'logged' | 'skipped') => {
    if (locked || !isPlanDay) return;
    const mealKey = meal.mealKey.slice(0, 36);
    const conflicts = mealConflicts(meal, logs, currentPlanMealKeys);
    if (conflicts.length > 0) {
      setError('');
      setFormNotice('');
      setPendingMealAction({
        targetDate: date,
        meal,
        result,
        existingLogs: conflicts,
        reason: conflicts.some((l) => l.planned_meal_key !== mealKey) ? 'stale_slot' : 'same_meal',
      });
      return;
    }

    await submitPlannedMeal(meal, result, {
      targetDate: date,
      replaceIds: [],
      replaceExistingPlanned: false,
    });
  };

  const handleAddOffPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    if (!customName.trim() || !customGrams || Number(customGrams) <= 0) {
      setFormNotice('Vui lòng nhập tên món và khối lượng lớn hơn 0 gram.');
      return;
    }

    const targetDate = date;
    const startEpoch = dateEpochRef.current;
    const grams = Number(customGrams);
    const toNullable = (val: string) => (val.trim() === '' ? null : Number(val));
    const copiedValue = (value?: number | null) => copied && value != null ? round1(Number(value) * grams / copied.quantity_g) : null;
    const catalogScaled = selectedCatalogFood ? scaleVnFood(selectedCatalogFood, grams) : null;

    await runWithBusy(async () => {
      setError('');
      setFormNotice('');
      try {
        const res = await createFoodLog({
          eaten_date: targetDate,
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
              sodium_mg: catalogScaled ? catalogScaled.sodiumMg : copiedValue(copied?.sodium_mg),
              fiber_total_g: catalogScaled ? catalogScaled.fiber : copiedValue(copied?.fiber_total_g),
              fiber_verified_min_g: catalogScaled ? catalogScaled.fiber : copiedValue(copied?.fiber_verified_min_g),
              nutrition_source: selectedCatalogFood ? 'catalog' : 'user_custom',
            },
          ],
        });
        if (currentDateRef.current !== targetDate || dateEpochRef.current !== startEpoch) {
          return;
        }
        setLoadedDate(targetDate);
        setLogs(res.logs);
        setSummary(res.summary);
        setSelectedCatalogFood(null);
        setUndo({ id: res.food_log_id, name: customName.trim() });
        setCopied(undefined);
        setCustomName('');
        setCustomKcal('');
        setCustomProtein('');
        setCustomCarbs('');
        setCustomFat('');
        setFormNotice(`Đã lưu món vào nhật ký ngày ${targetDate}.`);
      } catch (err) {
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          setError(err instanceof Error ? err.message : 'Không lưu được món ngoài kế hoạch.');
        }
      }
    });
  };

  const handleDelete = async (foodLogId: number) => {
    if (locked) return;
    const targetDate = date;
    const startEpoch = dateEpochRef.current;
    await runWithBusy(async () => {
      setError('');
      try {
        await deleteRemoteFoodLog(foodLogId, targetDate);
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          setUndo(undefined);
          setFormNotice('');
          await loadDayLogs(targetDate);
        }
      } catch (err) {
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          setError(err instanceof Error ? err.message : 'Không rút được bản ghi.');
        }
      }
    });
  };

  const handleCleanupStale = async () => {
    if (locked || !isPlanDay || stalePlanLogs.length === 0) return;
    const targetDate = date;
    const startEpoch = dateEpochRef.current;
    const idsToDelete = stalePlanLogs.map((row) => row.food_log_id);
    const names = stalePlanLogs
      .map((row) => `• ${row.note || 'Bữa theo thực đơn cũ'}`)
      .join('\n');
    if (
      !window.confirm(
        `Dọn ${idsToDelete.length} bữa thực đơn cũ trong ngày ${targetDate}?\n\n${names}`
      )
    ) {
      return;
    }
    await runWithBusy(async () => {
      setError('');
      setFormNotice('');
      try {
        for (const oldId of idsToDelete) {
          await deleteRemoteFoodLog(oldId, targetDate);
        }
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          await loadDayLogs(targetDate);
          setFormNotice(`Đã dọn ${idsToDelete.length} bữa từ thực đơn cũ.`);
        }
      } catch (err) {
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          setError(err instanceof Error ? err.message : 'Không dọn được các bữa thực đơn cũ.');
        }
      }
    });
  };

  const handleClearDay = async () => {
    if (locked || logs.length === 0) return;
    const targetDate = date;
    const startEpoch = dateEpochRef.current;
    const idsToDelete = logs.map((row) => row.food_log_id);
    if (!window.confirm(`Xóa toàn bộ ${idsToDelete.length} bản ghi ăn uống trong ngày ${targetDate}?`)) return;
    await runWithBusy(async () => {
      setError('');
      setFormNotice('');
      try {
        for (const id of idsToDelete) {
          await deleteRemoteFoodLog(id, targetDate);
        }
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          await loadDayLogs(targetDate);
          setFormNotice(`Đã xóa toàn bộ nhật ký ngày ${targetDate}.`);
        }
      } catch (err) {
        if (currentDateRef.current === targetDate && dateEpochRef.current === startEpoch) {
          setError(err instanceof Error ? err.message : 'Không xóa được nhật ký ngày.');
        }
      }
    });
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

  const budget = (
      <details className="day-budget">
        <summary>{desktop ? 'Chi tiết dinh dưỡng trong ngày' : <>Dinh dưỡng trong ngày · {formatTotal('energy_kcal', 'kcal')}</>}</summary>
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
            <b>{!dayReady ? '—' : `${summary.all_fiber_known ? '' : '≥ '}${summary.fiber_verified_min_g} g`}</b>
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



      {dayReady && remoteNutrition && isPlanDay && (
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

      </details>
  );

  return (
    <div className="container page-section daily-log food-diary">
      <section className="page-head-block">
        <div>
          <h1>Nhật ký ăn uống</h1>
          <Link className="day-extra" to="#mon-ngoai"><Plus size={16} /> Ghi món ăn ngoài</Link>
        </div>
        <div className="head-quick-links">
          <Link to="/ke-hoach?tab=grocery" className="btn-pill btn-outline btn-sm">
            Danh sách đi chợ
          </Link>
          <label className="date-picker-pill">
            <span>Ngày ghi nhận</span>
            <input
              type="date"
              disabled={busy}
              value={date}
              onChange={(e) => {
                if (e.target.value) changeDate(e.target.value);
              }}
            />
          </label>
        </div>
      </section>

      {error && !dayReady && !loadingLogs && (
        <button type="button" disabled={busy} className="btn-pill btn-outline btn-sm" onClick={() => void loadDayLogs(date)}>Tải lại nhật ký</button>
      )}
      {(error || nutritionError) && (
        <div className="null-inline-alert" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>{error || nutritionError}</span>
        </div>
      )}

      {undo && <div className="day-undo log-undo" role="status">
        Đã ghi {undo.name}
        <button type="button" disabled={locked} onClick={() => void handleDelete(undo.id)}>Hoàn tác</button>
      </div>}
      {!desktop && budget}
      {dayReady && remoteNutrition && !isPlanDay && (
        <div className="plan-day-banner" role="status">
          <span>
            Ngày <b>{date}</b> không có thực đơn áp dụng riêng (thực đơn hiện hành áp dụng cho ngày{' '}
            <b>{appliedPlanDate}</b>). Bạn vẫn có thể xem lịch sử đã lưu và tự khai món ngoài kế hoạch bình thường.
          </span>
          <button
            type="button"
            disabled={busy}
            className="btn-pill btn-outline btn-xs"
            onClick={() => changeDate(appliedPlanDate)}
          >
            Xem ngày {appliedPlanDate}
          </button>
        </div>
      )}
      <div className="two-col-grid">
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>Bữa theo thực đơn</h2>
            </div>
            {remoteNutrition && isPlanDay ? (
              <span className="planned-progress-pill">
                {loggedPlannedCount}/{remoteNutrition.meals.length} bữa
              </span>
            ) : (
              <span className="panel-icon">
                <Utensils size={18} />
              </span>
            )}
          </div>

          {loadingPlan ? (
            <p role="status">Đang tải thực đơn…</p>
          ) : nutritionError ? (
            <p>Chưa tải được thực đơn cho ngày này.</p>
          ) : !remoteNutrition ? (
            <div className="meal-log-empty">
              <p>
                Bạn chưa áp dụng thực đơn nào. Vẫn có thể ghi món ngoài kế hoạch hoặc{' '}
                <Link to="/de-xuat/dinh-duong">đề xuất thực đơn</Link>.
              </p>
            </div>
          ) : !isPlanDay ? (
            <div className="meal-log-empty">
              <p>
                Thực đơn hiện hành áp dụng cho ngày <b>{appliedPlanDate}</b>, không phải ngày{' '}
                <b>{date}</b>. Để tránh ghi đè hoặc dọn nhầm lịch sử ngày cũ, hãy ghi món tự do hoặc chuyển về ngày thực đơn.
              </p>
              <button
                type="button"
                disabled={busy}
                className="btn-pill btn-outline btn-sm"
                style={{ marginTop: 10 }}
                onClick={() => changeDate(appliedPlanDate)}
              >
                Mở ngày {appliedPlanDate}
              </button>
            </div>
          ) : (
            <>
              {pendingMealAction && pendingMealAction.targetDate === date && (() => {
                const affected = summarizeAffectedFoodLogs(pendingMealAction.existingLogs);
                const isSkip = pendingMealAction.result === 'skipped';
                const confirmedIds = pendingMealAction.existingLogs.map((l) => l.food_log_id);
                return (
                  <div
                    className={`inline-confirm-card ${isSkip ? '' : 'info'}`}
                    role="alertdialog"
                    aria-label={
                      isSkip
                        ? 'Xác nhận bỏ qua và loại bữa khỏi tổng dinh dưỡng'
                        : 'Chọn thay bữa hay ghi ăn thêm'
                    }
                  >
                    <b>
                      <AlertTriangle size={15} />{' '}
                      {isSkip
                        ? `Xác nhận bỏ qua "${pendingMealAction.meal.name}" ngày ${pendingMealAction.targetDate}`
                        : pendingMealAction.reason === 'stale_slot'
                        ? `Khung "${pendingMealAction.meal.role}" ngày ${pendingMealAction.targetDate} đã có bữa từ thực đơn cũ`
                        : `Bạn đã ghi "${pendingMealAction.meal.name}" ngày ${pendingMealAction.targetDate}`}
                    </b>
                    <p>
                      {isSkip ? (
                        affected.hasLogged ? (
                          affected.missingKcalData ? (
                            <>
                              Các bản ghi dưới đây sẽ bị loại khỏi tổng dinh dưỡng ngày{' '}
                              <b>{pendingMealAction.targetDate}</b>. Một số món thiếu số liệu calo nên không thể hiển thị mức trừ chính xác
                              {affected.verifiedMinKcal > 0
                                ? ` (phần đã xác minh sẽ trừ ít nhất ${affected.verifiedMinKcal} kcal).`
                                : '.'}
                            </>
                          ) : (
                            <>
                              Các bản ghi dưới đây sẽ bị loại khỏi tổng dinh dưỡng ngày{' '}
                              <b>{pendingMealAction.targetDate}</b> và trừ{' '}
                              <b>{affected.exactKcal} kcal</b> khỏi tổng ngày.
                            </>
                          )
                        ) : (
                          <>Các bản ghi dưới đây sẽ được thay bằng trạng thái bỏ qua.</>
                        )
                      ) : (
                        <>Bản ghi hiện có sẽ bị ảnh hưởng nếu chọn thay bữa:</>
                      )}
                    </p>
                    <ul>
                      {pendingMealAction.existingLogs.map((row) => {
                        const rowInfo = summarizeAffectedFoodLogs([row]);
                        return (
                          <li key={row.food_log_id}>
                            {row.note || 'Bữa theo kế hoạch'}
                            {row.result === 'skipped'
                              ? ' (Đã bỏ qua)'
                              : rowInfo.exactKcal != null
                              ? ` (${rowInfo.exactKcal} kcal)`
                              : ' (thiếu số liệu calo)'}
                          </li>
                        );
                      })}
                    </ul>
                    <div className="inline-confirm-actions">
                      {isSkip ? (
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-pill btn-forest btn-xs"
                          onClick={() =>
                            void submitPlannedMeal(pendingMealAction.meal, 'skipped', {
                              targetDate: pendingMealAction.targetDate,
                              replaceIds: confirmedIds,
                              replaceExistingPlanned: false,
                            })
                          }
                        >
                          Xác nhận bỏ qua và loại bữa khỏi tổng dinh dưỡng
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            className="btn-pill btn-forest btn-xs"
                            onClick={() =>
                              void submitPlannedMeal(pendingMealAction.meal, 'logged', {
                                targetDate: pendingMealAction.targetDate,
                                replaceIds: confirmedIds,
                                replaceExistingPlanned: false,
                                modeLabel: 'Đã thay bữa cũ bằng',
                              })
                            }
                          >
                            Thay bữa cũ
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            className="btn-pill btn-forest-soft btn-xs"
                            onClick={() =>
                              void submitPlannedMeal(pendingMealAction.meal, 'logged', {
                                targetDate: pendingMealAction.targetDate,
                                replaceIds: [],
                                replaceExistingPlanned: false,
                                modeLabel: 'Đã ghi ăn thêm',
                              })
                            }
                          >
                            Ghi ăn thêm (giữ bữa cũ)
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-pill btn-outline btn-xs"
                        onClick={() => setPendingMealAction(null)}
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                );
              })()}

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
            </>
          )}
        </section>

        <div className="food-side">
          {desktop && <>
            <div className="food-overview" aria-label="Dinh dưỡng đã ghi">
              <div><span>Năng lượng</span><b>{formatTotal('energy_kcal', 'kcal')}</b></div>
              <div><span>Đạm</span><b>{formatTotal('protein_g', 'g')}</b></div>
              <div><span>Tinh bột</span><b>{formatTotal('carbohydrate_g', 'g')}</b></div>
              <div><span>Chất béo</span><b>{formatTotal('fat_g', 'g')}</b></div>
            </div>
            {budget}
          </>}
        <section className="panel-card" id="mon-ngoai">
          <div className="panel-head">
            <div>
              <h2>Món ăn ngoài kế hoạch</h2>
            </div>
            <span className="panel-icon">
              <Plus size={18} />
            </span>
          </div>

          {(previous.length > 0 || recent.length > 0) && (
            <details className="reuse-dishes">
              <summary>Món gần đây và ngày hôm trước</summary>
              <p>Chọn một món để điền lại. Món chỉ được thêm khi bạn lưu.</p>
              {[previous, recent].map((items, group) => items.length ? (
                <div key={group}>
                  <strong>{group ? 'Món ngoài gần đây' : date === today() ? 'Hôm qua' : 'Ngày hôm trước'}</strong>
                  {items.map((item, i) => <button type="button" key={i} disabled={locked}
                    onClick={() => usePreviousItem(item)}>{item.food_name} · {item.quantity_g} g</button>)}
                </div>
              ) : null)}
            </details>
          )}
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
                  setCopied(undefined);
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
            <details className="more-macros" open={showNutrition}
              onToggle={(e) => setShowNutrition(e.currentTarget.open)}>
              <summary>Đạm, tinh bột và chất béo (tùy chọn)</summary>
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
            </details>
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
                    {log.result === 'logged' && log.review_meal_id && (
                      <MealReviewForm key={log.review_meal_id} mealId={log.review_meal_id} locked={locked}
                        initial={{
                          rating: log.review_rating ?? null,
                          portion_rating: log.review_portion ?? null,
                          reject_reason: log.review_reason ?? null,
                          comment: log.review_comment ?? null,
                        }}
                      />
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
