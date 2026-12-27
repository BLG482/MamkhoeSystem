import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router';
import { session } from '../../api/health';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Dumbbell,
  Plus,
  SlidersHorizontal,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  addMeasurement,
  deleteMeasurement,
  getActiveGoal,
  getAppliedPlan,
  readFoodLogs,
  readGoals,
  readMeasurements,
  readProfile,
  readWorkoutLogs,
} from '../../data/appStore';
import {
  fetchSmartInsights,
  runWhatIfSimulation,
  type SmartInsightsResponse,
} from '../../data/intelligenceApi';
import type {
  BodyMeasurement,
  FoodLogRecord,
  NutritionGoalType,
  PlanRecord,
  UserGoal,
  WhatIfResult,
  WorkoutLogRecord,
} from '../../types';

function ProgressContent() {
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>(() => readMeasurements());
  const [foodLogs, setFoodLogs] = useState<FoodLogRecord[]>(() => readFoodLogs());
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLogRecord[]>(() => readWorkoutLogs());
  const [goals, setGoals] = useState<UserGoal[]>(() => readGoals());
  const [appliedNutrition, setAppliedNutrition] = useState<PlanRecord | undefined>(() =>
    getAppliedPlan('nutrition')
  );
  const [appliedWorkout, setAppliedWorkout] = useState<PlanRecord | undefined>(() =>
    getAppliedPlan('workout')
  );

  const [newWeight, setNewWeight] = useState('');
  const [newHeight, setNewHeight] = useState('');
  const [notice, setNotice] = useState('');

  // Tier 2 Insights & What-If DSS Simulator state
  const [insights, setInsights] = useState<SmartInsightsResponse | null>(null);
  const [calorieDelta, setCalorieDelta] = useState(0);
  const [workoutsPerWeek, setWorkoutsPerWeek] = useState(3);
  const [horizonWeeks, setHorizonWeeks] = useState(8);
  const [simResult, setSimResult] = useState<WhatIfResult | null>(null);

  useEffect(() => {
    const sync = () => {
      setMeasurements(readMeasurements());
      setFoodLogs(readFoodLogs());
      setWorkoutLogs(readWorkoutLogs());
      setGoals(readGoals());
      setAppliedNutrition(getAppliedPlan('nutrition'));
      setAppliedWorkout(getAppliedPlan('workout'));
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const weightEntries = useMemo(
    () =>
      [...measurements]
        .filter((m) => m.weightKg !== null)
        .reverse()
        .slice(-7) as Array<BodyMeasurement & { weightKg: number }>,
    [measurements]
  );

  const profile = readProfile();
  const activeNutriGoal = getActiveGoal('nutrition');
  const goalType = (activeNutriGoal?.goalType as NutritionGoalType) || 'lose';
  const latestWeight = weightEntries.at(-1)?.weightKg ?? profile.weightKg;
  const targetWeight = activeNutriGoal?.targetWeightKg ?? null;

  const deltaWeight =
    weightEntries.length > 1
      ? +(weightEntries.at(-1)!.weightKg - weightEntries.at(-2)!.weightKg).toFixed(1)
      : 0;

  useEffect(() => {
    let active = true;
    fetchSmartInsights(goalType).then((res) => {
      if (active) setInsights(res);
    });
    return () => {
      active = false;
    };
  }, [goalType, measurements.length, foodLogs.length, workoutLogs.length]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      runWhatIfSimulation({
        currentWeightKg: latestWeight,
        goalType,
        targetWeightKg: targetWeight,
        calorieDeltaKcal: calorieDelta,
        workoutsPerWeek,
        horizonWeeks,
      }).then((res) => {
        if (active) setSimResult(res);
      });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [latestWeight, goalType, targetWeight, calorieDelta, workoutsPerWeek, horizonWeeks, measurements.length]);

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

  // Dual-line SVG coordinates for What-If forecast chart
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

  const handleAddMeasurement = (e: FormEvent) => {
    e.preventDefault();
    const w = newWeight.trim() ? Number(newWeight) : null;
    const h = newHeight.trim() ? Number(newHeight) : null;
    if (w === null && h === null) {
      setNotice('Vui lòng nhập ít nhất cân nặng hoặc chiều cao.');
      return;
    }
    setMeasurements(
      addMeasurement({
        weightKg: w,
        heightCm: h,
        measuredAt: new Date().toISOString().slice(0, 10),
      })
    );
    setNewWeight('');
    setNewHeight('');
    setNotice('Đã lưu bản ghi số đo mới.');
  };

  const today = new Date().toISOString().slice(0, 10);
  const todayMealsLogged = foodLogs.filter((l) => l.date === today && l.result === 'logged').length;
  const todayMealsSkipped = foodLogs.filter((l) => l.date === today && l.result === 'skipped').length;
  const completedWorkouts = workoutLogs.filter((w) => w.result === 'completed').length;
  const plannedSessionsCount = appliedWorkout?.workoutPlan?.selectedProgram.sessions.length || 0;

  return (
    <div className="container page-section progress-page">
      <section className="page-head-block">
        <div>
          <h1>Tiến độ và dự đoán cân nặng</h1>
          <p>
            Theo dõi xu hướng thực tế, xem lưu ý thói quen 7 ngày gần nhất và thử điều chỉnh lượng ăn hoặc số buổi tập để dự đoán lộ trình phù hợp.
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

      <div className="summary-grid">
        <article className="summary-card">
          <div className="summary-top">
            <span>Ăn uống hôm nay</span>
            <span className="summary-icon">
              <Utensils size={16} />
            </span>
          </div>
          <div className="summary-value">
            {todayMealsLogged}{' '}
            <small>/ {appliedNutrition?.nutritionPlan?.meals.length ?? 0} bữa kế hoạch</small>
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
            {completedWorkouts} <small>/ {plannedSessionsCount} buổi kế hoạch</small>
          </div>
          <span className="summary-foot">Tổng số bản ghi tập: {workoutLogs.length} buổi</span>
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

      <section className="panel-card whatif-card">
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

            {simResult && (
              <div className={`whatif-verdict tone-${simResult.safetyLevel}`}>
                <b>{simResult.summary}</b>
                <p>{simResult.safetyNote}</p>
                {simResult.weeksToTarget && targetWeight && (
                  <small>
                    Ước tính chạm mốc mục tiêu <b>{targetWeight} kg</b> trong khoảng{' '}
                    <b>{simResult.weeksToTarget} tuần</b>.
                  </small>
                )}
              </div>
            )}
          </div>

          <div className="whatif-chart-wrap">
            {simChart ? (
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
              <span>Chênh lệch gần nhất</span>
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
                <svg viewBox="0 0 600 226" role="img" aria-label="Biểu đồ cân nặng theo thời gian">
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
                      </g>
                    );
                  })}
                </svg>
                <div className="chart-date-labels">
                  {weightEntries.map((e) => (
                    <span key={e.id}>
                      {new Date(`${e.measuredAt}T00:00:00`).toLocaleDateString('vi-VN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="chart-empty">
                <b>Cần ít nhất 2 lần đo cân nặng để vẽ xu hướng</b>
                <small>Hãy thêm số đo mới ở biểu mẫu bên dưới.</small>
              </div>
            )}
          </div>

          <form className="weight-form" onSubmit={handleAddMeasurement}>
            <label>Thêm bản đo mới (nhập cân nặng hoặc chiều cao)</label>
            <div className="measurement-inputs">
              <input
                type="number"
                min={25}
                max={300}
                step="0.1"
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
              <button type="submit">
                <Plus size={16} /> Lưu số đo
              </button>
            </div>
            {notice && <small role="status" className="save-toast">{notice}</small>}
          </form>
        </section>

        <section className="tracking-card">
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
                <div key={m.id} className="meal-log-row">
                  <div className="meal-log-info">
                    <b>{m.measuredAt}</b>
                    <small>
                      Cân nặng: {m.weightKg ?? '—'} kg, chiều cao: {m.heightCm ?? '—'} cm
                    </small>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Xóa bản đo"
                    onClick={() => setMeasurements(deleteMeasurement(m.id))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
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
