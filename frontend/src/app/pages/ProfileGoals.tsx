import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Dumbbell,
  Target,
  UserCheck,
  Utensils,
} from 'lucide-react';
import {
  addMeasurement,
  finishOrStopGoal,
  readGoals,
  readProfile,
  saveProfile,
  setActiveGoal,
} from '../../data/appStore';
import type {
  ActivityLevel,
  NutritionGoalType,
  UserGoal,
  UserProfile,
  WorkoutGoalType,
} from '../../types';

const ACTIVITY_LABELS: { value: ActivityLevel; label: string; desc: string }[] = [
  { value: 'inactive', label: 'Ít vận động', desc: 'Chủ yếu ngồi làm việc, ít đi lại' },
  { value: 'low_active', label: 'Vận động nhẹ', desc: 'Sinh hoạt đi lại bình thường, tập nhẹ' },
  { value: 'active', label: 'Năng động', desc: 'Vận động hoặc tập luyện 3–5 ngày/tuần' },
  { value: 'very_active', label: 'Rất năng động', desc: 'Lao động thể lực hoặc tập cường độ cao' },
];

const NUTRITION_GOALS: { value: NutritionGoalType; label: string }[] = [
  { value: 'maintain', label: 'Duy trì cân nặng' },
  { value: 'lose', label: 'Giảm cân an toàn' },
  { value: 'gain', label: 'Tăng cơ hoặc tăng cân nhẹ' },
];

const WORKOUT_GOALS: { value: WorkoutGoalType; label: string }[] = [
  { value: 'hypertrophy', label: 'Tăng cơ (Hypertrophy)' },
  { value: 'strength', label: 'Tăng sức mạnh (Strength)' },
  { value: 'fitness', label: 'Cải thiện thể lực (Fitness)' },
];

export function ProfileGoals() {
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const [goals, setGoals] = useState<UserGoal[]>(() => readGoals());
  const [nutritionGoalType, setNutritionGoalType] = useState<NutritionGoalType>('lose');
  const [targetWeight, setTargetWeight] = useState<string>('');
  const [workoutGoalType, setWorkoutGoalType] = useState<WorkoutGoalType>('hypertrophy');
  const [saveNotice, setSaveNotice] = useState('');
  const [logMeasurementToo, setLogMeasurementToo] = useState(true);

  useEffect(() => {
    const sync = () => {
      setProfile(readProfile());
      setGoals(readGoals());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const activeNutritionGoal = goals.find((g) => g.domain === 'nutrition' && g.status === 'active');
  const activeWorkoutGoal = goals.find((g) => g.domain === 'workout' && g.status === 'active');

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    if (
      profile.heightCm < 120 ||
      profile.heightCm > 230 ||
      profile.weightKg < 30 ||
      profile.weightKg > 250
    ) {
      setSaveNotice('Vui lòng nhập chiều cao (120–230 cm) và cân nặng (30–250 kg) hợp lệ.');
      return;
    }
    saveProfile(profile);
    if (logMeasurementToo) {
      addMeasurement({
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        measuredAt: new Date().toISOString().slice(0, 10),
      });
    }
    setSaveNotice(
      'Đã lưu hồ sơ cá nhân' + (logMeasurementToo ? ' và thêm một bản đo mới.' : '.')
    );
  };

  const handleSetNutritionGoal = () => {
    const label =
      NUTRITION_GOALS.find((g) => g.value === nutritionGoalType)?.label || nutritionGoalType;
    const tw = targetWeight.trim() ? Number(targetWeight) : null;
    setGoals(setActiveGoal('nutrition', nutritionGoalType, label, tw));
  };

  const handleSetWorkoutGoal = () => {
    const label =
      WORKOUT_GOALS.find((g) => g.value === workoutGoalType)?.label || workoutGoalType;
    setGoals(setActiveGoal('workout', workoutGoalType, label, null));
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Hồ sơ thể trạng và mục tiêu</h1>
          <p>
            Thông tin này dùng để ước tính nhu cầu năng lượng hằng ngày và đảm bảo gợi ý nằm trong phạm vi an toàn. Việc cập nhật hồ sơ không làm thay đổi các kế hoạch đã lưu trước đó.
          </p>
        </div>
        <div className="head-quick-links">
          <Link to="/de-xuat/dinh-duong" className="btn-pill btn-forest btn-sm">
            Đề xuất thực đơn
          </Link>
          <Link to="/de-xuat/tap-luyen" className="btn-pill btn-outline btn-sm">
            Đề xuất lịch tập
          </Link>
        </div>
      </section>

      <div className="two-col-grid">
        <form className="panel-card" onSubmit={handleSaveProfile}>
          <div className="panel-head">
            <div>
              <h2>Thông tin hồ sơ cá nhân</h2>
            </div>
            <span className="panel-icon">
              <UserCheck size={18} />
            </span>
          </div>

          <div className="form-fields">
            <div className="field-grid two">
              <label>
                Tuổi
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={profile.age}
                  onChange={(e) => setProfile({ ...profile, age: Number(e.target.value) })}
                />
              </label>
              <label>
                Giới tính sinh học
                <select
                  value={profile.sexForEquation}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      sexForEquation: e.target.value as 'female' | 'male',
                    })
                  }
                >
                  <option value="female">Nữ</option>
                  <option value="male">Nam</option>
                </select>
              </label>
            </div>

            <div className="field-grid two">
              <label>
                Chiều cao (cm)
                <input
                  type="number"
                  min={100}
                  max={230}
                  step="0.1"
                  value={profile.heightCm}
                  onChange={(e) => setProfile({ ...profile, heightCm: Number(e.target.value) })}
                />
              </label>
              <label>
                Cân nặng (kg)
                <input
                  type="number"
                  min={25}
                  max={250}
                  step="0.1"
                  value={profile.weightKg}
                  onChange={(e) => setProfile({ ...profile, weightKg: Number(e.target.value) })}
                />
              </label>
            </div>

            <label>
              Mức độ vận động hằng ngày
              <select
                value={profile.activityLevel}
                onChange={(e) =>
                  setProfile({ ...profile, activityLevel: e.target.value as ActivityLevel })
                }
              >
                {ACTIVITY_LABELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label} — {item.desc}
                  </option>
                ))}
              </select>
            </label>

            <div className="scope-checks">
              <span className="scope-title">Xác nhận phạm vi hỗ trợ</span>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={profile.resistanceTraining}
                  onChange={(e) =>
                    setProfile({ ...profile, resistanceTraining: e.target.checked })
                  }
                />
                <span>Có tập luyện kháng lực (tạ, máy hoặc bodyweight)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={profile.adultHealthyConfirmed}
                  onChange={(e) =>
                    setProfile({ ...profile, adultHealthyConfirmed: e.target.checked })
                  }
                />
                <span>Tôi là người trưởng thành khỏe mạnh (từ 18 tuổi trở lên)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={profile.specialConditionExcluded}
                  onChange={(e) =>
                    setProfile({ ...profile, specialConditionExcluded: e.target.checked })
                  }
                />
                <span>
                  Không mang thai/cho con bú, không rối loạn ăn uống hay sụt/tăng cân bất thường
                </span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={logMeasurementToo}
                  onChange={(e) => setLogMeasurementToo(e.target.checked)}
                />
                <span>Lưu đồng thời số đo này vào lịch sử tiến độ</span>
              </label>
            </div>

            {(!profile.adultHealthyConfirmed ||
              !profile.specialConditionExcluded ||
              profile.age < 18) && (
              <div className="caution-banner">
                <AlertTriangle size={18} />
                <div>
                  <b>Ngoài phạm vi đề xuất tự động</b>
                  <p>
                    Khi yêu cầu thực đơn, hệ thống sẽ trả thông báo ngoài phạm vi thay vì tự gợi ý khẩu phần.
                  </p>
                </div>
              </div>
            )}

            <div className="panel-foot-actions">
              <button type="submit" className="btn-pill btn-forest">
                <Check size={15} /> Lưu hồ sơ
              </button>
              {saveNotice && <span className="save-toast">{saveNotice}</span>}
            </div>
          </div>
        </form>

        <div className="stack-col">
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Mục tiêu dinh dưỡng</h2>
              </div>
              <span className="panel-icon">
                <Utensils size={18} />
              </span>
            </div>

            {activeNutritionGoal ? (
              <div className="active-goal-box">
                <div>
                  <span className="status-pill active">Đang thực hiện</span>
                  <h3>{activeNutritionGoal.label}</h3>
                  <small>
                    Bắt đầu: {new Date(activeNutritionGoal.startedAt).toLocaleDateString('vi-VN')}
                    {activeNutritionGoal.targetWeightKg
                      ? `, cân nặng đích ${activeNutritionGoal.targetWeightKg} kg`
                      : ''}
                  </small>
                </div>
                <div className="goal-mini-actions">
                  <button
                    type="button"
                    className="btn-pill btn-forest-soft btn-sm"
                    onClick={() => setGoals(finishOrStopGoal(activeNutritionGoal.id, 'completed'))}
                  >
                    <CheckCircle2 size={14} /> Hoàn thành
                  </button>
                  <button
                    type="button"
                    className="btn-pill btn-outline btn-sm"
                    onClick={() => setGoals(finishOrStopGoal(activeNutritionGoal.id, 'stopped'))}
                  >
                    Dừng
                  </button>
                </div>
              </div>
            ) : (
              <p className="muted-line">Chưa có mục tiêu dinh dưỡng đang hoạt động.</p>
            )}

            <div className="goal-form-row">
              <select
                aria-label="Chọn mục tiêu dinh dưỡng"
                value={nutritionGoalType}
                onChange={(e) => setNutritionGoalType(e.target.value as NutritionGoalType)}
              >
                {NUTRITION_GOALS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.1"
                placeholder="Cân nặng đích (kg)"
                value={targetWeight}
                onChange={(e) => setTargetWeight(e.target.value)}
              />
              <button
                type="button"
                className="btn-pill btn-forest btn-sm"
                onClick={handleSetNutritionGoal}
              >
                Đặt mục tiêu
              </button>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Mục tiêu tập luyện</h2>
              </div>
              <span className="panel-icon">
                <Dumbbell size={18} />
              </span>
            </div>

            {activeWorkoutGoal ? (
              <div className="active-goal-box">
                <div>
                  <span className="status-pill active">Đang thực hiện</span>
                  <h3>{activeWorkoutGoal.label}</h3>
                  <small>
                    Bắt đầu: {new Date(activeWorkoutGoal.startedAt).toLocaleDateString('vi-VN')}
                  </small>
                </div>
                <div className="goal-mini-actions">
                  <button
                    type="button"
                    className="btn-pill btn-forest-soft btn-sm"
                    onClick={() => setGoals(finishOrStopGoal(activeWorkoutGoal.id, 'completed'))}
                  >
                    <CheckCircle2 size={14} /> Hoàn thành
                  </button>
                  <button
                    type="button"
                    className="btn-pill btn-outline btn-sm"
                    onClick={() => setGoals(finishOrStopGoal(activeWorkoutGoal.id, 'stopped'))}
                  >
                    Dừng
                  </button>
                </div>
              </div>
            ) : (
              <p className="muted-line">Chưa có mục tiêu tập luyện đang hoạt động.</p>
            )}

            <div className="goal-form-row">
              <select
                aria-label="Chọn mục tiêu tập luyện"
                value={workoutGoalType}
                onChange={(e) => setWorkoutGoalType(e.target.value as WorkoutGoalType)}
              >
                {WORKOUT_GOALS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-pill btn-forest btn-sm"
                onClick={handleSetWorkoutGoal}
              >
                Đặt mục tiêu
              </button>
            </div>
          </section>

          {goals.length > 0 && (
            <section className="panel-card">
              <div className="panel-head">
                <div>
                  <h2>Lịch sử mục tiêu ({goals.length})</h2>
                </div>
                <span className="panel-icon">
                  <Target size={18} />
                </span>
              </div>
              <div className="history-list">
                {goals.slice(0, 5).map((g) => (
                  <div key={g.id} className="history-row">
                    <span>
                      <b>{g.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}:</b> {g.label}
                    </span>
                    <span className={`status-pill ${g.status}`}>
                      {g.status === 'active'
                        ? 'Đang chạy'
                        : g.status === 'completed'
                        ? 'Hoàn thành'
                        : 'Đã dừng'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
