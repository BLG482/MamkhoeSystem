import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { CalendarDays, Dumbbell, Sparkles } from 'lucide-react';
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
import { gear, localDay, programPosition, WeekView, workoutGoals as remoteGoals } from '../components/WorkoutWeek';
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
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const continueId = Number(params.get('continue'));
  const newProgram = params.get('new') === '1';
  const editSettings = params.get('settings') === '1';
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
          setShowWeek(!newProgram && !editSettings && existing.plan_id !== continueId);
        }
        if (w) {
          const saved = Object.fromEntries(
            Object.keys(initialWorkout).map((k) => [k, w[k as keyof Workout]])
          ) as Workout;
          setSettings(saved);
        }
      })
      .catch((err) => {
        if (live) setError(err.message);
      });
    return () => {
      live = false;
    };
  }, [token, retry, newProgram, editSettings, continueId]);

  const continuing = !editSettings && !newProgram && plan && plan.status === 'applied' && plan.plan_id === continueId
    && !programPosition(plan).last ? plan : undefined;
  const nextStart = new Date((continuing?.period_end || localDay()) + 'T12:00:00');
  if (continuing) nextStart.setDate(nextStart.getDate() + 1);
  const startDate = localDay(nextStart) < localDay() ? localDay() : localDay(nextStart);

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
    if (!editSettings && ageAt(bundle.profile.date_of_birth, start) < 19) {
      setError('Tính năng lịch tập dành cho người từ đủ 19 tuổi.');
      return;
    }
    setError('');
    setPending(true);
    try {
      const checkSession = () => {
        if (session()?.token !== token) throw new Error('Phiên làm việc đã thay đổi.');
      };
      checkSession();
      if (editSettings) {
        await api('/workout/profile', 'PUT', settings);
        checkSession();
        navigate(continueId ? '/de-xuat/tap-luyen?continue=' + continueId : '/ho-so#workout-profile');
        return;
      }
      const result = await api<{ plan: Week | null; error_message?: string }>(
        '/recommendations/workout',
        'POST',
        {
          client_request_key: crypto.randomUUID(),
          period_start: start,
          ...(continuing
            ? { continue_from_plan_id: continuing.plan_id }
            : { program: { goal: value('goal'), weeks: Number(value('weeks')), settings } }),
          fatigue: Number(value('fatigue') || 3),
        },
      );
      checkSession();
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
        <h1>{showWeek ? 'Lịch tập của bạn' : editSettings ? 'Hồ sơ tập luyện' : continuing ? 'Tiếp tục tuần sau' : 'Thiết lập chương trình'}</h1>
        {showWeek ? (
          <Link className="btn-pill btn-forest-soft btn-sm" to={plan?.status === 'preview'
            ? '/ke-hoach' : '/de-xuat/tap-luyen?new=1'}>
            {plan?.status === 'preview' ? 'Lịch đã lưu' : 'Chương trình mới'}
          </Link>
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
            {continuing ? (
              <div className="mk-program">
                <div className="mk-program-line">
                  <strong>{remoteGoals[activeRemoteGoal(bundle)] || 'Tập luyện'}</strong>
                  <span>Tuần {programPosition(continuing).week + 1}/{programPosition(continuing).weeks}</span>
                </div>
                <p>{settings.days_per_week} buổi/tuần · Tối đa {settings.minutes_per_session} phút/buổi</p>
                <p>Giữ nguyên mục tiêu, dụng cụ và các giới hạn trong hồ sơ. Lịch mới sẽ dùng phản hồi bạn đã lưu.</p>
                <Link to={'/de-xuat/tap-luyen?settings=1&continue=' + continueId}>Sửa thiết lập tập luyện</Link>
              </div>
            ) : (
            <div className="mk-profile-line">
              <span>
                Hồ sơ hiện tại · {last?.height} cm · {last?.weight} kg
              </span>
              <Link to={profileLink}>Sửa hồ sơ</Link>
            </div>
            )}
            <fieldset disabled={pending}>
              <legend>{continuing ? 'Tuần tiếp theo' : 'Hồ sơ tập luyện'}</legend>
              {!continuing && <p className="muted-line">{editSettings
                ? 'Thay đổi này dùng cho lần tạo lịch kế tiếp. Lịch đang tập vẫn được giữ nguyên.'
                : 'Chỉ cần thiết lập một lần. Áp dụng lịch này sẽ bắt đầu từ tuần 1.'}</p>}
              <div className="request-grid">
                {!continuing && !editSettings && <>
                <label>
                  Mục tiêu
                  <select name="goal" required defaultValue={activeRemoteGoal(bundle) || ''}>
                    <option value="">Chọn mục tiêu</option>
                    {renderSelectOptions(remoteGoals)}
                  </select>
                </label>
                <label>
                  Thời lượng chương trình
                  <select name="weeks" defaultValue="8">
                    {[4, 8, 12].map((n) => <option key={n} value={n}>{n} tuần</option>)}
                  </select>
                </label>
                </>}
                {!continuing && <>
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
                </>}
                {!editSettings && <>
                <label>
                  Ngày bắt đầu
                  <input name="start" type="date" required min={startDate} defaultValue={startDate} />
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
                </>}
              </div>
              {!continuing && (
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
                  onClick={() => navigate('/de-xuat/tap-luyen')}
                >
                  Xem lịch
                </button>
              )}
              <button type="submit" disabled={pending} className="btn-pill btn-forest">
                <Sparkles size={17} />
                {editSettings ? pending ? 'Đang lưu…' : 'Lưu hồ sơ tập luyện'
                  : pending ? 'Đang ghép lịch…' : continuing ? 'Xem trước tuần tiếp theo' : 'Xem trước tuần 1'}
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
              if (next.status !== plan.status) {
                if (next.status === 'stopped') navigate('/ke-hoach?tab=history');
                else if (continueId || newProgram) navigate('/de-xuat/tap-luyen', { replace: true });
                else setRetry((value) => value + 1);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

export function WorkoutRecommend() {
  const [params] = useSearchParams();
  const { login } = useOutletContext<{ login: () => void }>();
  const auth = session();

  if (auth?.token) {
    return <RemoteWorkoutPlanner key={params.toString()} token={auth.token} />;
  }

  return (
    <div className="container page-section">
      <div className="empty-filter-box">
        <Dumbbell size={36} className="admin-shield-icon" />
        <h2>Đăng nhập để tạo lịch tập cá nhân hóa</h2>
        <p>
          Lịch tập theo tuần được xây dựng dựa trên hồ sơ thể trạng, dụng cụ sẵn có, vùng chấn thương và lịch sử đánh giá bài tập của riêng bạn.
        </p>
        <div className="cta-band-actions">
          <button type="button" className="btn-pill btn-forest" onClick={login}>
            Đăng nhập
          </button>
          <Link to="/dang-ky?redirect=/de-xuat/tap-luyen" className="btn-pill btn-outline">
            Tạo tài khoản
          </Link>
        </div>
      </div>
    </div>
  );
}
