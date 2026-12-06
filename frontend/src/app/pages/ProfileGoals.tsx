import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Check, CheckCircle2, Dumbbell, Target, UserCheck, Utensils } from 'lucide-react';
import {
  addMeasurement,
  finishOrStopGoal,
  readGoals,
  readProfile,
  saveProfile,
  setActiveGoal,
} from '../../data/appStore';
import type { ActivityLevel, NutritionGoalType, UserGoal, UserProfile, WorkoutGoalType } from '../../types';

const ACTIVITY_LABELS: { value: ActivityLevel; label: string; desc: string }[] = [
  { value: 'inactive', label: 'Ít vận động (inactive)', desc: 'Chủ yếu ngồi làm việc, ít đi lại' },
  { value: 'low_active', label: 'Vận động nhẹ (low_active)', desc: 'Sinh hoạt đi lại bình thường, tập nhẹ' },
  { value: 'active', label: 'Năng động (active)', desc: 'Vận động hoặc tập luyện 3–5 ngày/tuần' },
  { value: 'very_active', label: 'Rất năng động (very_active)', desc: 'Lao động thể lực hoặc tập cường độ cao' },
];

const NUTRITION_GOALS: { value: NutritionGoalType; label: string }[] = [
  { value: 'maintain', label: 'Duy trì cân nặng' },
  { value: 'lose', label: 'Giảm cân an toàn' },
  { value: 'gain', label: 'Tăng cơ / tăng cân nhẹ' },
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
    if (profile.heightCm < 120 || profile.heightCm > 230 || profile.weightKg < 30 || profile.weightKg > 250) {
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
    setSaveNotice('Đã lưu hồ sơ cá nhân' + (logMeasurementToo ? ' và ghi nhận bản đo số đo cơ thể.' : '.'));
  };

  const handleSetNutritionGoal = () => {
    const label = NUTRITION_GOALS.find((g) => g.value === nutritionGoalType)?.label || nutritionGoalType;
    const tw = targetWeight.trim() ? Number(targetWeight) : null;
    setGoals(setActiveGoal('nutrition', nutritionGoalType, label, tw));
  };

  const handleSetWorkoutGoal = () => {
    const label = WORKOUT_GOALS.find((g) => g.value === workoutGoalType)?.label || workoutGoalType;
    setGoals(setActiveGoal('workout', workoutGoalType, label, null));
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">UC-07 · UC-09 · HỒ SƠ & MỤC TIÊU CÁ NHÂN</span>
          <h1>Hồ sơ thể trạng & Mục tiêu hai lĩnh vực</h1>
          <p>
            Thông tin hồ sơ làm căn cứ ước tính nhu cầu dinh dưỡng (EER) và đánh dấu phạm vi hỗ trợ. Thay đổi hồ sơ hiện tại không làm thay đổi ảnh chụp kế hoạch cũ.
          </p>
        </div>
        <div className="head-quick-links">
          <Link to="/de-xuat/dinh-duong" className="btn-pill btn-coral btn-sm">
            ĐỀ XUẤT THỰC ĐƠN
          </Link>
          <Link to="/de-xuat/tap-luyen" className="btn-pill btn-teal btn-sm">
            ĐỀ XUẤT LỊCH TẬP
          </Link>
        </div>
      </section>

      <div className="two-col-grid">
        <form className="panel-card" onSubmit={handleSaveProfile}>
          <div className="panel-head">
            <div>
              <span className="eyebrow-tag">USER_PROFILES</span>
              <h2>Thông tin hồ sơ cá nhân</h2>
            </div>
            <span className="panel-icon">
              <UserCheck size={18} />
            </span>
          </div>

          <div className="form-fields">
            <div className="field-grid two">
              <label>
                Tuổi tại ngày đề xuất
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={profile.age}
                  onChange={(e) => setProfile({ ...profile, age: Number(e.target.value) })}
                />
              </label>
              <label>
                Giới tính dùng trong công thức
                <select
                  value={profile.sexForEquation}
                  onChange={(e) =>
                    setProfile({ ...profile, sexForEquation: e.target.value as 'female' | 'male' })
                  }
                >
                  <option value="female">Nữ (Female equation)</option>
                  <option value="male">Nam (Male equation)</option>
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
              Mức hoạt động (EER)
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
              <span className="scope-title">Xác nhận phạm vi hỗ trợ (Mục 4.1.1)</span>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={profile.resistanceTraining}
                  onChange={(e) => setProfile({ ...profile, resistanceTraining: e.target.checked })}
                />
                <span>Có tập kháng lực (Resistance training)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={profile.adultHealthyConfirmed}
                  onChange={(e) =>
                    setProfile({ ...profile, adultHealthyConfirmed: e.target.checked })
                  }
                />
                <span>Tôi là người trưởng thành khỏe mạnh (≥ 18 tuổi)</span>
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
                <span>Đồng thời lưu số đo hiện tại vào lịch sử (body_measurements)</span>
              </label>
            </div>

            {(!profile.adultHealthyConfirmed || !profile.specialConditionExcluded || profile.age < 18) && (
              <div className="caution-banner">
                <AlertTriangle size={18} />
                <div>
                  <b>Ngoài phạm vi hỗ trợ tự động</b>
                  <p>
                    Khi yêu cầu đề xuất dinh dưỡng, hệ thống sẽ trả về trạng thái <code>out_of_scope</code> thay vì gợi ý thực đơn.
                  </p>
                </div>
              </div>
            )}

            <div className="panel-foot-actions">
              <button type="submit" className="btn-pill btn-teal">
                <Check size={16} /> LƯU HỒ SƠ
              </button>
              {saveNotice && <span className="save-toast">{saveNotice}</span>}
            </div>
          </div>
        </form>

        <div className="stack-col">
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <span className="eyebrow-tag">USER_GOALS · DINH DƯỠNG</span>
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
                      ? ` · Cân nặng đích: ${activeNutritionGoal.targetWeightKg} kg`
                      : ''}
                  </small>
                </div>
                <div className="goal-mini-actions">
                  <button
                    type="button"
                    className="btn-pill btn-teal-soft btn-sm"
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
                placeholder="Cân nặng đích (kg, tùy chọn)"
                value={targetWeight}
                onChange={(e) => setTargetWeight(e.target.value)}
              />
              <button type="button" className="btn-pill btn-teal btn-sm" onClick={handleSetNutritionGoal}>
                Đặt mục tiêu
              </button>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-head">
              <div>
                <span className="eyebrow-tag">USER_GOALS · TẬP LUYỆN</span>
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
                    className="btn-pill btn-teal-soft btn-sm"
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
              <button type="button" className="btn-pill btn-teal btn-sm" onClick={handleSetWorkoutGoal}>
                Đặt mục tiêu
              </button>
            </div>
          </section>

          {goals.length > 0 && (
            <section className="panel-card">
              <div className="panel-head">
                <div>
                  <span className="eyebrow-tag">LỊCH SỬ MỤC TIÊU</span>
                  <h2>Mục tiêu đã ghi nhận ({goals.length})</h2>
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
