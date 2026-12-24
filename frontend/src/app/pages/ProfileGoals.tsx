import { api, session, type Bundle } from '../../api/health';
import { latest, ageAt, today, needsConfirmation } from '../../api/profile';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AlertTriangle, Check, CheckCircle2, Dumbbell, Target, UserCheck, Utensils } from 'lucide-react';
import {
  addMeasurement,
  finishOrStopGoal,
  readGoals,
  readProfile,
  saveProfile,
  setActiveGoal,
} from '../../data/appStore';
import type { ActivityLevel, NutritionGoalType, UserGoal, UserProfile } from '../../types';

const ACTIVITY_LABELS: { value: ActivityLevel; label: string; desc: string }[] = [
  { value: 'inactive', label: 'Ít vận động (inactive)', desc: 'Chủ yếu ngồi làm việc, ít đi lại' },
  {
    value: 'low_active',
    label: 'Vận động nhẹ (low_active)',
    desc: 'Sinh hoạt đi lại bình thường, tập nhẹ',
  },
  { value: 'active', label: 'Năng động (active)', desc: 'Vận động hoặc tập luyện 3–5 ngày/tuần' },
  {
    value: 'very_active',
    label: 'Rất năng động (very_active)',
    desc: 'Lao động thể lực hoặc tập cường độ cao',
  },
];

const NUTRITION_GOALS: { value: NutritionGoalType; label: string }[] = [
  { value: 'maintain', label: 'Duy trì cân nặng' },
  { value: 'lose', label: 'Giảm cân an toàn' },
  { value: 'gain', label: 'Tăng cơ / tăng cân nhẹ' },
];

export function ProfileGoals() {
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const [goals, setGoals] = useState<UserGoal[]>(() => readGoals());
  const [nutritionGoalType, setNutritionGoalType] = useState<NutritionGoalType>('lose');
  const [targetWeight, setTargetWeight] = useState<string>('');
  const [saveNotice, setSaveNotice] = useState('');
  const [logMeasurementToo, setLogMeasurementToo] = useState(true);

  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = session()?.token;
  const fromWorkout = !!token && params.get('from') === 'workout';
  const [bundle, setBundle] = useState<Bundle>();
  const [birth, setBirth] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [loadingError, setLoadingError] = useState('');
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const unusual = needsConfirmation({
    height: profile.heightCm,
    weight: profile.weightKg,
    confirmed: false,
  });
  useEffect(() => {
    let live = true;
    const sync = () => {
      if (!token) setProfile(readProfile());
      setGoals(readGoals());
    };
    window.addEventListener('mamkhoe:store', sync);
    if (token) {
      setLoadingError('');
      api<Bundle>('/profile')
        .then((data) => {
          if (!live) return;
          const last = latest(data);
          const saved = data.profile;
          setBundle(data);
          setBirth(saved?.date_of_birth || '');
          setConfirmed(last.confirmed);
          setProfile((old) => ({
            ...old,
            age: saved ? ageAt(saved.date_of_birth, today()) : 0,
            sexForEquation: (saved?.sex_for_equation || '') as UserProfile['sexForEquation'],
            activityLevel: (saved?.activity_level || '') as ActivityLevel,
            heightCm: last.height,
            weightKg: last.weight,
          }));
        })
        .catch((err) => {
          if (live) setLoadingError(err.message);
        });
    }
    return () => {
      live = false;
      window.removeEventListener('mamkhoe:store', sync);
    };
  }, [token, attempt]);

  if (token && !bundle)
    return (
      <div className="container page-section">
        {loadingError ? (
          <p role="alert">
            {loadingError} <button onClick={() => setAttempt((v) => v + 1)}>Thử lại</button>
          </p>
        ) : (
          <p>Đang tải hồ sơ…</p>
        )}
      </div>
    );

  const activeNutritionGoal = goals.find((g) => g.domain === 'nutrition' && g.status === 'active');
  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaveNotice('');
    setSaving(true);
    try {
      const data = { ...profile, age: token ? ageAt(birth, today()) : profile.age };
      const stamp = today();
      if (token && bundle) {
        const current = bundle.profile;
        const changed =
          !current ||
          current.date_of_birth !== birth ||
          current.sex_for_equation !== profile.sexForEquation ||
          current.activity_level !== profile.activityLevel;
        if (changed) {
          const saved = await api<Bundle['profile']>('/profile', 'PUT', {
            date_of_birth: birth,
            sex_for_equation: profile.sexForEquation,
            activity_level: profile.activityLevel,
            expected_row_version: current?.row_version,
          });
          setBundle((old) => old && { ...old, profile: saved });
        }
        if (session()?.token !== token) return;
        const last = latest(bundle);
        if (
          profile.heightCm !== last.height ||
          profile.weightKg !== last.weight ||
          needsConfirmation(last)
        ) {
          const result = await api<Pick<Bundle, 'measurements'>>('/measurements', 'POST', {
            height_cm: profile.heightCm,
            weight_kg: profile.weightKg,
            measurements_confirmed: unusual ? confirmed : null,
          });
          setBundle((old) => old && { ...old, measurements: result.measurements });
        }
        if (session()?.token !== token) return;
        if (fromWorkout) {
          navigate('/de-xuat/tap-luyen?new=1', { replace: true });
          return;
        }
      }
      saveProfile(data);
      const last = bundle && latest(bundle);
      if (
        logMeasurementToo &&
        (!last || last.height !== profile.heightCm || last.weight !== profile.weightKg)
      ) {
        addMeasurement({ weightKg: profile.weightKg, heightCm: profile.heightCm, measuredAt: stamp });
      }
      setSaveNotice(
        token ? 'Đã lưu hồ sơ. Lịch tập sẽ dùng số đo này.' : 'Đã lưu hồ sơ trên trình duyệt.',
      );
    } catch (err) {
      setSaveNotice((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSetNutritionGoal = () => {
    const label = NUTRITION_GOALS.find((g) => g.value === nutritionGoalType)?.label || nutritionGoalType;
    const tw = targetWeight.trim() ? Number(targetWeight) : null;
    setGoals(setActiveGoal('nutrition', nutritionGoalType, label, tw));
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>{fromWorkout ? 'Hồ sơ tập luyện' : 'Hồ sơ và mục tiêu'}</h1>
          <p>
            {token
              ? 'Hồ sơ và số đo được dùng lại khi tạo lịch tập.'
              : 'Đăng nhập để dùng lại hồ sơ cho lịch tập.'}
          </p>
        </div>
        {!fromWorkout && (
          <div className="head-quick-links">
            <Link to="/de-xuat/dinh-duong" className="btn-pill btn-coral btn-sm">
              ĐỀ XUẤT THỰC ĐƠN
            </Link>
            <Link to="/de-xuat/tap-luyen" className="btn-pill btn-teal btn-sm">
              ĐỀ XUẤT LỊCH TẬP
            </Link>
          </div>
        )}
      </section>

      <div className={fromWorkout ? 'mk-account-edit' : 'two-col-grid'}>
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
              {token ? (
                <label>
                  Ngày sinh
                  <input
                    type="date"
                    required
                    value={birth}
                    max={today()}
                    onChange={(e) => {
                      setBirth(e.target.value);
                      setProfile({ ...profile, age: ageAt(e.target.value, today()) });
                    }}
                  />
                </label>
              ) : (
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
              )}
              <label>
                Giới tính
                <select
                  required
                  value={profile.sexForEquation}
                  onChange={(e) =>
                    setProfile({ ...profile, sexForEquation: e.target.value as 'female' | 'male' })
                  }
                >
                  <option value="">Chọn giới tính</option>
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
                  step="0.01"
                  required
                  value={profile.heightCm || ''}
                  onChange={(e) => {
                    setConfirmed(false);
                    setProfile({ ...profile, heightCm: Number(e.target.value) });
                  }}
                />
              </label>
              <label>
                Cân nặng (kg)
                <input
                  type="number"
                  min={25}
                  max={300}
                  step="0.01"
                  required
                  value={profile.weightKg || ''}
                  onChange={(e) => {
                    setConfirmed(false);
                    setProfile({ ...profile, weightKg: Number(e.target.value) });
                  }}
                />
              </label>
            </div>

            <label>
              Mức hoạt động (EER)
              <select
                required
                value={profile.activityLevel}
                onChange={(e) =>
                  setProfile({ ...profile, activityLevel: e.target.value as ActivityLevel })
                }
              >
                <option value="">Chọn mức vận động</option>
                {ACTIVITY_LABELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label} — {item.desc}
                  </option>
                ))}
              </select>
            </label>

            {token && unusual && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                Tôi đã kiểm tra lại số đo và đơn vị.
              </label>
            )}
            {!fromWorkout && (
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
                    onChange={(e) => setProfile({ ...profile, adultHealthyConfirmed: e.target.checked })}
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
                  <span>Lưu thêm số đo vào lịch sử trên trình duyệt</span>
                </label>
              </div>
            )}

            {!fromWorkout &&
              (!profile.adultHealthyConfirmed ||
                !profile.specialConditionExcluded ||
                profile.age < 18) && (
                <div className="caution-banner">
                  <AlertTriangle size={18} />
                  <div>
                    <b>Ngoài phạm vi hỗ trợ tự động</b>
                    <p>
                      Khi yêu cầu đề xuất dinh dưỡng, hệ thống sẽ trả về trạng thái{' '}
                      <code>out_of_scope</code> thay vì gợi ý thực đơn.
                    </p>
                  </div>
                </div>
              )}

            <div className="panel-foot-actions">
              <button disabled={saving} type="submit" className="btn-pill btn-teal">
                <Check size={16} />{' '}
                {saving ? 'Đang lưu…' : fromWorkout ? 'Lưu và tiếp tục' : 'Lưu hồ sơ'}
              </button>
              {saveNotice && <span className="save-toast">{saveNotice}</span>}
            </div>
          </div>
        </form>

        {!fromWorkout && (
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
                  step="0.01"
                  placeholder="Cân nặng đích (kg, tùy chọn)"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-pill btn-teal btn-sm"
                  onClick={handleSetNutritionGoal}
                >
                  Đặt mục tiêu
                </button>
              </div>
            </section>

            <section className="panel-card">
              <div className="panel-head">
                <h2>Hồ sơ tập luyện</h2>
                <Dumbbell size={18} />
              </div>
              <p>Dùng hồ sơ đã lưu để chọn thời gian, mục tiêu và dụng cụ.</p>
              <Link className="btn-pill btn-teal" to="/de-xuat/tap-luyen">
                Thiết lập lịch tập
              </Link>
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
        )}
      </div>
    </div>
  );
}
