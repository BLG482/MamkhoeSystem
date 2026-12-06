import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Activity, ArrowDownRight, ArrowUpRight, Dumbbell, Plus, Trash2, Utensils } from 'lucide-react';
import {
  addMeasurement,
  deleteMeasurement,
  getAppliedPlan,
  readFoodLogs,
  readGoals,
  readMeasurements,
  readWorkoutLogs,
} from '../../data/appStore';
import type {
  BodyMeasurement,
  FoodLogRecord,
  PlanRecord,
  UserGoal,
  WorkoutLogRecord,
} from '../../types';

export function Progress() {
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

  const latestWeight = weightEntries.at(-1)?.weightKg;
  const deltaWeight =
    weightEntries.length > 1
      ? +(weightEntries.at(-1)!.weightKg - weightEntries.at(-2)!.weightKg).toFixed(1)
      : 0;

  const points = weightEntries
    .map((item, i) => {
      const min = Math.min(...weightEntries.map((x) => x.weightKg)) - 1;
      const max = Math.max(...weightEntries.map((x) => x.weightKg)) + 1;
      return `${35 + i * (530 / Math.max(1, weightEntries.length - 1))},${205 - ((item.weightKg - min) / Math.max(1, max - min)) * 150}`;
    })
    .join(' ');

  const handleAddMeasurement = (e: FormEvent) => {
    e.preventDefault();
    const w = newWeight.trim() ? Number(newWeight) : null;
    const h = newHeight.trim() ? Number(newHeight) : null;
    if (w === null && h === null) {
      setNotice('Mỗi lần đo phải có ít nhất cân nặng hoặc chiều cao.');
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
    setNotice('Đã lưu bản ghi số đo.');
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
          <span className="eyebrow-tag">UC-08 · UC-41 · THEO DÕI TIẾN ĐỘ & ĐỐI CHIẾU</span>
          <h1>Số đo cơ thể & Đối chiếu kế hoạch – thực tế</h1>
          <p>
            Tổng hợp số đo theo thời gian thực và đối chiếu giữa bản chụp kế hoạch với nhật ký thực tế mà bạn đã xác nhận.
          </p>
        </div>
        <div className="head-quick-links">
          <Link to="/nhat-ky/an-uong" className="btn-pill btn-coral btn-sm">
            NHẬT KÝ ĂN UỐNG
          </Link>
          <Link to="/nhat-ky/tap-luyen" className="btn-pill btn-teal btn-sm">
            NHẬT KÝ TẬP LUYỆN
          </Link>
        </div>
      </section>

      <div className="summary-grid">
        <article className="summary-card">
          <div className="summary-top">
            <span>ĂN UỐNG HÔM NAY</span>
            <span className="summary-icon">
              <Utensils size={16} />
            </span>
          </div>
          <div className="summary-value">
            {todayMealsLogged}{' '}
            <small>
              / {appliedNutrition?.nutritionPlan?.meals.length ?? 0} bữa kế hoạch
            </small>
          </div>
          <span className="summary-foot">Bỏ qua hôm nay: {todayMealsSkipped} bữa</span>
        </article>

        <article className="summary-card">
          <div className="summary-top">
            <span>TẬP LUYỆN THỰC TẾ</span>
            <span className="summary-icon">
              <Dumbbell size={16} />
            </span>
          </div>
          <div className="summary-value">
            {completedWorkouts} <small>/ {plannedSessionsCount} buổi kế hoạch</small>
          </div>
          <span className="summary-foot">Tổng bản ghi tập: {workoutLogs.length} buổi</span>
        </article>

        <article className="summary-card">
          <div className="summary-top">
            <span>MỤC TIÊU ĐANG CHẠY</span>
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

      <div className="progress-grid">
        <section className="tracking-card weight-card">
          <div className="tracking-head">
            <div>
              <span className="eyebrow-tag">BODY_MEASUREMENTS</span>
              <h2>Xu hướng cân nặng</h2>
            </div>
            <span className="tracking-icon">
              <Activity size={19} />
            </span>
          </div>

          <div className="weight-stats">
            <div>
              <span>GẦN NHẤT</span>
              <b>{latestWeight !== undefined ? `${latestWeight} kg` : '—'}</b>
            </div>
            <div>
              <span>THAY ĐỔI GẦN NHẤT</span>
              <b className={deltaWeight > 0 ? 'weight-up' : 'weight-down'}>
                {weightEntries.length > 1 ? (
                  <>
                    {deltaWeight > 0 ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}{' '}
                    {Math.abs(deltaWeight)} kg
                  </>
                ) : (
                  '—'
                )}
              </b>
            </div>
          </div>

          <div className="weight-chart">
            {weightEntries.length > 1 ? (
              <>
                <svg viewBox="0 0 600 235" role="img" aria-label="Biểu đồ cân nặng theo thời gian">
                  <line x1="30" y1="55" x2="575" y2="55" />
                  <line x1="30" y1="120" x2="575" y2="120" />
                  <line x1="30" y1="185" x2="575" y2="185" />
                  <polyline points={points} />
                  <circle
                    cx={points.split(' ').at(-1)?.split(',')[0]}
                    cy={points.split(' ').at(-1)?.split(',')[1]}
                    r="5"
                  />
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
                <span>↗</span>
                <b>Cần ít nhất 2 lần đo cân nặng để vẽ xu hướng</b>
                <small>Ghi nhận thêm ở biểu mẫu bên dưới.</small>
              </div>
            )}
          </div>

          <form className="weight-form" onSubmit={handleAddMeasurement}>
            <label>Thêm bản đo mới (ít nhất cân nặng hoặc chiều cao)</label>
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
            {notice && <small role="status">{notice}</small>}
          </form>
        </section>

        <section className="tracking-card">
          <div className="tracking-head">
            <div>
              <span className="eyebrow-tag">LỊCH SỬ ĐO</span>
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
                      Cân nặng: {m.weightKg ?? '—'} kg · Chiều cao: {m.heightCm ?? '—'} cm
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
