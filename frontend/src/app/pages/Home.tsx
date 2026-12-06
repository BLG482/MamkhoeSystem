import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Dumbbell,
  Layers,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  getAppliedPlan,
  readFoodLogs,
  readProfile,
} from '../../data/appStore';
import { sampleReportNutritionPlan } from '../../data/nutritionEngine';
import { boostcampPrograms } from '../../data/programs';
import type { FoodLogRecord, PlanRecord, PlannedMeal, UserProfile } from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';

const steps = [
  {
    n: '01',
    icon: <UserCheck size={20} />,
    title: 'Hồ sơ & Mục tiêu tách biệt',
    text: 'Lưu tuổi, giới tính công thức, số đo, mức hoạt động và xác nhận phạm vi sức khỏe; quản lý riêng mục tiêu dinh dưỡng & tập luyện.',
  },
  {
    n: '02',
    icon: <Sparkles size={20} />,
    title: 'Bản xem trước LightGBM + Kiểm tra',
    text: 'Mô hình chấm điểm ghép thực đơn ngày & xếp hạng chương trình Boostcamp theo 42 đặc trưng, kiểm tra ràng buộc trước khi hiển thị.',
  },
  {
    n: '03',
    icon: <ClipboardCheck size={20} />,
    title: 'Áp dụng Snapshot & Ghi nhật ký',
    text: 'Xác nhận áp dụng tạo bản chụp bất biến; nhật ký ăn uống và từng hiệp tập được ghi riêng, không tự suy từ kế hoạch.',
  },
];

const faqs = [
  [
    'Vì sao Bản xem trước, Kế hoạch đã áp dụng và Nhật ký lại tách riêng?',
    'Để tránh ghi đè lịch sử khi hồ sơ thay đổi và không coi việc bấm áp dụng kế hoạch là bằng chứng bạn đã ăn hoặc đã tập ngoài thực tế.',
  ],
  [
    'Hệ thống xử lý thế nào khi món tự khai thiếu thông tin dinh dưỡng hoặc chưa có mức tạ?',
    'Giá trị chưa xác định được lưu là NULL và cảnh báo rõ ràng (ví dụ cận dưới chất xơ đã xác minh), tuyệt đối không gán nhầm thành 0.',
  ],
  [
    'Phạm vi hỗ trợ của hệ thống gồm những đối tượng nào?',
    'Hệ thống hướng tới người trưởng thành khỏe mạnh (≥ 18 tuổi). Không chẩn đoán bệnh, không thay thế tư vấn bác sĩ hoặc phác đồ điều trị.',
  ],
];

export function Home() {
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const [appliedNutrition, setAppliedNutrition] = useState<PlanRecord | undefined>(() =>
    getAppliedPlan('nutrition')
  );
  const [appliedWorkout, setAppliedWorkout] = useState<PlanRecord | undefined>(() =>
    getAppliedPlan('workout')
  );
  const [foodLogs, setFoodLogs] = useState<FoodLogRecord[]>(() => readFoodLogs());
  const [selectedMeal, setSelectedMeal] = useState<PlannedMeal | null>(null);

  useEffect(() => {
    const sync = () => {
      setProfile(readProfile());
      setAppliedNutrition(getAppliedPlan('nutrition'));
      setAppliedWorkout(getAppliedPlan('workout'));
      setFoodLogs(readFoodLogs());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const activeNutritionData = appliedNutrition?.nutritionPlan;
  const displayPlan = activeNutritionData || sampleReportNutritionPlan;
  const heroWorkoutProgram = appliedWorkout?.workoutPlan?.selectedProgram || boostcampPrograms[0];

  const getMealLogStatus = (mealKey: string): { label: string; tone: 'default' | 'logged' | 'skipped' | 'preview' } => {
    if (!activeNutritionData) {
      return { label: 'Minh họa', tone: 'preview' };
    }
    const log = foodLogs.find((l) => l.date === today && l.plannedMealKey === mealKey);
    if (!log) return { label: 'Chưa ghi', tone: 'default' };
    return log.result === 'skipped'
      ? { label: 'Đã bỏ qua', tone: 'skipped' }
      : { label: 'Đã ăn', tone: 'logged' };
  };

  return (
    <div className="home-page">
      <section className="hero-banner" aria-label="Hệ thống đề xuất thực đơn và lịch tập">
        <div className="hero-banner-bg" aria-hidden="true" />
        <div className="hero-banner-overlay" aria-hidden="true" />

        <div className="container hero-banner-inner">
          <div className="hero-banner-copy">
            <span className="hero-pill-tag">HỆ THỐNG ĐỀ XUẤT THÔNG MINH · LIGHTGBM</span>
            <h1>
              Thực đơn & lịch tập
              <br />
              chuẩn theo hồ sơ bạn
            </h1>
            <p>
              Kết hợp mô hình LightGBM cùng bộ kiểm tra ràng buộc toàn ngày & chương trình tập Boostcamp, tách bạch giữa bản xem trước, kế hoạch áp dụng và nhật ký thực tế.
            </p>
            <div className="hero-cta-group">
              <Link to="/de-xuat/dinh-duong" className="btn-pill btn-coral hero-cta-btn">
                ĐỀ XUẤT THỰC ĐƠN NGÀY
              </Link>
              <Link to="/de-xuat/tap-luyen" className="btn-pill btn-hero-ghost">
                ĐỀ XUẤT LỊCH TẬP TUẦN
              </Link>
            </div>
          </div>

          <div className="hero-status-bar">
            <div className="hero-status-items">
              <div>
                <small>HỒ SƠ CÁ NHÂN</small>
                <b>
                  {profile.age} tuổi · {profile.heightCm} cm · {profile.weightKg} kg
                </b>
              </div>
              <div>
                <small>THỰC ĐƠN ĐANG ÁP DỤNG</small>
                <b>
                  {activeNutritionData
                    ? `${activeNutritionData.totalKcal} kcal (${activeNutritionData.meals.length} bữa)`
                    : 'Chưa áp dụng kế hoạch'}
                </b>
              </div>
              <div>
                <small>LỊCH TẬP ĐANG ÁP DỤNG</small>
                <b>
                  {appliedWorkout?.workoutPlan
                    ? `${appliedWorkout.workoutPlan.selectedProgram.name}`
                    : 'Chưa áp dụng lịch tập'}
                </b>
              </div>
            </div>
            <Link to={activeNutritionData || appliedWorkout ? '/ke-hoach' : '/ho-so'} className="btn-pill btn-teal">
              {activeNutritionData || appliedWorkout ? 'MỞ KẾ HOẠCH' : 'THIẾT LẬP HỒ SƠ'}
            </Link>
          </div>
        </div>
      </section>

      <section className="container home-section">
        <div className="section-head-row">
          <div>
            <span className="eyebrow-tag">
              {activeNutritionData ? 'KẾ HOẠCH DINH DƯỠNG ĐANG ÁP DỤNG' : 'MINH HỌA ĐẦU RA THỰC ĐƠN NGÀY (MỤC 5.4.3)'}
            </span>
            <h2>
              {activeNutritionData ? 'Thực đơn hôm nay của bạn' : 'Thực đơn mẫu qua bộ kiểm tra toàn ngày'}
            </h2>
          </div>
          <Link
            to={activeNutritionData ? '/nhat-ky/an-uong' : '/de-xuat/dinh-duong'}
            className="section-more-link"
          >
            {activeNutritionData ? 'GHI NHẬT KÝ ĂN UỐNG' : 'ĐỀ XUẤT THỰC ĐƠN CỦA BẠN'} <ArrowRight size={14} />
          </Link>
        </div>

        <div className="meals-grid-4">
          {displayPlan.meals.slice(0, 3).map((meal) => {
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
              <span className="food-tag">
                {activeNutritionData ? 'KIỂM TRA TOÀN NGÀY' : 'BẢN MINH HỌA · CHƯA ÁP DỤNG'}
              </span>
              <CheckCircle2 size={18} className="target-check-icon" />
            </div>
            <h3>Tổng dinh dưỡng ngày</h3>
            <div className="target-rows">
              <div>
                <span>Năng lượng</span>
                <b>{displayPlan.totalKcal} kcal</b>
                <small>
                  Mục tiêu: {displayPlan.targets.kcalMin}–{displayPlan.targets.kcalMax}
                </small>
              </div>
              <div>
                <span>Chất đạm</span>
                <b>{displayPlan.totalProtein} g</b>
                <small>
                  Mục tiêu: {displayPlan.targets.proteinMin}–{displayPlan.targets.proteinMax} g
                </small>
              </div>
              <div>
                <span>Tinh bột / Béo</span>
                <b>
                  {displayPlan.totalCarbs}g / {displayPlan.totalFat}g
                </b>
                <small>
                  Natri: {displayPlan.totalSodiumMg} / {displayPlan.targets.sodiumMaxMg} mg
                </small>
              </div>
              <div>
                <span>Cận dưới chất xơ</span>
                <b>{displayPlan.totalFiberVerifiedMinG} g</b>
                <small>
                  {displayPlan.allFiberKnown ? 'Đầy đủ dữ liệu' : 'Có phần chưa rõ (NULL)'}
                </small>
              </div>
            </div>
            <Link to="/de-xuat/dinh-duong" className="btn-pill btn-teal btn-sm target-card-btn">
              TẠO ĐỀ XUẤT MỚI
            </Link>
          </article>
        </div>
      </section>

      <section className="steps-band">
        <div className="container">
          <div className="section-head-row">
            <div>
              <span className="eyebrow-tag">KIẾN TRÚC NGHIỆP VỤ CHƯƠNG 3</span>
              <h2>Quy trình tách bạch bản xem trước, kế hoạch & thực tế</h2>
            </div>
            <Link to="/ho-so" className="section-more-link">
              CẬP NHẬT HỒ SƠ <ArrowRight size={14} />
            </Link>
          </div>

          <div className="steps-grid-3">
            {steps.map((step) => (
              <article key={step.n} className="step-card">
                <div className="step-card-top">
                  <span className="step-num">{step.n}</span>
                  <span className="step-icon-badge">{step.icon}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="container home-section">
        <div className="section-head-row">
          <div>
            <span className="eyebrow-tag">
              {appliedWorkout ? 'LỊCH TẬP ĐANG ÁP DỤNG' : 'MINH HỌA ĐẦU RA BÀI TẬP (MỤC 5.3 · BOOSTCAMP)'}
            </span>
            <h2>
              {heroWorkoutProgram.name} ({heroWorkoutProgram.daysPerWeek} buổi/tuần)
            </h2>
          </div>
          <Link to="/de-xuat/tap-luyen" className="section-more-link">
            XẾP HẠNG CHƯƠNG TRÌNH <ArrowRight size={14} />
          </Link>
        </div>

        <div className="workout-preview-meta">
          <span>
            <Dumbbell size={14} /> {heroWorkoutProgram.equipment} · {heroWorkoutProgram.avgExercisesPerSession} bài/buổi
          </span>
          <span>
            <Layers size={14} /> {heroWorkoutProgram.avgSetsPerSession} hiệp/buổi · ~{heroWorkoutProgram.estimatedMinutes} phút
          </span>
          <span>Độ tinh khiết dụng cụ: {heroWorkoutProgram.equipmentPurityPct}% · Bài đa khớp: {heroWorkoutProgram.compoundPct}%</span>
        </div>

        <div className="steps-grid-3">
          {heroWorkoutProgram.sessions.slice(0, 3).map((session, idx) => {
            const coverImg =
              session.image ||
              ['/images/workout-push.svg', '/images/workout-pull.svg', '/images/workout-legs.svg'][idx % 3];
            return (
            <article key={session.sessionKey} className="step-card session-preview-card">
              <div className="session-card-cover">
                <img src={coverImg} alt={session.name} loading="lazy" />
              </div>
              <div className="step-card-top">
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

      <section className="container faq-block">
        <div className="faq-grid">
          <div className="faq-left">
            <span className="eyebrow-tag">NGUYÊN TẮC HỆ THỐNG</span>
            <h2>Lưu ý về dữ liệu và phạm vi hỗ trợ</h2>
            <p>
              Thiết kế tuân thủ chặt chẽ các ràng buộc toàn vẹn từ cơ sở dữ liệu 17 bảng và quy trình kiểm chứng của hai bộ xử lý thông minh.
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
          <span className="hero-pill-tag">SẴN SÀNG THỬ NGHIỆM</span>
          <h2>Bắt đầu từ hồ sơ cá nhân của bạn</h2>
          <p>Thiết lập thông số cơ thể, mục tiêu dinh dưỡng – tập luyện và nhận bản xem trước được kiểm tra ràng buộc.</p>
          <div className="cta-band-actions">
            <Link to="/ho-so" className="btn-pill btn-coral">
              THIẾT LẬP HỒ SƠ & MỤC TIÊU
            </Link>
            <Link to="/ke-hoach" className="btn-pill btn-hero-ghost">
              XEM KẾ HOẠCH CỦA TÔI
            </Link>
          </div>
        </div>
      </section>

      <MealDetailModal
        meal={selectedMeal}
        isApplied={Boolean(activeNutritionData)}
        onClose={() => setSelectedMeal(null)}
      />
    </div>
  );
}
