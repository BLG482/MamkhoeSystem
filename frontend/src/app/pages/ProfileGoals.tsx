import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useDesktop } from '../useDesktop';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleStop,
  Dumbbell,
  History,
  Target,
  Trophy,
  UserCheck,
  Utensils,
  X,
} from 'lucide-react';
import {
  api,
  session,
  updateRemoteGoalStatus,
  type Bundle,
  type Workout,
} from '../../api/health';
import { ageAt, latest, needsConfirmation, today } from '../../api/profile';
import {
  addMeasurement,
  readGoals,
  readProfile,
  saveProfile,
} from '../../data/appStore';
import type {
  ActivityLevel,
  UserGoal,
  UserProfile,
} from '../../types';

const ACTIVITY_LABELS: { value: ActivityLevel; label: string; desc: string }[] = [
  { value: 'inactive', label: 'Ít vận động', desc: 'Chủ yếu ngồi làm việc, ít đi lại' },
  { value: 'low_active', label: 'Vận động nhẹ', desc: 'Sinh hoạt đi lại bình thường, tập nhẹ' },
  { value: 'active', label: 'Năng động', desc: 'Vận động hoặc tập luyện 3–5 ngày/tuần' },
  { value: 'very_active', label: 'Rất năng động', desc: 'Lao động thể lực hoặc tập cường độ cao' },
];

const NUTRITION_GOALS = [
  ['maintain', 'Duy trì cân nặng'],
  ['lose_weight', 'Giảm cân'],
  ['gain_muscle', 'Tăng cơ'],
] as const;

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

type NutritionFlags = {
  healthy_adult_confirmed: boolean;
  pregnant_or_breastfeeding: boolean;
  eating_disorder_or_unexplained_weight_change: boolean;
};

type GoalChange = {
  goal: Bundle['goals'][number];
  status: 'completed' | 'stopped';
};

function WorkoutGoalDialog({ change, busy, cancel, confirm }: {
  change: GoalChange;
  busy: boolean;
  cancel: () => void;
  confirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stopping = change.status === 'stopped';
  const Icon = stopping ? CircleStop : Trophy;
  const goalName = GOAL_LABEL_MAP[change.goal.goal_type] || change.goal.goal_type;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="goal-dialog"
      data-action={change.status}
      aria-labelledby="goal-dialog-title"
      aria-describedby="goal-dialog-description goal-dialog-history"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) cancel();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) cancel();
      }}
    >
      <div className="goal-dialog-body">
        <button type="button" className="goal-dialog-close" aria-label="Đóng" onClick={cancel} disabled={busy}>
          <X size={19} />
        </button>
        <div className="goal-dialog-icon"><Icon size={28} aria-hidden="true" /></div>
        <h2 id="goal-dialog-title">{stopping ? 'Dừng mục tiêu tập luyện?' : 'Hoàn thành mục tiêu?'}</h2>
        <p id="goal-dialog-description">
          {stopping ? 'Nếu bạn dừng mục tiêu ' : 'Khi bạn đánh dấu hoàn thành mục tiêu '}
          <strong>{goalName}</strong>, lịch tập đang áp dụng cũng sẽ kết thúc.
        </p>
        <p id="goal-dialog-history">
          <History size={17} aria-hidden="true" />
          Nhật ký tập luyện và đánh giá vẫn được giữ lại.
        </p>
        <div className="goal-dialog-actions">
          <button type="button" className="btn-pill btn-outline" onClick={cancel} disabled={busy}>Hủy</button>
          <button type="button" className="btn-pill goal-dialog-confirm" onClick={confirm} disabled={busy}>
            {busy ? 'Đang lưu…' : stopping ? 'Dừng mục tiêu' : 'Hoàn thành'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function ProfileGoalsContent() {
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const [pregnant, setPregnant] = useState(false);
  const [eatingConcern, setEatingConcern] = useState(false);
  const [goals, setGoals] = useState<UserGoal[]>(() => readGoals());
  const [saveNotice, setSaveNotice] = useState('');
  const [logMeasurementToo, setLogMeasurementToo] = useState(true);

  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = session()?.token;
  const fromWorkout = Boolean(token && params.get('from') === 'workout');
  const desktop = useDesktop();

  const [bundle, setBundle] = useState<Bundle>();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [birth, setBirth] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [loadingError, setLoadingError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalChange, setGoalChange] = useState<GoalChange | null>(null);
  const [nutritionGoalDraft, setNutritionGoalDraft] = useState<string | null>(null);
  const [goalFeedback, setGoalFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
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
      Promise.all([
        api<Bundle>('/profile'),
        api<NutritionFlags | null>('/nutrition/profile', 'GET', undefined, true),
        api<Workout | null>('/workout/profile', 'GET', undefined, true),
      ]).then(([data, health, training]) => {
          if (!live) return;
          setWorkout(training);
          const last = latest(data);
          const saved = data.profile;
          setBundle(data);
          setBirth(saved?.date_of_birth || '');
          setConfirmed(last.confirmed);
          setPregnant(health?.pregnant_or_breastfeeding ?? false);
          setEatingConcern(health?.eating_disorder_or_unexplained_weight_change ?? false);
          setProfile((old) => ({
            ...old,
            age: saved ? ageAt(saved.date_of_birth, today()) : 0,
            sexForEquation: (saved?.sex_for_equation || '') as UserProfile['sexForEquation'],
            activityLevel: (saved?.activity_level || '') as ActivityLevel,
            resistanceTraining: saved?.resistance_training ?? false,
            adultHealthyConfirmed: health?.healthy_adult_confirmed ?? false,
            specialConditionExcluded: !!health && !health.pregnant_or_breastfeeding && !health.eating_disorder_or_unexplained_weight_change,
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

  useEffect(() => {
    if (bundle && window.location.hash === '#workout-profile') {
      document.getElementById('workout-profile')?.scrollIntoView({ block: 'center' });
    }
  }, [bundle]);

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
  const activeRemoteWorkoutGoal = remoteGoals.find(
    (g) => g.domain === 'workout' && g.status === 'active'
  );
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
          current.activity_level !== profile.activityLevel ||
          (!fromWorkout && current.resistance_training !== profile.resistanceTraining);
        if (changed) {
          const saved = await api<Bundle['profile']>('/profile', 'PUT', {
            date_of_birth: birth,
            sex_for_equation: profile.sexForEquation,
            activity_level: profile.activityLevel,
            expected_row_version: current?.row_version,
            ...(!fromWorkout && { resistance_training: profile.resistanceTraining }),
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
        if (!fromWorkout) {
          await api('/nutrition/profile', 'PUT', {
            healthy_adult_confirmed: profile.adultHealthyConfirmed,
            pregnant_or_breastfeeding: pregnant,
            eating_disorder_or_unexplained_weight_change: eatingConcern,
          });
          if (session()?.token !== token) return;
        }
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

  async function saveNutritionGoal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !nutritionGoalDraft || savingGoal) return;
    setSavingGoal(true);
    setGoalFeedback(null);
    try {
      const saved = await api<Bundle['goals'][number]>('/goals', 'POST', {
        domain: 'nutrition',
        goal_type: nutritionGoalDraft,
      });
      if (session()?.token !== token) return;
      setBundle(current => current && ({
        ...current,
        goals: [saved, ...current.goals.map(goal => goal === activeRemoteNutritionGoal
          ? { ...goal, status: 'stopped' as const } : goal)],
      }));
      setNutritionGoalDraft(null);
      setGoalFeedback({ kind: 'ok', text: 'Đã lưu mục tiêu. Chế độ Dùng hồ sơ đã lưu sẽ dùng mục tiêu này.' });
    } catch (error) {
      setGoalFeedback({ kind: 'error', text: (error as Error).message });
    } finally {
      setSavingGoal(false);
    }
  }

  const handleUpdateGoalStatus = async (
    goal: Bundle['goals'][number],
    status: 'completed' | 'stopped'
  ) => {
    if (savingGoal) return;
    setSavingGoal(true);
    setGoalFeedback(null);
    const domainLabel = goal.domain === 'nutrition' ? 'dinh dưỡng' : 'tập luyện';
    try {
      await updateRemoteGoalStatus(goal.goal_id, status, goal.row_version);
      const refreshed = await api<Bundle>('/profile');
      setBundle(refreshed);
      setGoalFeedback({
        kind: 'ok',
        text:
          status === 'completed'
            ? `Đã đánh dấu hoàn thành mục tiêu ${domainLabel}.`
            : `Đã dừng mục tiêu ${domainLabel}.`,
      });
    } catch (err) {
      setGoalFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không cập nhật được mục tiêu.',
      });
    } finally {
      setGoalChange(null);
      setSavingGoal(false);
    }
  };

  return (
    <div className={fromWorkout ? 'container page-section' : 'container page-section profile-page'}>
      {goalChange && (
        <WorkoutGoalDialog
          change={goalChange}
          busy={savingGoal}
          cancel={() => setGoalChange(null)}
          confirm={() => void handleUpdateGoalStatus(goalChange.goal, goalChange.status)}
        />
      )}
      <section className="page-head-block">
        <div>
          <h1>{fromWorkout ? 'Hồ sơ tập luyện' : 'Hồ sơ thể trạng'}</h1>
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

      {desktop && !fromWorkout && (
        <nav className="profile-jumps" aria-label="Đến mục hồ sơ">
          <a href="#thong-tin"><UserCheck size={16} />Thông tin cá nhân</a>
          <a href="#so-do">Số đo và vận động</a>
          <a href="#xac-nhan">Xác nhận sức khỏe</a>
          <a href="#muc-tieu"><Target size={16} />Mục tiêu</a>
          {displayedGoalsHistory.length > 0 && <a href="#lich-su-muc-tieu">Lịch sử mục tiêu</a>}
        </nav>
      )}
      <div className={fromWorkout ? 'mk-account-edit' : 'two-col-grid'}>
        <form id="thong-tin" className="panel-card" onSubmit={handleSaveProfile}>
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

            <div className="field-grid two" id="so-do">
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
              <div className="scope-checks" id="xac-nhan">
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
                {token ? <>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={pregnant} onChange={e => setPregnant(e.target.checked)}/>
                    <span>Đang mang thai hoặc cho con bú</span>
                  </label>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={eatingConcern} onChange={e => setEatingConcern(e.target.checked)}/>
                    <span>Có rối loạn ăn uống hoặc thay đổi cân nặng bất thường</span>
                  </label>
                </> : <label className="checkbox-row">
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
                </label>}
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
                (token ? pregnant || eatingConcern : !profile.specialConditionExcluded) ||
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
          <div className="stack-col" id="muc-tieu">
            <section className="panel-card">
              <div className="panel-head">
                <div>
                  <h2>Mục tiêu đang chạy</h2>
                </div>
                <span className="panel-icon">
                  <Target size={18} />
                </span>
              </div>

              <div className="goal-domain-list">
                <div className="goal-domain-item">
                  <div className="goal-domain-header">
                    <span className="goal-domain-title">
                      <Utensils size={15} /> Dinh dưỡng
                    </span>
                    {token && bundle?.profile && nutritionGoalDraft === null && <button type="button"
                      className="btn-pill btn-forest-soft btn-sm" disabled={savingGoal}
                      onClick={() => {
                        setGoalFeedback(null);
                        setNutritionGoalDraft('');
                      }}>
                      {activeRemoteNutritionGoal ? 'Đổi mục tiêu' : 'Đặt mục tiêu'}
                    </button>}
                  </div>
                  {activeRemoteNutritionGoal ? (
                    <div className="active-goal-box">
                      <div>
                        <span className="status-pill active">Đang thực hiện</span>
                        <h3>
                          {GOAL_LABEL_MAP[activeRemoteNutritionGoal.goal_type] ||
                            activeRemoteNutritionGoal.goal_type}
                        </h3>
                        <small>
                          Bắt đầu:{' '}
                          {new Date(
                            activeRemoteNutritionGoal.started_at || new Date().toISOString()
                          ).toLocaleDateString('vi-VN')}
                          {activeRemoteNutritionGoal.target_weight_kg != null
                            ? `, cân nặng đích ${Number(activeRemoteNutritionGoal.target_weight_kg)} kg`
                            : ''}
                        </small>
                      </div>
                      <div className="goal-mini-actions">
                        <button
                          type="button"
                          disabled={savingGoal}
                          className="btn-pill btn-forest-soft btn-sm"
                          onClick={() =>
                            void handleUpdateGoalStatus(activeRemoteNutritionGoal, 'completed')
                          }
                        >
                          <CheckCircle2 size={14} /> Hoàn thành
                        </button>
                        <button
                          type="button"
                          disabled={savingGoal}
                          className="btn-pill btn-outline btn-sm"
                          onClick={() =>
                            void handleUpdateGoalStatus(activeRemoteNutritionGoal, 'stopped')
                          }
                        >
                          Dừng
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="goal-domain-empty">
                      <p className="muted-line">Chưa có mục tiêu dinh dưỡng đang chạy.</p>
                      {token && !bundle?.profile && <small>Lưu thông tin hồ sơ trước khi đặt mục tiêu.</small>}
                    </div>
                  )}
                  {nutritionGoalDraft !== null && <form className="goal-nutrition-form" onSubmit={saveNutritionGoal}>
                    <label htmlFor="nutrition-goal-type">Mục tiêu dinh dưỡng</label>
                    <select id="nutrition-goal-type" value={nutritionGoalDraft} required disabled={savingGoal}
                      onChange={event => setNutritionGoalDraft(event.target.value)}>
                      <option value="">Chọn mục tiêu</option>
                      {NUTRITION_GOALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    <div className="goal-mini-actions">
                      <button type="button" className="btn-pill btn-outline btn-sm" disabled={savingGoal}
                        onClick={() => setNutritionGoalDraft(null)}>Hủy</button>
                      <button type="submit" className="btn-pill btn-forest btn-sm" disabled={savingGoal || !nutritionGoalDraft ||
                        nutritionGoalDraft === (activeRemoteNutritionGoal?.goal_type === 'lose' ? 'lose_weight' : activeRemoteNutritionGoal?.goal_type)}>
                        {savingGoal ? 'Đang lưu…' : 'Lưu mục tiêu'}
                      </button>
                    </div>
                  </form>}
                </div>

                <div className="goal-domain-item" id="workout-profile">
                  <div className="goal-domain-header">
                    <span className="goal-domain-title">
                      <Dumbbell size={15} /> Tập luyện
                    </span>
                    <Link to="/de-xuat/tap-luyen?new=1" className="goal-domain-link">
                      {activeRemoteWorkoutGoal ? 'Đổi mục tiêu' : 'Tạo chương trình'}
                    </Link>
                  </div>
                  <div className="mk-program-line">
                    <p>{workout ? `${workout.days_per_week} buổi/tuần · ${workout.minutes_per_session} phút/buổi`
                      : 'Chưa thiết lập số buổi, thời lượng và dụng cụ.'}</p>
                    <Link className="goal-domain-link" to="/de-xuat/tap-luyen?settings=1">
                      {workout ? 'Sửa hồ sơ tập' : 'Thiết lập hồ sơ tập'}
                    </Link>
                  </div>
                  {activeRemoteWorkoutGoal ? (
                    <div className="active-goal-box">
                      <div>
                        <span className="status-pill active">Đang thực hiện</span>
                        <h3>
                          {GOAL_LABEL_MAP[activeRemoteWorkoutGoal.goal_type] ||
                            activeRemoteWorkoutGoal.goal_type}
                        </h3>
                        <small>
                          Bắt đầu:{' '}
                          {new Date(
                            activeRemoteWorkoutGoal.started_at || new Date().toISOString()
                          ).toLocaleDateString('vi-VN')}
                        </small>
                      </div>
                      <div className="goal-mini-actions">
                        <button
                          type="button"
                          disabled={savingGoal}
                          className="btn-pill btn-forest-soft btn-sm"
                          onClick={() =>
                            setGoalChange({ goal: activeRemoteWorkoutGoal, status: 'completed' })
                          }
                        >
                          <CheckCircle2 size={14} /> Hoàn thành
                        </button>
                        <button
                          type="button"
                          disabled={savingGoal}
                          className="btn-pill btn-outline btn-sm"
                          onClick={() =>
                            setGoalChange({ goal: activeRemoteWorkoutGoal, status: 'stopped' })
                          }
                        >
                          Dừng
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="goal-domain-empty">
                      <p className="muted-line">Chưa có mục tiêu tập luyện đang chạy.</p>
                      <Link className="btn-pill btn-forest-soft btn-sm" to="/de-xuat/tap-luyen?new=1">
                        Bắt đầu tuần 1
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              {goalFeedback && (
                <p
                  className={`goal-feedback ${goalFeedback.kind}`}
                  role={goalFeedback.kind === 'error' ? 'alert' : 'status'}
                >
                  {goalFeedback.text}
                </p>
              )}

              <p className="goal-hint">
                Có thể đặt hoặc đổi cân nặng đích trong{' '}
                <Link to="/tien-do" className="goal-inline-link">
                  Tiến độ
                </Link>
                .
              </p>
            </section>

            {displayedGoalsHistory.length > 0 && (
              <section className="panel-card" id="lich-su-muc-tieu">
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
                        {g.targetWeightKg != null ? ` (đích ${g.targetWeightKg} kg)` : ''}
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
