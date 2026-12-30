import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Dumbbell,
  Plus,
  SlidersHorizontal,
  Target,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  api,
  createRemoteGoal,
  createRemoteMeasurement,
  deleteRemoteMeasurement,
  getFoodLogs,
  getWorkoutLogs,
  session,
  type Bundle,
  type RemoteFoodLog,
  type RemoteWorkoutLog,
} from '../../api/health';
import { ageAt, dailyWeights, latest, measurementDay, today as todayStr } from '../../api/profile';
import { useNutrition } from '../useNutrition';
import { useDesktop } from '../useDesktop';
import { useWorkout } from '../useWorkout';
import {
  fetchSmartInsights,
  normalizeNutritionGoalType,
  runWhatIfSimulation,
  WHAT_IF_MAX_KG,
  WHAT_IF_MIN_KG,
  type SmartInsightsResponse,
} from '../../data/intelligenceApi';
import { computeWeeklyReadiness } from '../../data/weeklyReadiness';
import { WeeklyScoreCard } from '../components/WeeklyScoreCard';
import type { WhatIfResult } from '../../types';

function ProgressContent() {
  const { current: remoteNutrition } = useNutrition();
  const { current: remoteWorkout } = useWorkout();

  const [bundle, setBundle] = useState<Bundle | null>(null);
  const location = useLocation();
  const desktop = useDesktop();
  const [forecastOpen, setForecastOpen] = useState(false);
  useEffect(() => {
    if (location.hash !== '#can-nang') return;
    const form = document.getElementById('can-nang');
    form?.querySelector('input')?.focus({ preventScroll: true });
    form?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [location.key, location.hash]);
  const [foodLogs, setFoodLogs] = useState<RemoteFoodLog[]>([]);
  const [workoutLogs, setWorkoutLogs] = useState<RemoteWorkoutLog[]>([]);
  const [loadError, setLoadError] = useState('');

  const [newWeight, setNewWeight] = useState('');
  const [newHeight, setNewHeight] = useState('');
  const [savingMeasurement, setSavingMeasurement] = useState(false);
  const [notice, setNotice] = useState('');

  // Tier 2 Insights & What-If DSS Simulator state
  const [insights, setInsights] = useState<SmartInsightsResponse | null>(null);
  const [calorieDelta, setCalorieDelta] = useState(0);
  const [workoutsPerWeek, setWorkoutsPerWeek] = useState(3);
  const [horizonWeeks, setHorizonWeeks] = useState(8);
  const [simResult, setSimResult] = useState<WhatIfResult | null>(null);

  // Target weight state (synced to active nutrition goal)
  const [targetWeightInput, setTargetWeightInput] = useState('');
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetFeedback, setTargetFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    let live = true;
    setLoadError('');
    Promise.all([
      api<Bundle>('/profile'),
      getFoodLogs(),
      getWorkoutLogs(),
    ])
      .then(([profileBundle, foodRes, workRes]) => {
        if (!live) return;
        setBundle(profileBundle);
        setFoodLogs(foodRes.logs);
        setWorkoutLogs(workRes);
      })
      .catch((err) => {
        if (live) setLoadError(err instanceof Error ? err.message : 'Không tải được dữ liệu tiến độ.');
      });
    return () => {
      live = false;
    };
  }, []);

  const measurements = bundle?.measurements || [];
  const goals = bundle?.goals || [];

  const today = todayStr();
  const weightEntries = useMemo(() => dailyWeights(measurements, today).slice(-7), [measurements, today]);

  const activeNutriGoal = goals.find((g) => g.domain === 'nutrition' && g.status === 'active');
  const goalType = normalizeNutritionGoalType(activeNutriGoal?.goal_type);
  const targetWeight =
    activeNutriGoal?.target_weight_kg != null ? Number(activeNutriGoal.target_weight_kg) : null;

  useEffect(() => {
    setTargetWeightInput(
      activeNutriGoal?.target_weight_kg != null
        ? String(Number(activeNutriGoal.target_weight_kg))
        : ''
    );
  }, [activeNutriGoal?.goal_id, activeNutriGoal?.target_weight_kg]);

  const latestMeas = bundle ? latest(bundle) : { height: 0, weight: 0, confirmed: false };
  const latestWeight =
    weightEntries.at(-1)?.weightKg ?? (latestMeas.weight ? Number(latestMeas.weight) : undefined);
  const currentHeight = latestMeas.height ? Number(latestMeas.height) : 165;
  const currentAge = bundle?.profile?.date_of_birth
    ? ageAt(bundle.profile.date_of_birth, todayStr())
    : 26;
  const currentSex = (bundle?.profile?.sex_for_equation === 'male' ? 'male' : 'female') as
    | 'female'
    | 'male';
  const currentActivity = (
    ['inactive', 'low_active', 'active', 'very_active'].includes(
      bundle?.profile?.activity_level || ''
    )
      ? bundle!.profile!.activity_level
      : 'low_active'
  ) as 'inactive' | 'low_active' | 'active' | 'very_active';

  const deltaWeight =
    weightEntries.length > 1
      ? +(weightEntries.at(-1)!.weightKg - weightEntries.at(-2)!.weightKg).toFixed(1)
      : 0;

  const readiness = useMemo(
    () =>
      bundle
        ? computeWeeklyReadiness({
            foodLogs,
            workoutLogs,
            measurements: bundle.measurements,
            nutritionPlan: remoteNutrition,
            workoutTargetPerWeek: remoteWorkout?.daysPerWeek || 3,
            goalType,
            weightKg: latestWeight ?? null,
            todayStr: today,
          })
        : null,
    [today, bundle, foodLogs, workoutLogs, remoteNutrition, remoteWorkout?.daysPerWeek, goalType, latestWeight]
  );

  useEffect(() => {
    if (!bundle) return;
    let active = true;
    fetchSmartInsights(goalType, {
      age: currentAge,
      sexForEquation: currentSex,
      heightCm: currentHeight,
      weightKg: latestWeight ?? 60,
      activityLevel: currentActivity,
      targetProteinMin: remoteNutrition?.targets.proteinMin ?? null,
      sodiumMaxMg: remoteNutrition?.targets.sodiumMaxMg ?? 2000,
      measurements: measurements as unknown as Record<string, unknown>[],
      foodLogs: foodLogs as unknown as Record<string, unknown>[],
      workoutLogs: workoutLogs as unknown as Record<string, unknown>[],
    }).then((res) => {
      if (active) setInsights(res);
    });
    return () => {
      active = false;
    };
  }, [
    bundle,
    today,
    goalType,
    currentAge,
    currentSex,
    currentHeight,
    latestWeight,
    currentActivity,
    remoteNutrition?.targets.proteinMin,
    remoteNutrition?.targets.sodiumMaxMg,
    measurements.length,
    foodLogs.length,
    workoutLogs.length,
  ]);

  const whatIfOutOfRangeReason = useMemo(() => {
    if (latestWeight !== undefined && (latestWeight < WHAT_IF_MIN_KG || latestWeight > WHAT_IF_MAX_KG)) {
      return `Cân nặng hiện tại (${latestWeight} kg) nằm ngoài phạm vi mô phỏng ${WHAT_IF_MIN_KG}–${WHAT_IF_MAX_KG} kg. Hệ thống giữ nguyên số đo thật và không ép số về biên.`;
    }
    if (targetWeight !== null && (targetWeight < WHAT_IF_MIN_KG || targetWeight > WHAT_IF_MAX_KG)) {
      return `Cân nặng đích (${targetWeight} kg) nằm ngoài phạm vi mô phỏng ${WHAT_IF_MIN_KG}–${WHAT_IF_MAX_KG} kg. Hệ thống giữ nguyên mốc bạn đã lưu và chưa thể vẽ đường mô phỏng.`;
    }
    return '';
  }, [latestWeight, targetWeight]);

  useEffect(() => {
    if (!bundle || latestWeight === undefined || whatIfOutOfRangeReason) {
      setSimResult(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      runWhatIfSimulation({
        currentWeightKg: latestWeight,
        goalType,
        targetWeightKg: targetWeight,
        calorieDeltaKcal: calorieDelta,
        workoutsPerWeek,
        horizonWeeks,
        measurements: measurements as unknown as Record<string, unknown>[],
      }).then((res) => {
        if (active) setSimResult(res);
      });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    bundle,
    latestWeight,
    whatIfOutOfRangeReason,
    goalType,
    targetWeight,
    calorieDelta,
    workoutsPerWeek,
    horizonWeeks,
    measurements.length,
  ]);

  const chartCoords = useMemo(() => {
    if (weightEntries.length < 2) return [];
    const min = Math.min(...weightEntries.map((x) => x.weightKg)) - 1;
    const max = Math.max(...weightEntries.map((x) => x.weightKg)) + 1;
    return weightEntries.map((item, i) => ({
      id: item.id,
      weightKg: item.weightKg,
      x: 42 + i * (516 / Math.max(1, weightEntries.length - 1)),
      y: 196 - ((item.weightKg - min) / Math.max(1, max - min)) * 138,
    }));
  }, [weightEntries]);

  const points = chartCoords.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPoints =
    chartCoords.length > 1
      ? `${chartCoords[0].x},208 ${points} ${chartCoords.at(-1)!.x},208`
      : '';

  const simChart = useMemo(() => {
    if (!simResult || simResult.points.length < 2) return null;
    const allVals = simResult.points.flatMap((p) => [p.baselineWeightKg, p.projectedWeightKg]);
    const min = Math.min(...allVals) - 0.8;
    const max = Math.max(...allVals) + 0.8;
    const span = Math.max(1.2, max - min);
    const coords = simResult.points.map((pt, i) => {
      const x = 44 + i * (512 / Math.max(1, simResult.points.length - 1));
      const yBase = 192 - ((pt.baselineWeightKg - min) / span) * 142;
      const yProj = 192 - ((pt.projectedWeightKg - min) / span) * 142;
      return { ...pt, x, yBase, yProj };
    });
    return {
      min: min.toFixed(1),
      max: max.toFixed(1),
      mid: ((min + max) / 2).toFixed(1),
      baseLine: coords.map((c) => `${c.x},${c.yBase}`).join(' '),
      projLine: coords.map((c) => `${c.x},${c.yProj}`).join(' '),
      coords,
    };
  }, [simResult]);

  const handleAddMeasurement = async (e: FormEvent) => {
    e.preventDefault();
    if (savingMeasurement) return;
    const w = newWeight.trim() ? Number(newWeight) : null;
    const h = newHeight.trim() ? Number(newHeight) : null;
    if (w === null && h === null) {
      setNotice('Vui lòng nhập ít nhất cân nặng hoặc chiều cao.');
      return;
    }
    setSavingMeasurement(true);
    setNotice('');
    try {
      const res = await createRemoteMeasurement({
        weight_kg: w,
        height_cm: h,
        measured_at: new Date().toISOString(),
        measurements_confirmed: null,
      });
      setBundle((old) => (old ? { ...old, measurements: res.measurements } : old));
      setNewWeight('');
      setNewHeight('');
      setNotice('Đã lưu bản ghi số đo mới vào tài khoản.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Không lưu được bản đo mới.');
    } finally {
      setSavingMeasurement(false);
    }
  };

  const handleDeleteMeasurement = async (measurementId: number) => {
    if (savingMeasurement) return;
    setSavingMeasurement(true);
    setNotice('');
    try {
      await deleteRemoteMeasurement(measurementId);
      setBundle((old) =>
        old
          ? {
              ...old,
              measurements: old.measurements.filter((m) => m.measurement_id !== measurementId),
            }
          : old
      );
      setNotice('Đã xóa bản đo.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Không xóa được bản đo.');
    } finally {
      setSavingMeasurement(false);
    }
  };

  const handleSaveTargetWeight = async (e: FormEvent) => {
    e.preventDefault();
    if (savingTarget) return;
    setTargetFeedback(null);
    const raw = targetWeightInput.trim().replace(',', '.');
    const tw = raw ? Number(raw) : null;
    if (tw !== null && (Number.isNaN(tw) || tw < 25 || tw > 300)) {
      setTargetFeedback({
        kind: 'error',
        text: 'Cân nặng đích phải từ 25 đến 300 kg (nhập tổng số cân muốn đạt, ví dụ 65 kg).',
      });
      return;
    }
    const goalTypeToSave =
      activeNutriGoal?.goal_type ||
      (tw !== null && latestWeight !== undefined && tw < latestWeight
        ? 'lose_weight'
        : tw !== null && latestWeight !== undefined && tw > latestWeight
        ? 'gain_muscle'
        : 'maintain');
    const startingWeight =
      latestWeight !== undefined && latestWeight >= 25 && latestWeight <= 300
        ? latestWeight
        : null;

    setSavingTarget(true);
    try {
      await createRemoteGoal({
        domain: 'nutrition',
        goal_type: goalTypeToSave,
        starting_weight_kg: startingWeight,
        target_weight_kg: tw,
      });
      const refreshed = await api<Bundle>('/profile');
      setBundle(refreshed);
      setTargetFeedback({
        kind: 'ok',
        text:
          tw !== null ? `Đã lưu cân nặng đích ${tw} kg.` : 'Đã xóa mốc cân nặng đích.',
      });
    } catch (err) {
      setTargetFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không lưu được cân nặng đích.',
      });
    } finally {
      setSavingTarget(false);
    }
  };

  const todayMealsLogged = foodLogs.filter(
    (l) => l.eaten_date.slice(0, 10) === today && l.result === 'logged' &&
      remoteNutrition?.meals.some((meal) => meal.mealKey.slice(0, 36) === l.planned_meal_key)
  ).length;
  const todayMealsSkipped = foodLogs.filter(
    (l) => String(l.eaten_date).slice(0, 10) === today && l.result === 'skipped'
  ).length;
  const completedKeys = new Set(workoutLogs
    .filter((log) => remoteWorkout && log.result === 'completed' &&
      log.workout_date >= remoteWorkout.periodStart && log.workout_date <= remoteWorkout.periodEnd &&
      log.workout_date <= today)
    .map((log) => log.planned_session_key));
  const completedWorkouts = remoteWorkout?.sessions.filter((s) => completedKeys.has(s.sessionKey.slice(0, 36))).length ?? 0;
  const plannedSessionsCount = remoteWorkout?.sessions.length || 0;

  const prediction = (
      <section id="du-doan" className="panel-card whatif-card" hidden={desktop && !forecastOpen}>
        <div className="panel-head">
          <div>
            <h2>Dự đoán tiến độ cân nặng</h2>
            <p className="muted-line">
              Thử thay đổi lượng năng lượng mỗi ngày và số buổi tập để xem đường cân nặng dự kiến thay đổi thế nào.
            </p>
          </div>
          <span className="panel-icon">
            <SlidersHorizontal size={18} />
          </span>
        </div>

        <div className="whatif-layout">
          <div className="whatif-controls">
            <div className="whatif-slider-group">
              <div className="slider-label-row">
                <span>Điều chỉnh năng lượng mỗi ngày</span>
                <b>
                  {calorieDelta > 0 ? `+${calorieDelta}` : calorieDelta} kcal
                </b>
              </div>
              <input
                type="range"
                min={-400}
                max={400}
                step={50}
                value={calorieDelta}
                onChange={(e) => setCalorieDelta(Number(e.target.value))}
                aria-label="Điều chỉnh năng lượng mỗi ngày"
              />
              <div className="slider-scale">
                <span>Giảm 400</span>
                <span>Giữ nguyên</span>
                <span>Tăng 400</span>
              </div>
            </div>

            <div className="whatif-slider-group">
              <div className="slider-label-row">
                <span>Số buổi tập mỗi tuần</span>
                <b>{workoutsPerWeek} buổi/tuần</b>
              </div>
              <input
                type="range"
                min={2}
                max={5}
                step={1}
                value={workoutsPerWeek}
                onChange={(e) => setWorkoutsPerWeek(Number(e.target.value))}
                aria-label="Số buổi tập mỗi tuần"
              />
              <div className="slider-scale">
                <span>2 buổi</span>
                <span>3 buổi</span>
                <span>4 buổi</span>
                <span>5 buổi</span>
              </div>
            </div>

            <div className="whatif-horizon-row">
              <span>Thời gian dự đoán</span>
              <div className="horizon-chips">
                {[4, 8, 12].map((w) => (
                  <button
                    type="button"
                    key={w}
                    className={`pill-filter ${horizonWeeks === w ? 'active' : ''}`}
                    onClick={() => setHorizonWeeks(w)}
                  >
                    {w} tuần
                  </button>
                ))}
              </div>
            </div>

            <form
              className="whatif-target-box"
              noValidate
              onSubmit={(e) => void handleSaveTargetWeight(e)}
            >
              <div className="slider-label-row">
                <span className="whatif-target-label">
                  <Target size={15} /> Cân nặng đích
                </span>
                <b>{targetWeight != null ? `${targetWeight} kg` : 'Chưa đặt'}</b>
              </div>
              <div className="whatif-target-row">
                <input
                  type="number"
                  min={25}
                  max={300}
                  step="0.01"
                  placeholder="Ví dụ: 65"
                  value={targetWeightInput}
                  onChange={(e) => {
                    setTargetWeightInput(e.target.value);
                    setTargetFeedback(null);
                  }}
                  aria-label="Cân nặng đích (kg)"
                />
                <button
                  type="submit"
                  disabled={savingTarget}
                  className="btn-pill btn-forest btn-sm"
                >
                  {savingTarget ? 'Đang lưu...' : 'Lưu mốc'}
                </button>
              </div>
              <p className="goal-hint">
                Để trống rồi bấm Lưu mốc để xóa; dùng để ước tính số tuần chạm mục tiêu.
              </p>
              {targetWeight != null &&
                latestWeight !== undefined &&
                ((goalType === 'lose' && targetWeight >= latestWeight) ||
                  (goalType === 'gain' && targetWeight < latestWeight) ||
                  (goalType === 'maintain' && targetWeight !== latestWeight)) && (
                  <p className="goal-feedback error" role="status">
                    Mốc {targetWeight} kg đang lệch chiều so với mục tiêu hiện tại (cân hiện tại{' '}
                    {latestWeight} kg). Bạn có thể điều chỉnh lại mốc đích hoặc đổi mục tiêu ở trang Đề xuất thực đơn.
                  </p>
                )}
              {targetFeedback && (
                <p
                  className={`goal-feedback ${targetFeedback.kind}`}
                  role={targetFeedback.kind === 'error' ? 'alert' : 'status'}
                >
                  {targetFeedback.text}
                </p>
              )}
            </form>

            {simResult && (
              <div className={`whatif-verdict tone-${simResult.safetyLevel}`}>
                <b>{simResult.summary}</b>
                <p>{simResult.safetyNote}</p>
                {targetWeight != null &&
                  (simResult.weeksToTarget ? (
                    <small>
                      Ước tính chạm mốc mục tiêu <b>{targetWeight} kg</b> trong khoảng{' '}
                      <b>{simResult.weeksToTarget} tuần</b>.
                    </small>
                  ) : (
                    <small>
                      Mốc mục tiêu đã lưu: <b>{targetWeight} kg</b> (hãy điều chỉnh thanh năng
                      lượng hoặc số buổi tập để xem số tuần chạm mốc).
                    </small>
                  ))}
              </div>
            )}
          </div>

          <div className="whatif-chart-wrap">
            {latestWeight === undefined ? (
              <div className="chart-empty">
                <b>Cần cập nhật cân nặng để tính dự đoán</b>
                <small>Hãy thêm số đo cân nặng ở biểu mẫu bên dưới.</small>
              </div>
            ) : whatIfOutOfRangeReason ? (
              <div className="chart-empty">
                <b>Số liệu ngoài phạm vi mô phỏng ({WHAT_IF_MIN_KG}–{WHAT_IF_MAX_KG} kg)</b>
                <small>{whatIfOutOfRangeReason}</small>
              </div>
            ) : simChart ? (
              <>
                <div className="chart-legend-row">
                  <span>
                    <i className="legend-dot base" /> Theo lộ trình hiện tại
                  </span>
                  <span>
                    <i className="legend-dot proj" /> Kịch bản điều chỉnh
                  </span>
                </div>
                <svg
                  viewBox="0 0 580 226"
                  role="img"
                  aria-label="Biểu đồ dự đoán tiến độ cân nặng"
                  className="whatif-svg"
                >
                  <line x1="40" y1="50" x2="558" y2="50" className="grid-line" />
                  <line x1="40" y1="121" x2="558" y2="121" className="grid-line" />
                  <line x1="40" y1="192" x2="558" y2="192" className="grid-line" />
                  <text x="6" y="54" className="axis-tick">{simChart.max}</text>
                  <text x="6" y="125" className="axis-tick">{simChart.mid}</text>
                  <text x="6" y="196" className="axis-tick">{simChart.min}</text>

                  <polyline points={simChart.baseLine} className="sim-line-base" />
                  <polyline points={simChart.projLine} className="sim-line-proj" />

                  {simChart.coords.map((c, idx) =>
                    idx === 0 || idx === simChart.coords.length - 1 || idx === Math.floor(simChart.coords.length / 2) ? (
                      <g key={c.week}>
                        <circle cx={c.x} cy={c.yProj} r={idx === simChart.coords.length - 1 ? 6 : 4} className="sim-dot-proj" />
                        <text x={c.x} y={c.yProj - 11} textAnchor="middle" className="sim-val-label">
                          {c.projectedWeightKg}
                        </text>
                        <text x={c.x} y={214} textAnchor="middle" className="axis-tick">
                          {c.label}
                        </text>
                      </g>
                    ) : null
                  )}
                </svg>
                <div className="whatif-metric-strip">
                  <div>
                    <span>Hiện tại</span>
                    <b>{simResult?.currentWeightKg} kg</b>
                  </div>
                  <div>
                    <span>Dự kiến sau {horizonWeeks} tuần</span>
                    <b>{simResult?.finalProjectedWeightKg} kg</b>
                  </div>
                  <div>
                    <span>Tốc độ trung bình</span>
                    <b>
                      {simResult && simResult.weeklyRateKg > 0 ? '+' : ''}
                      {simResult?.weeklyRateKg} kg/tuần
                    </b>
                  </div>
                </div>
              </>
            ) : (
              <div className="chart-empty">
                <b>Đang tính toán đường dự đoán...</b>
              </div>
            )}
          </div>
        </div>
      </section>
  );
  const measurementForm = (
          <form id="can-nang" className="weight-form" onSubmit={(e) => void handleAddMeasurement(e)}>
            <label>Thêm bản đo mới (nhập cân nặng hoặc chiều cao)</label>
            <div className="measurement-inputs">
              <input
                type="number"
                min={25}
                max={300}
                step="0.01"
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
                placeholder="Cân nặng (kg)"
              />
              <input
                type="number"
                min={100}
                max={230}
                step="0.1"
                value={newHeight}
                onChange={(e) => setNewHeight(e.target.value)}
                placeholder="Chiều cao (cm)"
              />
              <button type="submit" disabled={savingMeasurement}>
                <Plus size={16} /> {savingMeasurement ? 'Đang lưu...' : 'Lưu số đo'}
              </button>
            </div>
            {notice && <small role="status" className="save-toast">{notice}</small>}
          </form>
  );

  const tracking = (
      <div className="progress-grid">
        <section className="tracking-card weight-card">
          <div className="tracking-head">
            <div>
              <h2>Xu hướng cân nặng thực tế</h2>
            </div>
            <span className="tracking-icon">
              <Activity size={19} />
            </span>
          </div>

          <div className="weight-stats">
            <div>
              <span>Lần đo gần nhất</span>
              <b>{latestWeight !== undefined ? `${latestWeight} kg` : '—'}</b>
            </div>
            <div>
              <span>Chênh lệch giữa hai ngày đo gần nhất</span>
              <b className={deltaWeight > 0 ? 'weight-up' : deltaWeight < 0 ? 'weight-down' : ''}>
                {weightEntries.length > 1 ? (
                  <>
                    {deltaWeight > 0 ? (
                      <ArrowUpRight size={17} />
                    ) : deltaWeight < 0 ? (
                      <ArrowDownRight size={17} />
                    ) : null}
                    {Math.abs(deltaWeight)} kg
                  </>
                ) : (
                  '—'
                )}
              </b>
            </div>
          </div>

          <div className="weight-chart">
            {chartCoords.length > 1 ? (
              <>
                <svg viewBox={desktop ? "0 25 600 217" : "0 0 600 226"} role="img" aria-label="Biểu đồ cân nặng theo thời gian">
                  <line x1="30" y1="58" x2="570" y2="58" />
                  <line x1="30" y1="126" x2="570" y2="126" />
                  <line x1="30" y1="196" x2="570" y2="196" />
                  <polygon className="chart-area" points={areaPoints} />
                  <polyline points={points} />
                  {chartCoords.map((p, idx) => {
                    const isLast = idx === chartCoords.length - 1;
                    return (
                      <g key={p.id}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={isLast ? 6 : 4}
                          className={isLast ? 'latest' : ''}
                        />
                        <text x={p.x} y={p.y - 12} textAnchor="middle" className="chart-value">
                          {p.weightKg}
                        </text>
                        {desktop && <text x={p.x} y={231} textAnchor="middle" className="weight-day">
                          {weightEntries[idx].measuredAt.slice(5).split('-').reverse().join('/')}
                        </text>}
                      </g>
                    );
                  })}
                </svg>
                {!desktop && <div className="chart-date-labels">
                  {weightEntries.map((e) => (
                    <span key={e.id}>
                      {new Date(`${e.measuredAt}T00:00:00`).toLocaleDateString('vi-VN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                  ))}
                </div>}
              </>
            ) : (
              <div className="chart-empty">
                <b>Cần số đo cân nặng của ít nhất 2 ngày để vẽ xu hướng</b>
                <small>Biểu đồ sử dụng lần đo cuối cùng của mỗi ngày.</small>
              </div>
            )}
          </div>

          {!desktop && measurementForm}
        </section>

        <section className="tracking-card">
          {desktop && measurementForm}
          <div className="tracking-head">
            <div>
              <h2>Các lần đo gần đây ({measurements.length})</h2>
            </div>
          </div>
          {measurements.length === 0 ? (
            <p className="muted-line">Chưa có bản ghi số đo nào.</p>
          ) : (
            <div className="meal-log-list">
              {measurements.map((m) => (
                <div key={m.measurement_id} className="meal-log-row">
                  <div className="meal-log-info">
                    <b>{measurementDay(m.measured_at)}</b>
                    <small>
                      Cân nặng: {m.weight_kg ?? '—'} kg, chiều cao: {m.height_cm ?? '—'} cm
                    </small>
                  </div>
                  <button
                    type="button"
                    disabled={savingMeasurement}
                    className="icon-button"
                    aria-label="Xóa bản đo"
                    onClick={() => void handleDeleteMeasurement(m.measurement_id)}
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

  return (
    <div className="container page-section progress-page">
      <section className="page-head-block">
        <div>
          <h1>Tiến độ và dự đoán cân nặng</h1>
          <p>
            {desktop ? 'Theo dõi bữa ăn, buổi tập và 7 ngày có số đo cân nặng gần nhất.' :
              'Theo dõi xu hướng thực tế từ tài khoản của bạn, xem lưu ý thói quen 7 ngày gần nhất và thử điều chỉnh lượng ăn hoặc số buổi tập để dự đoán lộ trình phù hợp.'}
          </p>
        </div>
        <div className="head-quick-links">
          <Link to="/nhat-ky/an-uong" className="btn-pill btn-forest btn-sm">
            Nhật ký ăn uống
          </Link>
          <Link to="/nhat-ky/tap-luyen" className="btn-pill btn-outline btn-sm">
            Nhật ký tập luyện
          </Link>
        </div>
      </section>

      {loadError && (
        <div className="null-inline-alert" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>{loadError}</span>
        </div>
      )}

      <div className="summary-grid">
        <article className="summary-card">
          <div className="summary-top">
            <span>Ăn uống hôm nay</span>
            <span className="summary-icon">
              <Utensils size={16} />
            </span>
          </div>
          <div className="summary-value">
            {remoteNutrition ? <>{todayMealsLogged} <small>/ {remoteNutrition.meals.length} bữa kế hoạch</small></>
              : <>{foodLogs.filter((l) => l.eaten_date.slice(0, 10) === today && l.result === 'logged').length} <small>bữa đã ghi</small></>}
          </div>
          <span className="summary-foot">Đã bỏ qua hôm nay: {todayMealsSkipped} bữa</span>
        </article>

        <article className="summary-card">
          <div className="summary-top">
            <span>Tập luyện thực tế</span>
            <span className="summary-icon">
              <Dumbbell size={16} />
            </span>
          </div>
          <div className="summary-value">
            {remoteWorkout ? <>{completedWorkouts} <small>/ {plannedSessionsCount} buổi kế hoạch</small></> : <small>Chưa có lịch tập</small>}
          </div>
          <span className="summary-foot">{remoteWorkout ? 'Số buổi đã hoàn thành trong lịch đang áp dụng' : 'Áp dụng lịch tập để theo dõi tiến độ'}</span>
        </article>

        <article className="summary-card">
          <div className="summary-top">
            <span>Mục tiêu đang chạy</span>
            <span className="summary-icon">
              <Activity size={16} />
            </span>
          </div>
          <div className="summary-value">
            {goals.filter((g) => g.status === 'active').length} <small>mục tiêu</small>
          </div>
          <span className="summary-foot">
            Đã hoàn thành: {goals.filter((g) => g.status === 'completed').length}
          </span>
        </article>
      </div>

      {desktop && (
        <>
          {tracking}
          <button type="button" className="forecast-toggle" aria-controls="du-doan"
            aria-expanded={forecastOpen} onClick={() => setForecastOpen((open) => !open)}>
            <SlidersHorizontal size={18} /> Dự đoán cân nặng và đặt mục tiêu
            <span>{forecastOpen ? 'Thu gọn' : 'Mở dự đoán'}</span>
          </button>
          {prediction}
        </>
      )}
      {readiness && <WeeklyScoreCard data={readiness} />}

      {insights && (
        <section className="panel-card warnings-panel">
          <div className="panel-head">
            <div>
              <h2>Lưu ý sức khỏe và thói quen 7 ngày</h2>
              <p className="muted-line">
                Nhóm thói quen hiện tại: <b>{insights.persona.label}</b> — {insights.persona.summary}
              </p>
            </div>
          </div>
          <div className="warning-grid-horizontal">
            {insights.warnings.map((w) => (
              <article key={w.id} className={`smart-warning-card sev-${w.severity}`}>
                <div className="smart-warning-head">
                  {w.severity === 'info' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                  <h3>{w.title}</h3>
                </div>
                <p>{w.message}</p>
                <Link to={w.actionRoute} className="smart-warning-link">
                  {w.actionLabel} →
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

      {!desktop && prediction}

      {!desktop && tracking}
    </div>
  );
}

export function Progress() {
  const { login } = useOutletContext<{ login: () => void }>();
  const auth = session();

  if (auth?.token) {
    return <ProgressContent />;
  }

  return (
    <div className="container page-section">
      <div className="empty-filter-box">
        <Activity size={36} className="admin-shield-icon" />
        <h2>Đăng nhập để theo dõi tiến độ và dự báo</h2>
        <p>
          Biểu đồ cân nặng, nhật ký số đo, cảnh báo sớm và mô phỏng dự báo cá nhân hóa chỉ hiển thị sau khi bạn đăng nhập.
        </p>
        <div className="cta-band-actions">
          <button type="button" className="btn-pill btn-forest" onClick={login}>
            Đăng nhập
          </button>
          <Link to="/dang-ky?redirect=/tien-do" className="btn-pill btn-outline">
            Tạo tài khoản
          </Link>
        </div>
      </div>
    </div>
  );
}
