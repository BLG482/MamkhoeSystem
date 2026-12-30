import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router';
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
  api,
  createRemoteGoal,
  session,
  updateRemoteGoalStatus,
  type Bundle,
} from '../../api/health';
import { ageAt, latest, needsConfirmation, today } from '../../api/profile';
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
  { value: 'hypertrophy', label: 'Tăng cơ' },
  { value: 'strength', label: 'Tăng sức mạnh' },
  { value: 'fitness', label: 'Cải thiện thể lực' },
];

const GOAL_LABEL_MAP: Record<string, string> = {
  maintain: 'Duy trì cân nặng',
  maintenance: 'Duy trì cân nặng',
  lose: 'Giảm cân an toàn',
  lose_weight: 'Giảm cân an toàn',
  gain: 'Tăng cơ hoặc tăng cân nhẹ',
  gain_muscle: 'Tăng cơ',
  hypertrophy: 'Tăng cơ',
  muscle_gain: 'Tăng cơ',
  strength: 'Tăng sức mạnh',
  fitness: 'Cải thiện thể lực',
  fat_loss: 'Giảm mỡ',
  general_fitness: 'Thể lực chung',
  endurance: 'Tăng sức bền',
  flexibility: 'Tăng độ linh hoạt',
};

function ProfileGoalsContent() {
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const [goals, setGoals] = useState<UserGoal[]>(() => readGoals());
  const [nutritionGoalType, setNutritionGoalType] = useState<NutritionGoalType>('lose');
  const [targetWeight, setTargetWeight] = useState<string>('');
  const [workoutGoalType, setWorkoutGoalType] = useState<WorkoutGoalType>('hypertrophy');
  const [saveNotice, setSaveNotice] = useState('');
  const [logMeasurementToo, setLogMeasurementToo] = useState(true);

  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = session()?.token;
  const fromWorkout = Boolean(token && params.get('from') === 'workout');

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

  if (token && !bundle) {
    return (
      <div className="container page-section">
        {loadingError ? (
          <div className="status-alert-card error" role="alert">
            <AlertTriangle size={20} />
            <div>
              <h3>Không tải được hồ sơ</h3>
              <p>{loadingError}</p>
              <button
                type="button"
                className="btn-pill btn-forest btn-sm"
                onClick={() => setAttempt((v) => v + 1)}
              >
                Thử lại
              </button>
            </div>
          </div>
        ) : (
          <p className="muted-line">Đang tải hồ sơ...</p>
        )}
      </div>
    );
  }

  const remoteGoals = bundle?.goals || [];
  const activeRemoteNutritionGoal = remoteGoals.find(
    (g) => g.domain === 'nutrition' && g.status === 'active'
  );
  const activeNutritionGoal: UserGoal | undefined = token
    ? activeRemoteNutritionGoal
      ? {
          id: String(activeRemoteNutritionGoal.goal_id),
          domain: 'nutrition',
          goalType: activeRemoteNutritionGoal.goal_type,
          label:
            GOAL_LABEL_MAP[activeRemoteNutritionGoal.goal_type] ||
            activeRemoteNutritionGoal.goal_type,
          status: 'active',
          startedAt: activeRemoteNutritionGoal.started_at || new Date().toISOString(),
          targetWeightKg:
            activeRemoteNutritionGoal.target_weight_kg != null
              ? Number(activeRemoteNutritionGoal.target_weight_kg)
              : null,
        }
      : undefined
    : goals.find((g) => g.domain === 'nutrition' && g.status === 'active');
  const activeWorkoutGoal = goals.find((g) => g.domain === 'workout' && g.status === 'active');
  const displayedGoalsHistory: UserGoal[] = token
    ? remoteGoals.map((g) => ({
        id: String(g.goal_id),
        domain: g.domain as 'nutrition' | 'workout',
        goalType: g.goal_type,
        label: GOAL_LABEL_MAP[g.goal_type] || g.goal_type,
        status: g.status as UserGoal['status'],
        startedAt: g.started_at || new Date().toISOString(),
        targetWeightKg: g.target_weight_kg != null ? Number(g.target_weight_kg) : null,
      }))
    : goals;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaveNotice('');
    if (
      !token &&
      (profile.heightCm < 120 ||
        profile.heightCm > 230 ||
        profile.weightKg < 30 ||
        profile.weightKg > 250)
    ) {
      setSaveNotice('Vui lòng nhập chiều cao (120–230 cm) và cân nặng (30–250 kg) hợp lệ.');
      return;
    }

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
        addMeasurement({
          weightKg: profile.weightKg,
          heightCm: profile.heightCm,
          measuredAt: stamp,
        });
      }
      setSaveNotice(
        token
          ? 'Đã lưu hồ sơ. Lịch tập và gợi ý sẽ dùng số đo này.'
          : 'Đã lưu hồ sơ cá nhân' + (logMeasurementToo ? ' và thêm một bản đo mới.' : '.')
      );
    } catch (err) {
      setSaveNotice((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSetNutritionGoal = async () => {
    const label =
      NUTRITION_GOALS.find((g) => g.value === nutritionGoalType)?.label || nutritionGoalType;
    const tw = targetWeight.trim() ? Number(targetWeight) : null;
    if (token) {
      setSaving(true);
      setSaveNotice('');
      try {
        await createRemoteGoal({
          domain: 'nutrition',
          goal_type: nutritionGoalType,
          starting_weight_kg: profile.weightKg || null,
          target_weight_kg: tw,
        });
        const refreshed = await api<Bundle>('/profile');
        setBundle(refreshed);
        setTargetWeight('');
        setSaveNotice('Đã lưu mục tiêu dinh dưỡng vào tài khoản.');
      } catch (err) {
        setSaveNotice(err instanceof Error ? err.message : 'Không lưu được mục tiêu.');
      } finally {
        setSaving(false);
      }
      return;
    }
    setGoals(setActiveGoal('nutrition', nutritionGoalType, label, tw));
  };

  const handleUpdateNutritionGoalStatus = async (status: 'completed' | 'stopped') => {
    if (!activeNutritionGoal) return;
    if (token && activeRemoteNutritionGoal) {
      setSaving(true);
      setSaveNotice('');
      try {
        await updateRemoteGoalStatus(
          activeRemoteNutritionGoal.goal_id,
          status,
          activeRemoteNutritionGoal.row_version
        );
        const refreshed = await api<Bundle>('/profile');
        setBundle(refreshed);
        setSaveNotice(
          status === 'completed'
            ? 'Đã đánh dấu hoàn thành mục tiêu dinh dưỡng.'
            : 'Đã dừng mục tiêu dinh dưỡng.'
        );
      } catch (err) {
        setSaveNotice(err instanceof Error ? err.message : 'Không cập nhật được mục tiêu.');
      } finally {
        setSaving(false);
      }
      return;
    }
    setGoals(finishOrStopGoal(activeNutritionGoal.id, status));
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
          <h1>{fromWorkout ? 'Hồ sơ tập luyện' : 'Hồ sơ thể trạng và mục tiêu'}</h1>
          <p>
            Thông tin này dùng để ước tính nhu cầu năng lượng hằng ngày và đảm bảo gợi ý nằm trong phạm vi an toàn. Việc cập nhật hồ sơ không làm thay đổi các kế hoạch đã lưu trước đó.
          </p>
        </div>
        {!fromWorkout && (
          <div className="head-quick-links">
            <Link to="/de-xuat/dinh-duong" className="btn-pill btn-forest btn-sm">
              Đề xuất thực đơn
            </Link>
            <Link to="/de-xuat/tap-luyen" className="btn-pill btn-outline btn-sm">
              Đề xuất lịch tập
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
                  Tuổi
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
                Giới tính sinh học
                <select
                  required
                  value={profile.sexForEquation}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      sexForEquation: e.target.value as 'female' | 'male',
                    })
                  }
                >
                  {token && <option value="">Chọn giới tính</option>}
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
              Mức độ vận động hằng ngày
              <select
                required
                value={profile.activityLevel}
                onChange={(e) =>
                  setProfile({ ...profile, activityLevel: e.target.value as ActivityLevel })
                }
              >
                {token && <option value="">Chọn mức vận động</option>}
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
                <span>Tôi đã kiểm tra lại số đo và đơn vị nhập.</span>
              </label>
            )}

            {!fromWorkout && (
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
                  <span>Có tập luyện kháng lực (tạ, máy hoặc tập với trọng lượng cơ thể)</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={profile.adultHealthyConfirmed}
                    onChange={(e) =>
                      setProfile({ ...profile, adultHealthyConfirmed: e.target.checked })
                    }
                  />
                  <span>Tôi là người trưởng thành khỏe mạnh (từ 19 tuổi trở lên)</span>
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
            )}

            {!fromWorkout &&
              (!profile.adultHealthyConfirmed ||
                !profile.specialConditionExcluded ||
                (profile.age > 0 && profile.age < 19)) && (
                <div className="caution-banner">
                  <AlertTriangle size={18} />
                  <div>
                    <b>Ngoài phạm vi đề xuất tự động</b>
                    <p>
                      Khi yêu cầu thực đơn, hệ thống sẽ dừng gợi ý tự động để đảm bảo an toàn cho bạn.
                    </p>
                  </div>
                </div>
              )}

            <div className="panel-foot-actions">
              <button disabled={saving} type="submit" className="btn-pill btn-forest">
                <Check size={15} />{' '}
                {saving ? 'Đang lưu...' : fromWorkout ? 'Lưu và tiếp tục' : 'Lưu hồ sơ'}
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
                      disabled={saving}
                      className="btn-pill btn-forest-soft btn-sm"
                      onClick={() => void handleUpdateNutritionGoalStatus('completed')}
                    >
                      <CheckCircle2 size={14} /> Hoàn thành
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      className="btn-pill btn-outline btn-sm"
                      onClick={() => void handleUpdateNutritionGoalStatus('stopped')}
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

              {token ? (
                <>
                  <p className="muted-line">
                    Dùng hồ sơ đã lưu để chọn mục tiêu, thời gian và dụng cụ phù hợp cho lịch tập tuần.
                  </p>
                  <div className="panel-foot-actions">
                    <Link className="btn-pill btn-forest btn-sm" to="/de-xuat/tap-luyen">
                      Thiết lập lịch tập
                    </Link>
                  </div>
                </>
              ) : (
                <>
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
                          onClick={() =>
                            setGoals(finishOrStopGoal(activeWorkoutGoal.id, 'completed'))
                          }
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
                </>
              )}
            </section>

            {displayedGoalsHistory.length > 0 && (
              <section className="panel-card">
                <div className="panel-head">
                  <div>
                    <h2>Lịch sử mục tiêu ({displayedGoalsHistory.length})</h2>
                  </div>
                  <span className="panel-icon">
                    <Target size={18} />
                  </span>
                </div>
                <div className="history-list">
                  {displayedGoalsHistory.slice(0, 5).map((g) => (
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

export function ProfileGoals() {
  const { login } = useOutletContext<{ login: () => void }>();
  const auth = session();

  if (auth?.token) {
    return <ProfileGoalsContent />;
  }

  return (
    <div className="container page-section">
      <div className="empty-filter-box">
        <UserCheck size={36} className="admin-shield-icon" />
        <h2>Đăng nhập để quản lý hồ sơ và mục tiêu</h2>
        <p>
          Thông tin thể trạng, số đo cơ thể và mục tiêu dinh dưỡng – tập luyện của bạn được lưu riêng và đồng bộ an toàn theo tài khoản.
        </p>
        <div className="cta-band-actions">
          <button type="button" className="btn-pill btn-forest" onClick={login}>
            Đăng nhập
          </button>
          <Link to="/dang-ky?redirect=/ho-so" className="btn-pill btn-outline">
            Tạo tài khoản
          </Link>
        </div>
      </div>
    </div>
  );
}
