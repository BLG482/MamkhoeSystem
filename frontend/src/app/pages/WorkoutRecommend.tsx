import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Dumbbell,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  api,
  getWeek,
  listWeeks,
  session,
  type Bundle,
  type Week,
  type Workout,
} from '../../api/health';
import { ageAt, latest, needsConfirmation } from '../../api/profile';
import {
  appendRequest,
  applyPreviewPlan,
  createPreviewPlan,
  getActiveGoal,
  getAppliedPlan,
  readCurrentUser,
} from '../../data/appStore';
import { requestExerciseSwap, requestSmartWorkout } from '../../data/intelligenceApi';
import type {
  EquipmentGroup,
  ExerciseSubstituteOption,
  ExperienceLevel,
  PlanRecord,
  PlannedExercise,
  WorkoutGoalType,
  WorkoutProgramCandidate,
} from '../../types';
import { gear, localDay, WeekView } from '../components/WorkoutWeek';

const remoteGoals: Record<string, string> = {
  muscle_gain: 'Tăng cơ',
  fat_loss: 'Giảm mỡ',
  maintenance: 'Duy trì',
  endurance: 'Tăng sức bền',
  flexibility: 'Tăng độ linh hoạt',
};
const remoteLevels = { Beginner: 'Mới bắt đầu', Intermediate: 'Đã quen tập', Expert: 'Nâng cao' };
const remoteInjuries = {
  knee: 'Đầu gối',
  lower_back: 'Lưng dưới',
  shoulder: 'Vai',
  elbow_wrist: 'Khuỷu tay / cổ tay',
  ankle: 'Cổ chân',
};
const remoteGroups = {
  Chest: 'Ngực',
  Back: 'Lưng',
  Shoulders: 'Vai',
  Biceps: 'Tay trước',
  Triceps: 'Tay sau',
  Quadriceps: 'Đùi trước',
  Hamstrings: 'Đùi sau',
  Glutes: 'Mông',
  Abdominals: 'Bụng',
};
const initialWorkout: Workout = {
  experience_level: 'Beginner',
  days_per_week: 3,
  minutes_per_session: 30,
  available_equipment: [],
  preferred_body_groups: [],
  preferred_equipment: [],
  injuries: [],
};

function renderSelectOptions(items: Record<string, string>) {
  return Object.entries(items).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
}

function activeRemoteGoal(bundle: Bundle) {
  const goal = bundle.goals.find((g) => g.domain === 'workout' && g.status === 'active')?.goal_type;
  const aliases: Record<string, string> = {
    hypertrophy: 'muscle_gain',
    gain_muscle: 'muscle_gain',
    maintain: 'maintenance',
    lose_weight: 'fat_loss',
  };
  return goal ? aliases[goal] || (Object.hasOwn(remoteGoals, goal) ? goal : '') : '';
}

function RemoteWorkoutPlanner({ token }: { token: string }) {
  const [savedSettings, setSavedSettings] = useState<Workout>();
  const [showWeek, setShowWeek] = useState(false);
  const [bundle, setBundle] = useState<Bundle>();
  const [settings, setSettings] = useState(initialWorkout);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [plan, setPlan] = useState<Week>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let live = true;
    setError('');
    Promise.all([
      api<Bundle>('/profile'),
      api<Workout | null>('/workout/profile', 'GET', undefined, true),
      listWeeks().then((rows) => {
        const current = rows.find((row) => row.status === 'applied');
        return current ? getWeek(current.plan_id) : undefined;
      }),
    ])
      .then(([data, w, existing]) => {
        if (!live) return;
        setBundle(data);
        if (existing) {
          setPlan(existing);
          setShowWeek(new URLSearchParams(window.location.search).get('new') !== '1');
        }
        if (w) {
          const saved = Object.fromEntries(
            Object.keys(initialWorkout).map((k) => [k, w[k as keyof Workout]])
          ) as Workout;
          setSettings(saved);
          setSavedSettings(saved);
        }
      })
      .catch((err) => {
        if (live) setError(err.message);
      });
    return () => {
      live = false;
    };
  }, [token, retry]);

  function choices(
    key: 'available_equipment' | 'injuries' | 'preferred_body_groups',
    items: Record<string, string>
  ) {
    return (
      <div className="mk-choices">
        {Object.entries(items).map(([value, label]) => {
          const selected = settings[key].includes(value);
          return (
            <button
              type="button"
              key={value}
              aria-pressed={selected}
              onClick={() => {
                const values = selected
                  ? settings[key].filter((x) => x !== value)
                  : [...settings[key], value];
                setSettings({
                  ...settings,
                  [key]: values,
                  ...(key === 'available_equipment'
                    ? {
                        preferred_equipment: settings.preferred_equipment.filter((x) =>
                          values.includes(x)
                        ),
                      }
                    : {}),
                });
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    );
  }

  async function generate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bundle?.profile || pending) return;
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key));
    const start = value('start');
    if (ageAt(bundle.profile.date_of_birth, start) < 19) {
      setError('Tính năng lịch tập dành cho người từ đủ 19 tuổi.');
      return;
    }
    setError('');
    setPending(true);
    try {
      const checkSession = () => {
        if (session()?.token !== token) throw new Error('Phiên làm việc đã thay đổi.');
      };
      if (activeRemoteGoal(bundle) !== value('goal')) {
        const goal = await api<Bundle['goals'][number]>('/goals', 'POST', {
          domain: 'workout',
          goal_type: value('goal'),
        });
        checkSession();
        setBundle(
          (old) =>
            old && { ...old, goals: [goal, ...old.goals.filter((g) => g.domain !== 'workout')] }
        );
      }
      if (JSON.stringify(savedSettings) !== JSON.stringify(settings)) {
        await api('/workout/profile', 'PUT', settings);
        setSavedSettings(settings);
      }
      checkSession();
      const result = await api<{ plan: Week | null; error_message?: string }>(
        '/recommendations/workout',
        'POST',
        {
          client_request_key: crypto.randomUUID(),
          period_start: start,
          week_index: Number(value('week')),
          fatigue: Number(value('fatigue') || 3),
        },
      );
      if (!result.plan) {
        throw new Error(result.error_message || 'Chưa thể ghép lịch với các lựa chọn này.');
      }
      setPlan(result.plan);
      setShowWeek(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }

  const last = bundle && latest(bundle);
  const missing = [
    !bundle?.profile && 'thông tin cá nhân',
    !last?.height && 'chiều cao',
    !last?.weight && 'cân nặng',
    last && needsConfirmation(last) && 'xác nhận số đo',
  ].filter(Boolean);
  const profileLink = '/ho-so?from=workout';

  return (
    <div className="container page-section mk-workout-page">
      <header className="mk-top">
        <h1>{showWeek ? 'Lịch tập của bạn' : 'Tạo lịch tập'}</h1>
        {showWeek ? (
          <button
            type="button"
            className="btn-pill btn-forest-soft btn-sm"
            onClick={() => {
              setShowWeek(false);
              setError('');
            }}
          >
            Tạo lịch mới
          </button>
        ) : (
          <Link className="btn-pill btn-forest-soft btn-sm" to="/ke-hoach">
            <CalendarDays size={16} /> Lịch đã lưu
          </Link>
        )}
      </header>

      {!bundle ? (
        error ? (
          <p role="alert">
            {error}{' '}
            <button type="button" className="btn-pill btn-outline btn-sm" onClick={() => setRetry((v) => v + 1)}>
              Thử lại
            </button>
          </p>
        ) : (
          <p className="muted-line">Đang tải hồ sơ...</p>
        )
      ) : (
        !showWeek &&
        (missing.length ? (
          <section className="panel-card mk-week">
            <h2>Hoàn tất hồ sơ</h2>
            <p>Cần bổ sung {missing.join(', ')}. Những lần tạo lịch sau sẽ dùng lại hồ sơ này.</p>
            <Link to={profileLink} className="btn-pill btn-forest">
              Bổ sung hồ sơ
            </Link>
          </section>
        ) : (
          <form className="panel-card mk-form" onSubmit={generate}>
            <div className="mk-profile-line">
              <span>
                Hồ sơ hiện tại · {last?.height} cm · {last?.weight} kg
              </span>
              <Link to={profileLink}>Sửa hồ sơ</Link>
            </div>
            <fieldset disabled={pending}>
              <legend>Lịch tuần</legend>
              <div className="request-grid">
                <label>
                  Mục tiêu
                  <select name="goal" required defaultValue={activeRemoteGoal(bundle) || ''}>
                    <option value="">Chọn mục tiêu</option>
                    {renderSelectOptions(remoteGoals)}
                  </select>
                </label>
                <label>
                  Ngày bắt đầu
                  <input name="start" type="date" required min={localDay()} defaultValue={localDay()} />
                </label>
                <label>
                  Trình độ
                  <select
                    value={settings.experience_level}
                    onChange={(e) => setSettings({ ...settings, experience_level: e.target.value })}
                  >
                    {renderSelectOptions(remoteLevels)}
                  </select>
                </label>
                <label>
                  Số buổi mỗi tuần
                  <select
                    value={settings.days_per_week}
                    onChange={(e) => setSettings({ ...settings, days_per_week: +e.target.value })}
                  >
                    {[2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} buổi/tuần
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Phút tối đa mỗi buổi
                  <input
                    type="number"
                    min={20}
                    max={120}
                    required
                    value={settings.minutes_per_session || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, minutes_per_session: +e.target.value })
                    }
                  />
                </label>
                <label>
                  Mức mệt hiện tại (1–5)
                  <select name="fatigue" defaultValue="3">
                    <option value="1">1 — Rất sung sức</option>
                    <option value="2">2 — Khỏe, thoải mái</option>
                    <option value="3">3 — Bình thường</option>
                    <option value="4">4 — Hơi mệt</option>
                    <option value="5">5 — Rất mệt (ưu tiên nhẹ tải)</option>
                  </select>
                </label>
              </div>
              <details className="mk-option">
                <summary>Tuần trong chương trình</summary>
                <div className="request-grid">
                  <label>
                    Tuần thứ
                    <input name="week" type="number" min="1" max="12" defaultValue="1" required />
                  </label>
                </div>
              </details>
              {(
                [
                  [
                    'available_equipment',
                    'Dụng cụ',
                    Object.fromEntries(Object.entries(gear).filter(([k]) => k !== 'Body Only')),
                    'Không dụng cụ',
                  ],
                  ['preferred_body_groups', 'Nhóm cơ ưu tiên', remoteGroups, 'Tự phân bổ'],
                  ['injuries', 'Vùng chấn thương', remoteInjuries, 'Chưa chọn'],
                ] as const
              ).map(([key, label, items, empty]) => (
                <details key={key} className="mk-option">
                  <summary>
                    {label}
                    <small>
                      {settings[key].length
                        ? settings[key].map((k) => (items as Record<string, string>)[k]).join(', ')
                        : empty}
                    </small>
                  </summary>
                  {key === 'injuries' && (
                    <p>Chỉ lọc theo vùng đã chọn. Tính năng này không đánh giá y khoa.</p>
                  )}
                  {choices(key, items)}
                </details>
              ))}
            </fieldset>
            {error && <p role="alert">{error}</p>}
            <div className="mk-form-actions">
              {plan && (
                <button
                  type="button"
                  className="mk-back"
                  disabled={pending}
                  onClick={() => setShowWeek(true)}
                >
                  Xem lịch
                </button>
              )}
              <button type="submit" disabled={pending} className="btn-pill btn-forest">
                <Sparkles size={17} />
                {pending ? 'Đang ghép lịch...' : 'Tạo lịch tập'}
              </button>
            </div>
          </form>
        ))
      )}

      {showWeek && plan && (
        <div id="week-result">
          <WeekView
            key={plan.plan_id}
            plan={plan}
            onChange={(next) => {
              setPlan(next);
              if (next.status === 'stopped') {
                setShowWeek(false);
                setPlan(undefined);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

function GuestSmartWorkoutPlanner({ login }: { login: () => void }) {
  const navigate = useNavigate();
  const activeGoal = getActiveGoal('workout');

  const [goal, setGoal] = useState<WorkoutGoalType>(
    (activeGoal?.goalType as WorkoutGoalType) || 'hypertrophy'
  );
  const [level, setLevel] = useState<ExperienceLevel>('beginner');
  const [daysPerWeek, setDaysPerWeek] = useState<number>(3);
  const [maxMinutes, setMaxMinutes] = useState<number>(60);
  const [equipment, setEquipment] = useState<EquipmentGroup>('Full Gym');
  const [weekIndex, setWeekIndex] = useState<number>(1);

  const [loading, setLoading] = useState(false);
  const [previewPlan, setPreviewPlan] = useState<PlanRecord | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<WorkoutProgramCandidate | null>(null);
  const [activeSessionIdx, setActiveSessionIdx] = useState(0);
  const [infeasibleMsg, setInfeasibleMsg] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [swapExTarget, setSwapExTarget] = useState<PlannedExercise | null>(null);
  const [swapExLoading, setSwapExLoading] = useState(false);
  const [swapExOptions, setSwapExOptions] = useState<ExerciseSubstituteOption[]>([]);

  const currentApplied = getAppliedPlan('workout');

  const handleRank = async () => {
    setLoading(true);
    const user = readCurrentUser();
    const requestId = `req-work-${Date.now()}`;
    const res = await requestSmartWorkout({
      goal,
      level,
      daysPerWeek,
      maxMinutes,
      equipment,
      weekIndex,
      periodLabel: `Tuần ${weekIndex}`,
    });
    setLoading(false);

    appendRequest({
      requestId,
      accountEmail: user?.email || 'guest@local',
      domain: 'workout',
      createdAt: new Date().toISOString(),
      executionStatus: res.status,
      processorVersion: res.processorVersion,
      modelVersion: res.modelVersion,
      summary:
        res.status === 'passed' && res.plan
          ? `Gợi ý: ${res.plan.selectedProgram.name} (${daysPerWeek} buổi/tuần, ${equipment})`
          : res.reason || 'Chưa có lịch tập phù hợp',
      inputSnapshot: { goal, level, daysPerWeek, maxMinutes, equipment, weekIndex },
    });

    if (res.status !== 'passed' || !res.plan) {
      setPreviewPlan(null);
      setSelectedProgram(null);
      setInfeasibleMsg(res.reason || 'Chưa tìm thấy lịch tập phù hợp với điều kiện đã chọn.');
      return;
    }

    setInfeasibleMsg(null);
    setSelectedProgram(res.plan.selectedProgram);
    setActiveSessionIdx(0);

    const created = createPreviewPlan({
      requestId,
      domain: 'workout',
      periodLabel: `Tuần ${weekIndex}`,
      processorVersion: res.processorVersion,
      modelVersion: res.modelVersion,
      workoutPlan: res.plan,
    });
    setPreviewPlan(created);
  };

  const handleSelectCandidate = (candidate: WorkoutProgramCandidate) => {
    if (!previewPlan?.workoutPlan) return;
    setSelectedProgram(candidate);
    setActiveSessionIdx(0);
    const updated = createPreviewPlan({
      requestId: previewPlan.requestId,
      domain: 'workout',
      periodLabel: previewPlan.periodLabel,
      processorVersion: previewPlan.processorVersion,
      modelVersion: previewPlan.modelVersion,
      workoutPlan: {
        ...previewPlan.workoutPlan,
        selectedProgram: candidate,
      },
    });
    setPreviewPlan(updated);
  };

  const handleOpenExerciseSwap = async (ex: PlannedExercise) => {
    if (!selectedProgram) return;
    const activeSess = selectedProgram.sessions[activeSessionIdx];
    const existingNames = activeSess ? activeSess.exercises.map((item) => item.name) : [];
    setSwapExTarget(ex);
    setSwapExOptions([]);
    setSwapExLoading(true);
    const options = await requestExerciseSwap({
      exerciseName: ex.name,
      equipment: selectedProgram.equipment,
      existingNames,
    });
    setSwapExLoading(false);
    setSwapExOptions(options);
  };

  const handlePickExercise = (opt: ExerciseSubstituteOption) => {
    if (!previewPlan?.workoutPlan || !selectedProgram || !swapExTarget) return;
    const nextSessions = selectedProgram.sessions.map((s, sIdx) => {
      if (sIdx !== activeSessionIdx) return s;
      return {
        ...s,
        exercises: s.exercises.map((ex) =>
          ex.exerciseKey === swapExTarget.exerciseKey
            ? {
                ...ex,
                name: opt.name,
                sets: opt.sets,
                repsText: opt.repsText,
                prescriptionType: opt.prescriptionType,
                restSeconds: opt.restSeconds,
                intensityNote: opt.intensityNote,
              }
            : ex
        ),
      };
    });
    const nextProgram: WorkoutProgramCandidate = { ...selectedProgram, sessions: nextSessions };
    setSelectedProgram(nextProgram);
    const updated = createPreviewPlan({
      requestId: previewPlan.requestId,
      domain: 'workout',
      periodLabel: previewPlan.periodLabel,
      processorVersion: previewPlan.processorVersion,
      modelVersion: previewPlan.modelVersion,
      workoutPlan: { ...previewPlan.workoutPlan, selectedProgram: nextProgram },
    });
    setPreviewPlan(updated);
    setSwapExTarget(null);
  };

  const handleApply = () => {
    if (!previewPlan) return;
    applyPreviewPlan(previewPlan.planId);
    setConfirmOpen(false);
    navigate('/ke-hoach');
  };

  const sessions = selectedProgram?.sessions || [];
  const activeSession = sessions[activeSessionIdx];
  const explanation = previewPlan?.workoutPlan?.explanation;

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Đề xuất lịch tập theo tuần</h1>
          <p>
            Chọn số buổi, thời lượng tối đa và dụng cụ bạn có để nhận lịch tập vừa sức, cân đối nhóm cơ và dễ duy trì đều đặn mỗi tuần.
          </p>
        </div>
        <button type="button" className="btn-pill btn-outline btn-sm" onClick={login}>
          Đăng nhập để đồng bộ lịch tập
        </button>
      </section>

      <section className="panel-card request-panel">
        <div className="request-grid six">
          <label>
            Mục tiêu tập luyện
            <select value={goal} onChange={(e) => setGoal(e.target.value as WorkoutGoalType)}>
              <option value="hypertrophy">Tăng cơ</option>
              <option value="strength">Tăng sức mạnh</option>
              <option value="fitness">Cải thiện thể lực</option>
            </select>
          </label>
          <label>
            Trình độ hiện tại
            <select value={level} onChange={(e) => setLevel(e.target.value as ExperienceLevel)}>
              <option value="beginner">Mới bắt đầu</option>
              <option value="intermediate">Đã quen tập</option>
              <option value="advanced">Nâng cao</option>
            </select>
          </label>
          <label>
            Số buổi mỗi tuần
            <select value={daysPerWeek} onChange={(e) => setDaysPerWeek(Number(e.target.value))}>
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} buổi/tuần
                </option>
              ))}
            </select>
          </label>
          <label>
            Thời lượng tối đa mỗi buổi
            <select value={maxMinutes} onChange={(e) => setMaxMinutes(Number(e.target.value))}>
              {[25, 30, 45, 60, 75, 90].map((m) => (
                <option key={m} value={m}>
                  {m} phút
                </option>
              ))}
            </select>
          </label>
          <label>
            Dụng cụ sẵn có
            <select
              value={equipment}
              onChange={(e) => setEquipment(e.target.value as EquipmentGroup)}
            >
              <option value="Full Gym">Phòng gym đầy đủ</option>
              <option value="Garage Gym">Phòng tập cá nhân</option>
              <option value="Dumbbell Only">Tạ đơn tại nhà</option>
              <option value="At Home">Không cần dụng cụ</option>
            </select>
          </label>
          <label>
            Tuần chương trình
            <select value={weekIndex} onChange={(e) => setWeekIndex(Number(e.target.value))}>
              {[1, 2, 3, 4].map((w) => (
                <option key={w} value={w}>
                  Tuần {w}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="request-bar-foot">
          <div className="profile-chip-summary">
            Tự động lọc theo dụng cụ và quỹ thời gian để không gợi ý bài vượt quá điều kiện tập của bạn.
          </div>
          <button
            type="button"
            className="btn-pill btn-forest"
            disabled={loading}
            onClick={handleRank}
          >
            {loading ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            {loading ? 'Đang gợi ý...' : 'Gợi ý lịch tập tuần'}
          </button>
        </div>
      </section>

      {infeasibleMsg && (
        <div className="status-alert-card error" role="alert">
          <AlertTriangle size={20} />
          <div>
            <h3>Chưa có lịch tập khớp đồng thời các điều kiện</h3>
            <p>{infeasibleMsg}</p>
          </div>
        </div>
      )}

      {previewPlan && selectedProgram && (
        <section className="preview-result-section">
          <div className="preview-banner">
            <div>
              <span className="status-pill preview">Bản xem trước</span>
              <h2>{selectedProgram.name}</h2>
              <p>
                Thời lượng dự kiến <b>{selectedProgram.estimatedMinutes} phút/buổi</b>, độ khớp dụng cụ{' '}
                <b>{selectedProgram.equipmentPurityPct}%</b>. Bản này chưa áp dụng vào kế hoạch chính thức.
              </p>
            </div>
            <button
              type="button"
              className="btn-pill btn-forest"
              onClick={() => (currentApplied ? setConfirmOpen(true) : handleApply())}
            >
              <Check size={15} /> Xác nhận áp dụng lịch tập
            </button>
          </div>

          {explanation && (
            <div className="explain-card">
              <div className="explain-head">
                <div className="explain-title">
                  <Sparkles size={16} />
                  <h3>Vì sao lịch tập này phù hợp với bạn</h3>
                </div>
                <span className="match-score-pill">
                  Mức độ phù hợp {explanation.matchScore}%
                </span>
              </div>
              <ul className="explain-reasons">
                {explanation.reasons.map((r) => (
                  <li key={r}>
                    <CheckCircle2 size={14} /> <span>{r}</span>
                  </li>
                ))}
              </ul>
              {explanation.adaptiveNote && (
                <p className="explain-adaptive-note">{explanation.adaptiveNote}</p>
              )}
            </div>
          )}

          <div className="summary-grid workout-metrics-grid">
            <article className="summary-card">
              <div className="summary-top">
                <span>Khối lượng mỗi buổi</span>
                <span className="summary-icon">
                  <Dumbbell size={16} />
                </span>
              </div>
              <div className="summary-value">
                {selectedProgram.avgExercisesPerSession} <small>bài / buổi</small>
              </div>
              <span className="summary-foot">
                Trung bình {selectedProgram.avgSetsPerSession} hiệp/buổi
              </span>
            </article>
            <article className="summary-card">
              <div className="summary-top">
                <span>Độ cân đối bài tập</span>
                <span className="summary-icon">
                  <Layers size={16} />
                </span>
              </div>
              <div className="summary-value">
                {selectedProgram.targetRepZonePct}% <small>đúng mục tiêu</small>
              </div>
              <span className="summary-foot">
                Bài phối hợp nhiều nhóm cơ: {selectedProgram.compoundPct}%
              </span>
            </article>
            <article className="summary-card">
              <div className="summary-top">
                <span>Các lựa chọn nổi bật</span>
              </div>
              <div className="top-candidates-list">
                {previewPlan.workoutPlan?.topCandidates.map((cand, idx) => (
                  <button
                    type="button"
                    key={cand.programRef}
                    className={`candidate-pill ${
                      cand.programRef === selectedProgram.programRef ? 'active' : ''
                    }`}
                    onClick={() => handleSelectCandidate(cand)}
                  >
                    <span>
                      #{idx + 1} {cand.name}
                    </span>
                    <b>{cand.estimatedMinutes}p</b>
                  </button>
                ))}
              </div>
            </article>
          </div>

          <div className="day-tabs" role="tablist" aria-label="Chọn buổi trong tuần">
            {sessions.map((s, i) => (
              <button
                type="button"
                key={s.sessionKey}
                role="tab"
                aria-selected={activeSessionIdx === i}
                className={`day-tab ${activeSessionIdx === i ? 'active' : ''}`}
                onClick={() => setActiveSessionIdx(i)}
              >
                {s.dayLabel}: {s.name}
              </button>
            ))}
          </div>

          {activeSession && (
            <article className="workout-detail">
              <div className="workout-overview">
                {activeSession.image && (
                  <div className="workout-overview-cover">
                    <img src={activeSession.image} alt={activeSession.name} />
                  </div>
                )}
                <span className="workout-date">
                  Tuần {weekIndex}, {activeSession.dayLabel}
                </span>
                <h3>{activeSession.name}</h3>
                <p>Thời lượng dự kiến: khoảng {activeSession.estimatedDurationMinutes} phút</p>
                <span className="workout-tag">{selectedProgram.equipment}</span>
              </div>

              <div className="workout-list">
                {activeSession.exercises.map((ex, i) => (
                  <div className="workout-row" key={ex.exerciseKey}>
                    <span className="exercise-number">0{i + 1}</span>
                    <div className="workout-name">
                      <b>{ex.name}</b>
                      <small>
                        <span>{ex.sets} hiệp</span>
                        <span>{ex.repsText}</span>
                        <span>{ex.intensityNote}</span>
                      </small>
                    </div>
                    <div className="workout-row-actions">
                      <span className="rest-time">Nghỉ {ex.restSeconds}s</span>
                      <button
                        type="button"
                        className="ex-swap-btn"
                        onClick={() => handleOpenExerciseSwap(ex)}
                      >
                        <RefreshCw size={12} /> Đổi bài tương đương
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          )}
        </section>
      )}

      {swapExTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="swap-ex-title"
          onClick={() => setSwapExTarget(null)}
        >
          <div className="modal-card swap-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Đóng bảng chọn bài tập"
              onClick={() => setSwapExTarget(null)}
            >
              <X size={18} />
            </button>

            <div className="swap-modal-head">
              <span className="food-tag">{selectedProgram?.equipment}</span>
              <h2 id="swap-ex-title">Đổi bài tập tương đương</h2>
              <p>
                Đang thay thế: <b>{swapExTarget.name}</b> ({swapExTarget.sets} hiệp ×{' '}
                {swapExTarget.repsText})
              </p>
            </div>

            {swapExLoading ? (
              <div className="swap-loading">
                <Loader2 size={20} className="spin" /> Đang tìm bài tập cùng nhóm cơ và dụng cụ...
              </div>
            ) : swapExOptions.length > 0 ? (
              <div className="swap-options-list">
                {swapExOptions.map((opt) => (
                  <article key={opt.sourceExerciseRef} className="swap-option-card ex-opt">
                    <div className="swap-opt-body">
                      <div className="swap-opt-top">
                        <b>{opt.name}</b>
                        <span className="swap-fit-pill pass">Phù hợp {opt.similarityPct}%</span>
                      </div>
                      <div className="swap-opt-macros">
                        <span>Nhóm cơ: {opt.muscle}</span>
                        <span>
                          {opt.sets} hiệp × {opt.repsText}
                        </span>
                        <span>Nghỉ {opt.restSeconds}s</span>
                      </div>
                      <p className="swap-opt-reason">{opt.fitReason}</p>
                    </div>
                    <button
                      type="button"
                      className="btn-pill btn-forest btn-sm"
                      onClick={() => handlePickExercise(opt)}
                    >
                      Chọn bài này
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="swap-empty">
                <p>Chưa tìm thấy bài tập thay thế khác phù hợp với dụng cụ hiện tại.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {confirmOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmOpen(false)}
        >
          <div className="modal-card confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Áp dụng lịch tập tuần mới?</h2>
            <p>
              Áp dụng <b>{selectedProgram?.name}</b> sẽ chuyển lịch cũ (
              {currentApplied?.workoutPlan?.selectedProgram.name}) sang trạng thái <b>Đã thay thế</b>{' '}
              và giữ nguyên các buổi tập đã ghi nhật ký.
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn-pill btn-outline"
                onClick={() => setConfirmOpen(false)}
              >
                Hủy
              </button>
              <button type="button" className="btn-pill btn-forest" onClick={handleApply}>
                Xác nhận áp dụng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function WorkoutRecommend() {
  const { login } = useOutletContext<{ login: () => void }>();
  const token = session()?.token;
  if (token) {
    return <RemoteWorkoutPlanner token={token} />;
  }
  return <GuestSmartWorkoutPlanner login={login} />;
}
