import { Today } from './Today';
import { useWorkout } from '../useWorkout';
import { useNutrition } from '../useNutrition';
import {
  api,
  getFoodLogs,
  getWorkoutLogs,
  session,
  type Bundle,
  type RemoteFoodLog,
  type RemoteFoodLogsResponse,
  type RemoteWorkoutLog,
} from '../../api/health';
import { ageAt, latest, today as getLocalToday } from '../../api/profile';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, ChevronDown, Compass, Dumbbell, Layers, Sparkles } from 'lucide-react';
import {
  fetchSmartInsights,
  normalizeNutritionGoalType,
  type SmartInsightsResponse,
} from '../../data/intelligenceApi';
import { computeWeeklyReadiness } from '../../data/weeklyReadiness';
import { sampleReportNutritionPlan } from '../../data/nutritionEngine';
import { boostcampPrograms } from '../../data/programs';
import type { PlannedMeal } from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';
import { WeeklyScoreCard } from '../components/WeeklyScoreCard';

const steps = [
  {
    n: '01',
    title: 'Thiết lập hồ sơ và mục tiêu riêng',
    text: 'Nhập tuổi, chiều cao, cân nặng, mức vận động và xác nhận tình trạng sức khỏe. Mục tiêu ăn uống và tập luyện được quản lý tách biệt.',
  },
  {
    n: '02',
    title: 'Xem trước gợi ý phù hợp với thói quen',
    text: 'Hệ thống cân đối năng lượng cả ngày, lọc lịch tập theo dụng cụ sẵn có và giải thích rõ vì sao đề xuất đó phù hợp với bạn.',
  },
  {
    n: '03',
    title: 'Áp dụng kế hoạch và ghi nhật ký thực tế',
    text: 'Khi bạn xác nhận áp dụng, kế hoạch được lưu cố định để theo dõi. Bữa ăn và buổi tập thực tế luôn do bạn tự ghi nhận, không tự đánh dấu thay.',
  },
];

const faqs = [
  [
    'Vì sao bản xem trước, kế hoạch đang áp dụng và nhật ký lại tách riêng?',
    'Để tránh ghi đè lịch sử khi hồ sơ thay đổi, đồng thời đảm bảo bạn chủ động theo dõi những gì mình thực sự đã ăn và đã tập mỗi ngày.',
  ],
  [
    'Hệ thống xử lý thế nào khi món ăn thiếu thông tin dinh dưỡng hoặc chưa ghi mức tạ?',
    'Những mục chưa có số liệu sẽ được ghi là chưa có thông tin và hiển thị lưu ý rõ ràng, tuyệt đối không tự tính nhầm thành 0.',
  ],
  [
    'Hệ thống có tự điều chỉnh gợi ý theo thói quen của tôi không?',
    'Có. Khi bạn cập nhật cân nặng, nhật ký ăn uống, buổi tập và gửi nhận xét, các lần đề xuất sau sẽ tinh chỉnh nhẹ năng lượng và ưu tiên lựa chọn dễ duy trì hơn.',
  ],
  [
    'Phạm vi hỗ trợ của hệ thống gồm những đối tượng nào?',
    'Mầm Khỏe hướng tới người trưởng thành khỏe mạnh từ 19 tuổi trở lên. Hệ thống không chẩn đoán bệnh và không thay thế tư vấn bác sĩ hay chuyên gia dinh dưỡng.',
  ],
];

const clampPct = (value: number, target: number) =>
  target > 0 ? Math.min(100, Math.max(4, Math.round((value / target) * 100))) : 0;

function formatViDate(isoDate: string): string {
  const clean = String(isoDate || '').slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function Home() {
  const isSignedIn = Boolean(session()?.token);
  const { current: remoteWorkout, error: workoutError, loading: loadingWorkout } = useWorkout();
  const { current: remoteNutrition, periodStart: nutritionPeriodStart, error: foodError, loading: loadingMeals } = useNutrition();
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const today = getLocalToday();
  const [daily, setDaily] = useState<{ date: string; data: RemoteFoodLogsResponse | null }>();
  const [revision, refresh] = useState(0);
  const [foodLogs, setFoodLogs] = useState<RemoteFoodLog[]>([]);
  const [otherDay, setMealDay] = useState<{
    date: string;
    logs: RemoteFoodLog[] | null;
  } | null>(null);
  const [workoutLogs, setWorkoutLogs] = useState<RemoteWorkoutLog[]>([]);
  const [selectedMeal, setSelectedMeal] = useState<PlannedMeal | null>(null);
  const [insights, setInsights] = useState<SmartInsightsResponse | null>(null);
  const [showAllMeals, setShowAllMeals] = useState(false);

  useEffect(() => {
    let live = true;
    if (!isSignedIn) {
      setBundle(null);
      setFoodLogs([]);
      setWorkoutLogs([]);
      setInsights(null);
      return;
    }
    Promise.all([api<Bundle>('/profile'), getFoodLogs(), getWorkoutLogs()])
      .then(([profileBundle, foodRes, workRes]) => {
        if (!live) return;
        setBundle(profileBundle);
        setFoodLogs(foodRes.logs);
        setWorkoutLogs(workRes);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [isSignedIn, revision, today]);

  useEffect(() => {
    if (!isSignedIn) return;
    let live = true;
    getFoodLogs(today).then((data) => {
      if (live) setDaily({ date: today, data });
    }).catch(() => {
      if (live) setDaily({ date: today, data: null });
    });
    return () => { live = false; };
  }, [isSignedIn, today, revision]);

  const latestMeas = bundle ? latest(bundle) : { height: 0, weight: 0, confirmed: false };
  const activeGoal = bundle?.goals.find((g) => g.domain === 'nutrition' && g.status === 'active');
  const activeGoalType = normalizeNutritionGoalType(activeGoal?.goal_type);
  const readiness = useMemo(
    () =>
      isSignedIn && bundle
        ? computeWeeklyReadiness({
            foodLogs,
            workoutLogs,
            measurements: bundle.measurements,
            nutritionPlan: remoteNutrition,
            workoutTargetPerWeek: remoteWorkout?.daysPerWeek || 3,
            goalType: activeGoalType,
            weightKg: latestMeas.weight ? Number(latestMeas.weight) : null,
            todayStr: today,
          })
        : null,
    [
      isSignedIn,
      bundle,
      foodLogs,
      workoutLogs,
      remoteNutrition,
      remoteWorkout?.daysPerWeek,
      activeGoalType,
      latestMeas.weight,
      today,
    ]
  );
  const remoteProfile = bundle?.profile
    ? {
        age: ageAt(bundle.profile.date_of_birth, today),
        heightCm: latestMeas.height ? Number(latestMeas.height) : null,
        weightKg: latestMeas.weight ? Number(latestMeas.weight) : null,
      }
    : null;

  useEffect(() => {
    if (!isSignedIn || !bundle?.profile) {
      setInsights(null);
      return;
    }
    let active = true;
    const activeGoal = bundle.goals.find((g) => g.domain === 'nutrition' && g.status === 'active');
    const goalType = normalizeNutritionGoalType(activeGoal?.goal_type);
    const weightKg = latestMeas.weight ? Number(latestMeas.weight) : 60;
    const heightCm = latestMeas.height ? Number(latestMeas.height) : 165;
    const sexForEquation = bundle.profile.sex_for_equation === 'male' ? 'male' : 'female';
    const activityLevel = (
      ['inactive', 'low_active', 'active', 'very_active'].includes(bundle.profile.activity_level)
        ? bundle.profile.activity_level
        : 'low_active'
    ) as 'inactive' | 'low_active' | 'active' | 'very_active';

    fetchSmartInsights(goalType, {
      age: ageAt(bundle.profile.date_of_birth, today),
      sexForEquation,
      heightCm,
      weightKg,
      activityLevel,
      targetProteinMin: remoteNutrition?.targets.proteinMin ?? null,
      sodiumMaxMg: remoteNutrition?.targets.sodiumMaxMg ?? 2000,
      measurements: bundle.measurements as unknown as Record<string, unknown>[],
      foodLogs: foodLogs as unknown as Record<string, unknown>[],
      workoutLogs: workoutLogs as unknown as Record<string, unknown>[],
    }).then((res) => {
      if (active) setInsights(res);
    });
    return () => {
      active = false;
    };
  }, [
    isSignedIn,
    bundle,
    today,
    latestMeas.height,
    latestMeas.weight,
    remoteNutrition?.targets.proteinMin,
    remoteNutrition?.targets.sodiumMaxMg,
    foodLogs.length,
    workoutLogs.length,
  ]);

  const activeNutritionData = isSignedIn ? remoteNutrition : undefined;
  const displayPlan = activeNutritionData || sampleReportNutritionPlan;
  const appliedNutritionDate = activeNutritionData
    ? String(activeNutritionData.date || nutritionPeriodStart || '').slice(0, 10)
    : '';
  const isAppliedNutritionToday = Boolean(
    activeNutritionData && appliedNutritionDate && appliedNutritionDate === today
  );
  // The overview only includes the latest 100 logs. Badges need the entire plan day.
  useEffect(() => {
    setMealDay(null);
    if (!appliedNutritionDate || isAppliedNutritionToday) return;
    let active = true;
    getFoodLogs(appliedNutritionDate)
      .then(({ logs }) => {
        if (active) setMealDay({ date: appliedNutritionDate, logs });
      })
      .catch(() => {
        if (active) setMealDay({ date: appliedNutritionDate, logs: null });
      });
    return () => { active = false; };
  }, [appliedNutritionDate, isAppliedNutritionToday]);
  const mealDay = isAppliedNutritionToday && daily?.date === today
    ? { date: today, logs: daily.data?.logs ?? null }
    : otherDay;
  const extraMealsCount = Math.max(0, displayPlan.meals.length - 3);
  const visibleMeals = showAllMeals ? displayPlan.meals : displayPlan.meals.slice(0, 3);
  const heroWorkoutProgram = (isSignedIn && remoteWorkout) || boostcampPrograms[0];
  const hasAppliedWorkout = Boolean(isSignedIn && remoteWorkout);

  const getMealLogStatus = (
    mealKey: string
  ): { label: string; tone: 'default' | 'logged' | 'skipped' | 'preview' } => {
    if (!activeNutritionData) {
      return { label: 'Minh họa', tone: 'preview' };
    }
    if (!appliedNutritionDate || (mealDay?.date === appliedNutritionDate && !mealDay.logs)) {
      return { label: 'Chưa tải được nhật ký', tone: 'default' };
    }
    if (mealDay?.date !== appliedNutritionDate) {
      return { label: 'Đang tải nhật ký', tone: 'default' };
    }
    const keyShort = mealKey.slice(0, 36);
    const log = mealDay.logs?.find(
      (l) => String(l.eaten_date).slice(0, 10) === appliedNutritionDate && l.planned_meal_key === keyShort
    );
    if (!log) return { label: 'Chưa ghi', tone: 'default' };
    return log.result === 'skipped'
      ? { label: 'Đã bỏ qua', tone: 'skipped' }
      : { label: 'Đã ăn', tone: 'logged' };
  };

  const activeWarnings = (insights?.warnings || []).slice(0, 2);

  return (
    <div className="home-page">
      {isSignedIn ? (
        <Today key={today} date={today} plan={isAppliedNutritionToday ? remoteNutrition : undefined}
          workout={remoteWorkout} workoutError={workoutError} foodError={foodError}
          loadingWorkout={loadingWorkout} loadingMeals={loadingMeals}
          day={daily?.date === today ? daily.data : undefined}
          refresh={() => refresh((n) => n + 1)}
          showMeal={setSelectedMeal} />
      ) : <>
      <section className="hero-banner" aria-label="Hệ thống đề xuất thực đơn và lịch tập">
        <div className="hero-banner-bg" aria-hidden="true" />
        <div className="hero-banner-overlay" aria-hidden="true" />

        <div className="container hero-banner-inner">
          <div className="hero-banner-copy">
            <h1>
              Thực đơn và lịch tập
              <br />
              chuẩn theo hồ sơ bạn
            </h1>
            <p>
              Gợi ý bữa ăn cân đối dinh dưỡng và lịch tập phù hợp dụng cụ mỗi ngày, đồng thời lắng nghe thói quen để điều chỉnh sát với cơ thể bạn.
            </p>
            <div className="hero-cta-group">
              <Link to="/de-xuat/dinh-duong" className="btn-pill btn-citrus">
                Đề xuất thực đơn ngày
              </Link>
              <Link to="/de-xuat/tap-luyen" className="btn-pill btn-hero-ghost">
                Đề xuất lịch tập tuần
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="hero-ledger-bar" aria-label="Trạng thái hồ sơ và kế hoạch hiện tại">
        <div className="container hero-ledger-inner">
          <div className="hero-ledger-cell">
            <span>Hồ sơ hiện tại</span>
            <b>
              {!isSignedIn
                ? 'Chưa đăng nhập'
                : remoteProfile
                ? `${remoteProfile.age} tuổi, ${remoteProfile.heightCm ?? '—'} cm, ${remoteProfile.weightKg ?? '—'} kg`
                : 'Chưa thiết lập hồ sơ'}
            </b>
          </div>
          <div className="hero-ledger-cell">
            <span>Thực đơn đang áp dụng</span>
            <b>
              {!isSignedIn
                ? 'Đăng nhập để tạo thực đơn'
                : activeNutritionData
                ? `${activeNutritionData.totalKcal} kcal (${activeNutritionData.meals.length} bữa)`
                : 'Chưa áp dụng kế hoạch'}
            </b>
          </div>
          <div className="hero-ledger-cell">
            <span>Lịch tập đang áp dụng</span>
            <b>
              {!isSignedIn
                ? 'Đăng nhập để tạo lịch tập'
                : hasAppliedWorkout
                ? heroWorkoutProgram.name
                : 'Chưa áp dụng lịch tập'}
            </b>
          </div>
          <div className="hero-ledger-action">
            <Link
              to={
                !isSignedIn
                  ? '/dang-nhap'
                  : activeNutritionData || hasAppliedWorkout
                  ? '/ke-hoach'
                  : '/ho-so'
              }
              className="btn-pill btn-forest"
            >
              {!isSignedIn
                ? 'Đăng nhập ngay'
                : activeNutritionData || hasAppliedWorkout
                ? 'Mở kế hoạch'
                : 'Thiết lập hồ sơ'}
            </Link>
          </div>
        </div>
      </section>
      </>}

      <section className="container home-section">
        <div className="section-head-row">
          <div>
            <h2>
              {!activeNutritionData
                ? 'Thực đơn mẫu cân đối cả ngày'
                : isAppliedNutritionToday
                ? `Thực đơn hôm nay của bạn (${formatViDate(today)})`
                : `Thực đơn đang áp dụng (ngày ${formatViDate(appliedNutritionDate)})`}
            </h2>
            <p className="section-lead">
              {!activeNutritionData
                ? 'Minh họa cách phân bổ bữa ăn rõ ràng theo từng gram nguyên liệu. Bạn chưa áp dụng kế hoạch này.'
                : isAppliedNutritionToday
                ? 'Bấm vào từng bữa để xem định lượng thành phần và đối chiếu với tổng dinh dưỡng ngày.'
                : `Kế hoạch hiện hành áp dụng cho ngày ${formatViDate(appliedNutritionDate)} (khác hôm nay ${formatViDate(today)}). Bấm vào từng bữa để xem chi tiết.`}
            </p>
          </div>
          <Link
            to={activeNutritionData ? '/nhat-ky/an-uong' : '/de-xuat/dinh-duong'}
            className="section-more-link"
          >
            {activeNutritionData ? 'Ghi nhật ký ăn uống' : 'Tạo thực đơn của bạn'}
          </Link>
        </div>

        <div className="meals-grid-4">
          {visibleMeals.map((meal) => {
            const st = getMealLogStatus(meal.mealKey);
            return (
              <MealCard
                key={meal.mealKey}
                meal={meal}
                statusTag={st.label}
                statusTone={st.tone}
                onSelect={() => setSelectedMeal(meal)}
              />
            );
          })}

          <article className="target-summary-card">
            <div className="target-summary-head">
              <span className="target-mode-label">
                {activeNutritionData ? 'Đối chiếu toàn ngày' : 'Bản minh họa'}
              </span>
              <CheckCircle2 size={18} className="target-check-icon" />
            </div>
            <h3>
              {activeNutritionData && appliedNutritionDate && !isAppliedNutritionToday
                ? `Tổng dinh dưỡng ngày ${formatViDate(appliedNutritionDate)}`
                : 'Tổng dinh dưỡng ngày'}
            </h3>
            <div className="target-rows">
              <div className="target-row-item">
                <div className="target-row-top">
                  <span>Năng lượng</span>
                  <b>{displayPlan.totalKcal} kcal</b>
                </div>
                <div className="target-bar">
                  <i
                    style={{
                      width: `${clampPct(displayPlan.totalKcal, displayPlan.targets.kcalMax)}%`,
                    }}
                  />
                </div>
                <small>
                  Khoảng mục tiêu: {displayPlan.targets.kcalMin}–{displayPlan.targets.kcalMax} kcal
                </small>
              </div>
              <div className="target-row-item">
                <div className="target-row-top">
                  <span>Chất đạm</span>
                  <b>{displayPlan.totalProtein} g</b>
                </div>
                <div className="target-bar">
                  <i
                    style={{
                      width: `${clampPct(displayPlan.totalProtein, displayPlan.targets.proteinMax)}%`,
                    }}
                  />
                </div>
                <small>
                  Khoảng mục tiêu: {displayPlan.targets.proteinMin}–{displayPlan.targets.proteinMax} g
                </small>
              </div>
              <div className="target-row-item">
                <div className="target-row-top">
                  <span>Muối (Natri)</span>
                  <b>{displayPlan.totalSodiumMg} mg</b>
                </div>
                <div className="target-bar">
                  <i
                    style={{
                      width: `${clampPct(displayPlan.totalSodiumMg, displayPlan.targets.sodiumMaxMg)}%`,
                    }}
                  />
                </div>
                <small>Giới hạn tối đa: {displayPlan.targets.sodiumMaxMg} mg</small>
              </div>
              <div className="target-row-item">
                <div className="target-row-top">
                  <span>Chất xơ đã xác minh</span>
                  <b>{displayPlan.totalFiberVerifiedMinG} g</b>
                </div>
                <small>
                  {displayPlan.allFiberKnown
                    ? 'Đầy đủ thông tin'
                    : 'Một số nguyên liệu chưa đủ thông tin xơ'}
                </small>
              </div>
            </div>
            <Link to="/de-xuat/dinh-duong" className="btn-pill btn-citrus btn-sm target-card-btn">
              Tạo đề xuất mới
            </Link>
          </article>
        </div>

        {extraMealsCount > 0 && (
          <div className="home-meals-expand-row">
            <button
              type="button"
              className="btn-pill btn-outline btn-sm"
              aria-expanded={showAllMeals}
              onClick={() => setShowAllMeals((prev) => !prev)}
            >
              {showAllMeals
                ? 'Thu gọn danh sách bữa'
                : `Xem thêm ${extraMealsCount} bữa còn lại`}
            </button>
          </div>
        )}
      </section>

      {!isSignedIn && (
      <section className="steps-band">
        <div className="container">
          <div className="section-head-row">
            <div>
              <h2>Quy trình từ hồ sơ đến nhật ký thực tế</h2>
              <p className="section-lead">
                Ba bước đơn giản giúp kế hoạch luôn rõ ràng và dễ điều chỉnh theo nhịp sống thật của bạn.
              </p>
            </div>
            <Link to="/ho-so" className="section-more-link">
              Cập nhật hồ sơ
            </Link>
          </div>

          <div className="steps-rail">
            {steps.map((step) => (
              <article key={step.n} className="step-rail-item">
                <span className="step-num">{step.n}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      )}

      <section className="container home-section">
        <div className="section-head-row">
          <div>
            <h2>
              {heroWorkoutProgram.name} ({heroWorkoutProgram.daysPerWeek} buổi/tuần)
            </h2>
            <p className="section-lead">
              {hasAppliedWorkout
                ? 'Lịch tập tuần bạn đang áp dụng trong kế hoạch chính thức.'
                : 'Minh họa một lịch tập cân đối theo nhóm cơ và khớp hoàn toàn với dụng cụ sẵn có.'}
            </p>
          </div>
          <Link to="/de-xuat/tap-luyen" className="section-more-link">
            Chọn lịch tập của bạn
          </Link>
        </div>

        <div className="workout-meta-strip">
          {'equipment' in heroWorkoutProgram && (
            <span>
              <Dumbbell size={15} /> {heroWorkoutProgram.equipment}
            </span>
          )}
          <span>
            <Layers size={15} /> {heroWorkoutProgram.avgExercisesPerSession} bài/buổi, trung bình{' '}
            {heroWorkoutProgram.avgSetsPerSession} hiệp
          </span>
          <span>Thời lượng dự kiến: khoảng {heroWorkoutProgram.estimatedMinutes} phút/buổi</span>
          {'equipmentPurityPct' in heroWorkoutProgram && (
            <span>Độ khớp dụng cụ: {heroWorkoutProgram.equipmentPurityPct}%</span>
          )}
          {workoutError && <span role="alert">{workoutError}</span>}
        </div>

        <div className="steps-grid-3">
          {heroWorkoutProgram.sessions.slice(0, 3).map((session, idx) => {
            const coverImg =
              session.image ||
              ['/images/workout-push.svg', '/images/workout-pull.svg', '/images/workout-legs.svg'][
                idx % 3
              ];
            return (
              <article key={session.sessionKey} className="session-preview-card">
                <div className="session-card-cover">
                  <img src={coverImg} alt={session.name} loading="lazy" />
                </div>
                <div className="session-card-meta">
                  <span className="food-tag">{session.dayLabel}</span>
                  <span className="food-time">~{session.estimatedDurationMinutes} phút</span>
                </div>
                <h3>{session.name}</h3>
                <ul className="session-ex-list">
                  {session.exercises.map((ex) => (
                    <li key={ex.exerciseKey}>
                      <span>{ex.name}</span>
                      <b>
                        {ex.sets} × {ex.repsText}
                      </b>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      {isSignedIn && readiness && (
        <section className="container home-section insights-home-section">
          <div className="section-head-row">
            <div>
              <h2>Tổng quan 7 ngày gần nhất</h2>
              <p className="section-lead">
                Điểm phong độ, chuỗi ngày duy trì và hành động quan trọng nhất dựa trên dữ liệu thực tế của bạn.
              </p>
            </div>
            <Link to="/tien-do" className="section-more-link">
              Xem tiến độ và mô phỏng
            </Link>
          </div>
          <WeeklyScoreCard data={readiness} />
        </section>
      )}

      {isSignedIn && insights && (
        <section className="container home-section insights-home-section">
          <div className="section-head-row">
            <div>
              <h2>Gợi ý theo thói quen của bạn</h2>
              <p className="section-lead">
                Nhận định nhanh dựa trên hồ sơ, cân nặng và nhịp sinh hoạt 7 ngày gần đây của bạn.
              </p>
            </div>
            <Link to="/tien-do" className="section-more-link">
              Xem tiến độ và mô phỏng
            </Link>
          </div>

          <div className="insights-band-grid">
            <article className="persona-card">
              <div className="persona-card-top">
                <span className="persona-badge">
                  <Compass size={14} /> Nhóm thói quen phù hợp
                </span>
                <span className="persona-bmi">BMI {insights.persona.bmi}</span>
              </div>
              <h3>{insights.persona.label}</h3>
              <p>{insights.persona.summary}</p>
              <div className="persona-strategy-box">
                <Sparkles size={15} />
                <span>{insights.persona.strategy}</span>
              </div>
              {insights.source === 'backend' && <div className="persona-stats-row">
                <div>
                  <span>Duy trì ăn uống</span>
                  <b>{insights.adaptive.nutritionAdherencePct == null ? 'Chưa có dữ liệu' : insights.adaptive.nutritionAdherencePct + '%'}</b>
                </div>
                <div>
                  <span>Duy trì tập luyện</span>
                  <b>{insights.adaptive.workoutAdherencePct == null ? 'Chưa có dữ liệu' : insights.adaptive.workoutAdherencePct + '%'}</b>
                </div>
                <div>
                  <span>Nhóm tương đồng</span>
                  <b>{insights.persona.peerAdherencePct}% đều đặn</b>
                </div>
              </div>}
            </article>

            <div className="warning-stack">
              {activeWarnings.map((w) => (
                <article key={w.id} className={`smart-warning-card sev-${w.severity}`}>
                  <div className="smart-warning-head">
                    {w.severity === 'info' ? (
                      <CheckCircle2 size={17} />
                    ) : (
                      <AlertTriangle size={17} />
                    )}
                    <h3>{w.title}</h3>
                  </div>
                  <p>{w.message}</p>
                  <Link to={w.actionRoute} className="smart-warning-link">
                    {w.actionLabel} →
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {!isSignedIn && <>
      <section className="container faq-block">
        <div className="faq-grid">
          <div className="faq-left">
            <h2>Câu hỏi thường gặp</h2>
            <p>
              Những nguyên tắc giúp gợi ý dinh dưỡng và lịch tập luôn minh bạch, an toàn và sát với thói quen hằng ngày.
            </p>
          </div>

          <div className="faq-items">
            {faqs.map(([q, a]) => (
              <details key={q} className="faq-row">
                <summary>
                  {q}
                  <ChevronDown size={18} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="cta-band">
        <div className="container cta-band-inner">
          <h2>Bắt đầu từ hồ sơ cá nhân của bạn</h2>
          <p>
            Thiết lập thông số cơ thể, mục tiêu dinh dưỡng và tập luyện để nhận kế hoạch phù hợp ngay hôm nay.
          </p>
          <div className="cta-band-actions">
            <Link to="/ho-so" className="btn-pill btn-citrus">
              Thiết lập hồ sơ và mục tiêu
            </Link>
            <Link to="/ke-hoach" className="btn-pill btn-hero-ghost">
              Xem kế hoạch của tôi
            </Link>
          </div>
        </div>
      </section>
      </>}

      <MealDetailModal
        meal={selectedMeal}
        isApplied={Boolean(activeNutritionData)}
        onClose={() => setSelectedMeal(null)}
      />
    </div>
  );
}
