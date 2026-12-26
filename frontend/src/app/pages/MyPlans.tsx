import { SavedWeeks } from '../components/WorkoutWeek';
import { SavedNutrition } from '../components/SavedNutrition';
import { session } from '../../api/health';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, ClipboardList, Dumbbell, MessageSquare, Star, StopCircle, Utensils } from 'lucide-react';
import { applyPreviewPlan, readPlans, savePlanFeedback, stopPlan } from '../../data/appStore';
import { classifyFeedbackApi } from '../../data/intelligenceApi';
import type { PlanRecord, PlannedMeal } from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';

export function MyPlans() {
  const [plans, setPlans] = useState<PlanRecord[]>(() => readPlans());
  const [tab, setTab] = useState<'applied' | 'preview' | 'history'>('applied');
  const [selectedMeal, setSelectedMeal] = useState<PlannedMeal | null>(null);
  const [stopTarget, setStopTarget] = useState<PlanRecord | null>(null);
  const [feedbackPlanId, setFeedbackPlanId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [savingFb, setSavingFb] = useState(false);
  const [fbToast, setFbToast] = useState('');

  useEffect(() => {
    const sync = () => setPlans(readPlans());
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const local = session() ? [] : plans;
  const appliedPlans = local.filter((p) => p.status === 'applied');
  const previewPlans = local.filter((p) => p.status === 'preview');
  const historyPlans = local.filter((p) => p.status === 'replaced' || p.status === 'stopped');

  const handleStopConfirm = () => {
    if (!stopTarget) return;
    setPlans(stopPlan(stopTarget.planId));
    setStopTarget(null);
  };

  const handleSaveFeedback = async (planId: string) => {
    setSavingFb(true);
    const analysis = await classifyFeedbackApi(comment, rating);
    setSavingFb(false);
    setPlans(savePlanFeedback(planId, rating, comment, analysis));
    setFeedbackPlanId(null);
    setComment('');
    setFbToast('Cảm ơn bạn! Hệ thống đã ghi nhận nhận xét để gợi ý các lần sau sát hơn với bạn.');
    window.setTimeout(() => setFbToast(''), 4500);
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Kế hoạch dinh dưỡng và lịch tập</h1>
          <p>
            Quản lý riêng các bản xem trước, kế hoạch đang áp dụng và các kế hoạch đã lưu trước đây.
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

      {fbToast && (
        <div className="feedback-toast-banner" role="status">
          <Check size={16} /> <span>{fbToast}</span>
        </div>
      )}

      <div className="filter-chips-row plan-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'applied'}
          className={`pill-filter ${tab === 'applied' ? 'active' : ''}`}
          onClick={() => setTab('applied')}
        >
          Đang áp dụng
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          className={`pill-filter ${tab === 'preview' ? 'active' : ''}`}
          onClick={() => setTab('preview')}
        >
          Bản xem trước
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          className={`pill-filter ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          Đã lưu trước đây
        </button>
      </div>

      <SavedWeeks key={tab} tab={tab}/>
      <SavedNutrition key={'nutrition-'+tab} tab={tab}/>
      {tab === 'applied' && (
        <div className="stack-col">
          {appliedPlans.length === 0 ? session() ? null : (
            <div className="empty-filter-box">
              <h2>Chưa có kế hoạch nào đang áp dụng</h2>
              <p>
                Hãy tạo bản xem trước thực đơn ngày hoặc lịch tập tuần, sau đó bấm <b>Xác nhận áp dụng</b>.
              </p>
              <div className="cta-band-actions">
                <Link to="/de-xuat/dinh-duong" className="btn-pill btn-forest btn-sm">
                  Đề xuất thực đơn
                </Link>
                <Link to="/de-xuat/tap-luyen" className="btn-pill btn-outline btn-sm">
                  Đề xuất lịch tập
                </Link>
              </div>
            </div>
          ) : (
            appliedPlans.map((plan) => (
              <section key={plan.planId} className="panel-card plan-snapshot-card">
                <div className="plan-card-header">
                  <div>
                    <span className="status-pill active">Đang áp dụng</span>
                    <h2>
                      {plan.domain === 'nutrition' ? (
                        <>
                          <Utensils size={19} /> Thực đơn {plan.periodLabel}
                        </>
                      ) : (
                        <>
                          <Dumbbell size={19} /> {plan.workoutPlan?.selectedProgram.name} ({plan.periodLabel})
                        </>
                      )}
                    </h2>
                    <small className="plan-meta-line">
                      Áp dụng lúc {plan.appliedAt ? new Date(plan.appliedAt).toLocaleString('vi-VN') : '—'}
                    </small>
                  </div>
                  <div className="plan-card-actions">
                    <Link
                      to={plan.domain === 'nutrition' ? '/nhat-ky/an-uong' : '/nhat-ky/tap-luyen'}
                      className="btn-pill btn-forest btn-sm"
                    >
                      <ClipboardList size={14} /> Ghi nhật ký
                    </Link>
                    <button
                      type="button"
                      className="btn-pill btn-outline btn-sm"
                      onClick={() => {
                        setFeedbackPlanId(feedbackPlanId === plan.planId ? null : plan.planId);
                        setRating(plan.feedback?.rating || 5);
                        setComment(plan.feedback?.comment || '');
                      }}
                    >
                      <MessageSquare size={14} /> Đánh giá
                    </button>
                    <button
                      type="button"
                      className="btn-pill btn-outline btn-sm danger-outline"
                      onClick={() => setStopTarget(plan)}
                    >
                      <StopCircle size={14} /> Dừng kế hoạch
                    </button>
                  </div>
                </div>

                {plan.nutritionPlan && (
                  <>
                    <div className="snapshot-totals-strip">
                      <span>
                        Tổng ngày: <b>{plan.nutritionPlan.totalKcal} kcal</b>
                      </span>
                      <span>
                        Đạm: <b>{plan.nutritionPlan.totalProtein}g</b>
                      </span>
                      <span>
                        Carb: <b>{plan.nutritionPlan.totalCarbs}g</b>
                      </span>
                      <span>
                        Béo: <b>{plan.nutritionPlan.totalFat}g</b>
                      </span>
                      <span>
                        Muối: <b>{plan.nutritionPlan.totalSodiumMg}mg</b>
                      </span>
                    </div>
                    <div className="meals-grid-4">
                      {plan.nutritionPlan.meals.map((meal) => (
                        <MealCard
                          key={meal.mealKey}
                          meal={meal}
                          statusTag="Đã áp dụng"
                          statusTone="default"
                          onSelect={() => setSelectedMeal(meal)}
                        />
                      ))}
                    </div>
                  </>
                )}

                {plan.workoutPlan && (
                  <div className="steps-grid-3">
                    {plan.workoutPlan.selectedProgram.sessions.map((s, idx) => {
                      const coverImg =
                        s.image ||
                        ['/images/workout-push.svg', '/images/workout-pull.svg', '/images/workout-legs.svg'][
                          idx % 3
                        ];
                      return (
                        <article key={s.sessionKey} className="session-preview-card">
                          <div className="session-card-cover">
                            <img src={coverImg} alt={s.name} loading="lazy" />
                          </div>
                          <div className="session-card-meta">
                            <span className="food-tag">{s.dayLabel}</span>
                            <span className="food-time">~{s.estimatedDurationMinutes} phút</span>
                          </div>
                          <h3>{s.name}</h3>
                          <ul className="session-ex-list">
                            {s.exercises.map((ex) => (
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
                )}

                {plan.feedback && feedbackPlanId !== plan.planId && (
                  <div className="feedback-saved-box">
                    <Star size={15} fill="currentColor" />
                    <span>
                      Nhận xét của bạn: <b>{plan.feedback.rating}/5</b>
                      {plan.feedback.comment ? ` — “${plan.feedback.comment}”` : ''}
                    </span>
                  </div>
                )}

                {feedbackPlanId === plan.planId && (
                  <div className="feedback-editor">
                    <div className="feedback-stars">
                      <span>Mức độ phù hợp:</span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          type="button"
                          key={n}
                          className={rating >= n ? 'star-btn active' : 'star-btn'}
                          aria-label={`${n} sao`}
                          onClick={() => setRating(n)}
                        >
                          <Star size={16} fill={rating >= n ? 'currentColor' : 'none'} />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Ví dụ: Thực đơn dễ ăn, buổi tập hơi dài hoặc muốn đổi món đa dạng hơn..."
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                    />
                    <div className="confirm-actions">
                      <button
                        type="button"
                        className="btn-pill btn-outline btn-sm"
                        onClick={() => setFeedbackPlanId(null)}
                      >
                        Đóng
                      </button>
                      <button
                        type="button"
                        className="btn-pill btn-forest btn-sm"
                        disabled={savingFb}
                        onClick={() => handleSaveFeedback(plan.planId)}
                      >
                        {savingFb ? 'Đang lưu...' : 'Lưu đánh giá'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            ))
          )}
        </div>
      )}

      {tab === 'preview' && (
        <div className="stack-col">
          {previewPlans.length === 0 ? session() ? null : (
            <div className="empty-filter-box">
              <h2>Không có bản xem trước nào đang chờ</h2>
              <p>Các đề xuất mới bạn tạo ở mục Đề xuất sẽ xuất hiện tại đây trước khi áp dụng.</p>
            </div>
          ) : (
            previewPlans.map((plan) => (
              <div key={plan.planId} className="panel-card history-plan-row">
                <div>
                  <span className="status-pill preview">Bản xem trước</span>
                  <h3>
                    {plan.domain === 'nutrition'
                      ? `Thực đơn ${plan.periodLabel} (${plan.nutritionPlan?.totalKcal} kcal)`
                      : `${plan.workoutPlan?.selectedProgram.name} (${plan.periodLabel})`}
                  </h3>
                  <small>Tạo lúc {new Date(plan.createdAt).toLocaleString('vi-VN')}</small>
                </div>
                <button
                  type="button"
                  className="btn-pill btn-forest btn-sm"
                  onClick={() => {
                    setPlans(applyPreviewPlan(plan.planId));
                    setTab('applied');
                  }}
                >
                  <Check size={14} /> Áp dụng bản này
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="stack-col">
          {historyPlans.length === 0 ? session() ? null : (
            <div className="empty-filter-box">
              <h2>Chưa có kế hoạch cũ nào được lưu</h2>
              <p>
                Khi bạn thay thế hoặc dừng một kế hoạch đang áp dụng, kế hoạch cũ sẽ được lưu giữ nguyên tại đây để xem lại khi cần.
              </p>
            </div>
          ) : (
            historyPlans.map((plan) => (
              <div key={plan.planId} className="panel-card history-plan-row">
                <div>
                  <span className={`status-pill ${plan.status}`}>
                    {plan.status === 'replaced' ? 'Đã thay thế' : 'Đã dừng'}
                  </span>
                  <h3>
                    {plan.domain === 'nutrition'
                      ? `Thực đơn ${plan.periodLabel} (${plan.nutritionPlan?.totalKcal} kcal)`
                      : `${plan.workoutPlan?.selectedProgram.name} (${plan.periodLabel})`}
                  </h3>
                  <small>Tạo lúc {new Date(plan.createdAt).toLocaleString('vi-VN')}</small>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {stopTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setStopTarget(null)}
        >
          <div className="modal-card confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Dừng kế hoạch đang áp dụng?</h2>
            <p>
              Kế hoạch sẽ chuyển sang trạng thái <b>Đã dừng</b> để bạn dễ tra cứu lại sau này. Các nhật ký ăn uống và tập luyện đã ghi vẫn được giữ nguyên.
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn-pill btn-outline"
                onClick={() => setStopTarget(null)}
              >
                Hủy
              </button>
              <button type="button" className="btn-pill btn-forest" onClick={handleStopConfirm}>
                Xác nhận dừng
              </button>
            </div>
          </div>
        </div>
      )}

      <MealDetailModal meal={selectedMeal} isApplied onClose={() => setSelectedMeal(null)} />
    </div>
  );
}
