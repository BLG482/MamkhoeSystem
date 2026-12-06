import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Activity, ArrowDownToLine, ArrowRight, ChevronDown, Clock3, Leaf, RefreshCw, Utensils } from 'lucide-react';
import { exercises } from '../../data/exercises';
import { findCatalogMeal, mealCatalog, readFavorites, toggleFavorite } from '../../data/meals';
import { createRecommendation } from '../../utils/recommendation';
import type { Meal, MealCatalogItem } from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';

export function Results() {
  const saved = localStorage.getItem('mamkhoe-profile');
  const profile = useMemo(() => {
    try {
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }, [saved]);
  const plan = useMemo(() => (profile ? createRecommendation(profile) : null), [profile]);
  const [activeDay, setActiveDay] = useState(0);
  const [mealDay, setMealDay] = useState(0);
  const [workoutSwaps, setWorkoutSwaps] = useState<Record<string, string>>({});
  const [mealSwaps, setMealSwaps] = useState<Record<string, Meal>>({});
  const [favorites, setFavorites] = useState<string[]>(() => readFavorites());
  const [selectedMeal, setSelectedMeal] = useState<MealCatalogItem | null>(null);

  useEffect(() => {
    const sync = () => setFavorites(readFavorites());
    window.addEventListener('mamkhoe:storage', sync);
    return () => window.removeEventListener('mamkhoe:storage', sync);
  }, []);

  if (!plan || !profile) {
    return (
      <section className="empty-state">
        <span className="empty-icon">
          <Leaf size={26} />
        </span>
        <span className="eyebrow-tag">CHƯA CÓ THỰC ĐƠN</span>
        <h1>Bắt đầu từ bạn nhé.</h1>
        <p>Trả lời vài câu hỏi ngắn để nhận thực đơn ăn uống và lịch tập phù hợp với mình.</p>
        <Link to="/khao-sat" className="btn-pill btn-coral">
          LẬP THỰC ĐƠN CỦA BẠN <ArrowRight size={17} />
        </Link>
      </section>
    );
  }

  const swapMeal = (key: string, current: Meal) => {
    const avoid = profile.avoid
      .split(/[,;]+/)
      .map((word: string) => word.trim().toLocaleLowerCase('vi'))
      .filter(Boolean);

    const pool = mealCatalog.filter((candidate) => {
      if (candidate.name === current.name) return false;
      if (avoid.some((word: string) => candidate.name.toLocaleLowerCase('vi').includes(word))) return false;
      if (profile.diet === 'vegan') return candidate.dietTags.includes('vegan');
      if (profile.diet === 'vegetarian') return candidate.dietTags.includes('vegetarian') || candidate.dietTags.includes('vegan');
      if (profile.diet === 'pescatarian') return !/gà|bò|thịt/i.test(candidate.name);
      return true;
    });

    const fallbackPool = pool.length > 0 ? pool : mealCatalog.filter((c) => c.name !== current.name);
    if (fallbackPool.length > 0) {
      const picked = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
      setMealSwaps((old) => ({ ...old, [key]: picked }));
    }
  };

  const workout = plan.workouts[activeDay];
  const menu = plan.menu[mealDay];
  const dailyKcal = menu.meals.reduce((total, meal, index) => {
    const activeItem = mealSwaps[`${mealDay}-${index}`] || meal.items[0];
    return total + activeItem.kcal;
  }, 0);

  return (
    <div className="results-page container page-section">
      <section className="result-heading">
        <div>
          <span className="eyebrow-tag">THỰC ĐƠN & LỊCH TẬP · TUẦN 01</span>
          <h1>Kế hoạch dinh dưỡng của bạn</h1>
          <p>
            Những gợi ý dưới đây là điểm khởi đầu theo mục tiêu của bạn. Bạn có thể bấm vào từng món để xem nguyên liệu hoặc đổi món linh hoạt.
          </p>
        </div>
        <div className="result-actions">
          <Link to="/khao-sat" className="btn-pill btn-outline">
            LÀM LẠI KHẢO SÁT
          </Link>
          <button
            type="button"
            className="btn-pill btn-teal"
            onClick={() => window.print()}
            aria-label="In hoặc lưu kế hoạch thành PDF"
          >
            <ArrowDownToLine size={16} /> TẢI KẾ HOẠCH
          </button>
        </div>
      </section>

      {plan.caution && (
        <div className="caution-banner" role="alert">
          <span>!</span>
          <div>
            <b>Hãy ưu tiên sức khỏe của bạn</b>
            <p>
              {plan.caution} Gợi ý hiện tại chỉ mang tính tổng quát, chưa điều chỉnh theo tình trạng sức khỏe cá nhân.
            </p>
          </div>
        </div>
      )}

      <section className="summary-grid" aria-label="Tóm tắt chỉ số">
        <article className="summary-card">
          <div className="summary-top">
            <span>CHỈ SỐ BMI ƯỚC TÍNH</span>
            <span className="summary-icon">
              <Activity size={17} />
            </span>
          </div>
          <div className="summary-value">
            {plan.bmi}
            <small> kg/m²</small>
          </div>
          <div className="bmi-scale">
            <span />
            <i style={{ left: `${Math.min(94, Math.max(6, (plan.bmi - 14) * 4.3))}%` }} />
          </div>
          <div className="scale-labels">
            <span>Thấp</span>
            <span>Khoảng tham khảo</span>
            <span>Cao</span>
          </div>
          <small className="summary-foot">Chỉ số ước tính, không phải chẩn đoán.</small>
        </article>

        <article className="summary-card">
          <div className="summary-top">
            <span>NĂNG LƯỢNG GỢI Ý</span>
            <span className="summary-icon">
              <Leaf size={17} />
            </span>
          </div>
          <div className="summary-value">
            {plan.calories.toLocaleString('vi-VN')}
            <small> kcal / ngày</small>
          </div>
          <p className="summary-description">Ước tính theo thể trạng và mức vận động bạn đã chọn.</p>
          <div className="summary-note">
            <span className="status-dot" /> Mức điều chỉnh an toàn, bền vững
          </div>
        </article>

        <article className="summary-card macro-card">
          <div className="summary-top">
            <span>TỶ LỆ DINH DƯỠNG GỢI Ý</span>
            <span className="summary-icon">
              <Utensils size={17} />
            </span>
          </div>
          <div className="macro-bars">
            <div className="macro-row">
              <span>Đạm</span>
              <div>
                <i style={{ width: '25%' }} />
              </div>
              <b>{plan.macros.protein}g</b>
            </div>
            <div className="macro-row">
              <span>Tinh bột</span>
              <div>
                <i style={{ width: '47%' }} />
              </div>
              <b>{plan.macros.carbs}g</b>
            </div>
            <div className="macro-row">
              <span>Chất béo</span>
              <div>
                <i style={{ width: '28%' }} />
              </div>
              <b>{plan.macros.fat}g</b>
            </div>
          </div>
          <small className="summary-foot">Tỷ lệ năng lượng xấp xỉ 25% · 47% · 28%</small>
        </article>
      </section>

      <section className="plan-section menu-section">
        <div className="content-section-heading">
          <div>
            <span className="eyebrow-tag">DINH DƯỠNG · GỢI Ý LINH HOẠT</span>
            <h2>Thực đơn gợi ý trong tuần</h2>
          </div>
          <label className="select-day" aria-label="Chọn ngày thực đơn">
            <select value={mealDay} onChange={(e) => setMealDay(Number(e.target.value))}>
              {plan.menu.map((day, i) => (
                <option key={day.day} value={i}>
                  {day.day}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>

        <div className="menu-day-line">
          <span>{menu.day}</span>
          <span>Tổng cộng khoảng {dailyKcal.toLocaleString('vi-VN')} kcal</span>
        </div>

        <div className="meals-grid-4">
          {menu.meals.map((meal, index) => {
            const key = `${mealDay}-${index}`;
            const activeItem = mealSwaps[key] || meal.items[0];
            const catalogItem = findCatalogMeal(activeItem);
            const mealId = catalogItem.id;

            return (
              <MealCard
                key={`${meal.label}-${index}`}
                meal={catalogItem}
                badgeLabel={meal.label}
                isFavorite={favorites.includes(mealId)}
                onToggleFavorite={(id) => setFavorites(toggleFavorite(id))}
                onSelect={() => setSelectedMeal(catalogItem)}
                footerAction={
                  <button
                    type="button"
                    className="meal-swap-btn"
                    onClick={() => swapMeal(key, activeItem)}
                  >
                    <RefreshCw size={13} /> Đổi món khác
                  </button>
                }
              />
            );
          })}
        </div>

        <p className="diet-note">
          <Leaf size={15} /> Điều chỉnh nguyên liệu theo dị ứng và khẩu vị của bạn. Nếu có dị ứng thực phẩm, vui lòng kiểm tra kỹ thành phần.
        </p>
      </section>

      <section className="plan-section workout-section">
        <div className="content-section-heading">
          <div>
            <span className="eyebrow-tag">VẬN ĐỘNG · {profile.sessions} BUỔI / TUẦN</span>
            <h2>Lịch tập tuần này</h2>
          </div>
          <span className="section-side-note">
            <Clock3 size={15} /> {profile.duration} phút / buổi
          </span>
        </div>

        <div className="day-tabs" role="tablist" aria-label="Chọn ngày trong tuần">
          {plan.workouts.map((day, i) => (
            <button
              type="button"
              key={day.day}
              role="tab"
              aria-selected={activeDay === i}
              className={`day-tab ${activeDay === i ? 'active' : ''}`}
              onClick={() => setActiveDay(i)}
            >
              <span>{day.day.replace('Thứ ', 'T')}</span>
              <i className={day.rest ? 'rest-dot' : 'train-dot'} />
            </button>
          ))}
        </div>

        <article className="workout-detail">
          <div className="workout-overview">
            <span className="workout-date">{workout.day.toUpperCase()}</span>
            <h3>{workout.focus}</h3>
            <p>
              {workout.rest
                ? 'Một ngày nhẹ nhàng cũng là một phần của tiến bộ.'
                : 'Thực hiện chậm rãi, nghỉ khi cần và ưu tiên kỹ thuật đúng.'}
            </p>
            <span className={`workout-tag ${workout.rest ? 'rest-tag' : ''}`}>
              {workout.rest ? 'Phục hồi' : 'Sức mạnh & thể lực'}
            </span>
          </div>

          <div className="workout-list">
            {workout.exercises.map((item, i) => (
              <div className="workout-row" key={`${workout.day}-${i}`}>
                <span className="exercise-number">0{i + 1}</span>
                <div className="workout-name">
                  <b>{workoutSwaps[`${activeDay}-${i}`] || item.name}</b>
                  <small>
                    <span>{item.sets}</span>
                    <span>{item.reps}</span>
                  </small>
                </div>
                <span className="rest-time">
                  <Clock3 size={14} /> {item.rest}
                </span>
                <button
                  type="button"
                  className="icon-button swap-button"
                  aria-label={`Đổi bài ${item.name}`}
                  title="Đổi bài tập"
                  onClick={() => {
                    const options = exercises.filter(
                      (e) =>
                        e.name !== item.name &&
                        (!profile.place || profile.place === 'home' || e.equipment !== 'Không dụng cụ')
                    );
                    setWorkoutSwaps((old) => ({
                      ...old,
                      [`${activeDay}-${i}`]:
                        options[Math.floor(Math.random() * options.length)]?.name || 'Đi bộ nhanh',
                    }));
                  }}
                >
                  <RefreshCw size={15} />
                </button>
              </div>
            ))}
          </div>
        </article>
      </section>

      <div className="result-disclaimer">
        <span>i</span>
        <p>
          <b>Một lời nhắc nhỏ:</b> Thông tin chỉ mang tính tham khảo, không thay thế tư vấn của bác sĩ hoặc chuyên gia dinh dưỡng. Công thức BMI và năng lượng là ước tính minh họa.
        </p>
      </div>

      <MealDetailModal
        meal={selectedMeal}
        isFavorite={selectedMeal ? favorites.includes(selectedMeal.id) : false}
        onToggleFavorite={(id) => setFavorites(toggleFavorite(id))}
        onClose={() => setSelectedMeal(null)}
      />
    </div>
  );
}
