import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, ClipboardList, Dumbbell, MessageSquare, Star, StopCircle, Utensils } from 'lucide-react';
import {
  applyPreviewPlan,
  readPlans,
  savePlanFeedback,
  stopPlan,
} from '../../data/appStore';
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

  useEffect(() => {
    const sync = () => setPlans(readPlans());
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const appliedPlans = plans.filter((p) => p.status === 'applied');
  const previewPlans = plans.filter((p) => p.status === 'preview');
  const historyPlans = plans.filter((p) => p.status === 'replaced' || p.status === 'stopped');

  const handleStopConfirm = () => {
    if (!stopTarget) return;
    setPlans(stopPlan(stopTarget.planId));
    setStopTarget(null);
  };

  const handleSaveFeedback = (planId: string) => {
    setPlans(savePlanFeedback(planId, rating, comment));
    setFeedbackPlanId(null);
    setComment('');
  };

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">UC-18 · UC-25 · UC-42 · QUẢN LÝ KẾ HOẠCH & PHIÊN BẢN</span>
          <h1>Kế hoạch dinh dưỡng & lịch tập của tôi</h1>
          <p>
            Phân biệt rõ Bản xem trước, Kế hoạch đang áp dụng (snapshot) và Lịch sử các phiên bản đã thay thế hoặc đã dừng.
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

      <div className="filter-chips-row plan-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'applied'}
          className={`pill-filter ${tab === 'applied' ? 'active' : ''}`}
          onClick={() => setTab('applied')}
        >
          Đang áp dụng ({appliedPlans.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          className={`pill-filter ${tab === 'preview' ? 'active' : ''}`}
          onClick={() => setTab('preview')}
        >
          Bản xem trước ({previewPlans.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          className={`pill-filter ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          Lịch sử phiên bản ({historyPlans.length})
        </button>
      </div>

      {tab === 'applied' && (
        <div className="stack-col">
          {appliedPlans.length === 0 ? (
            <div className="empty-filter-box">
              <h2>Chưa có kế hoạch nào đang áp dụng</h2>
              <p>
                Hãy tạo bản xem trước thực đơn ngày hoặc lịch tập tuần, sau đó bấm <b>Xác nhận áp dụng</b>.
              </p>
              <div className="cta-band-actions">
                <Link to="/de-xuat/dinh-duong" className="btn-pill btn-coral btn-sm">
                  ĐỀ XUẤT THỰC ĐƠN
                </Link>
                <Link to="/de-xuat/tap-luyen" className="btn-pill btn-teal btn-sm">
                  ĐỀ XUẤT LỊCH TẬP
                </Link>
              </div>
            </div>
          ) : (
            appliedPlans.map((plan) => (
              <section key={plan.planId} className="panel-card plan-snapshot-card">
                <div className="plan-card-header">
                  <div>
                    <span className="status-pill active">
                      ĐANG ÁP DỤNG · REVISION #{plan.revision}
                    </span>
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
                      Áp dụng lúc {plan.appliedAt ? new Date(plan.appliedAt).toLocaleString('vi-VN') : '—'} ·{' '}
                      <code>{plan.modelVersion}</code>
                    </small>
                  </div>
                  <div className="plan-card-actions">
                    <Link
                      to={plan.domain === 'nutrition' ? '/nhat-ky/an-uong' : '/nhat-ky/tap-luyen'}
                      className="btn-pill btn-teal btn-sm"
                    >
                      <ClipboardList size={14} /> Ghi nhật ký thực tế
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
                      <MessageSquare size={14} /> Đánh giá (UC-42)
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
                      <span>Tổng ngày: <b>{plan.nutritionPlan.totalKcal} kcal</b></span>
                      <span>Đạm: <b>{plan.nutritionPlan.totalProtein}g</b></span>
                      <span>Carb: <b>{plan.nutritionPlan.totalCarbs}g</b></span>
                      <span>Béo: <b>{plan.nutritionPlan.totalFat}g</b></span>
                      <span>Natri: <b>{plan.nutritionPlan.totalSodiumMg}mg</b></span>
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
                        ['/images/workout-push.svg', '/images/workout-pull.svg', '/images/workout-legs.svg'][idx % 3];
                      return (
                      <article key={s.sessionKey} className="step-card session-preview-card">
                        <div className="session-card-cover">
                          <img src={coverImg} alt={s.name} loading="lazy" />
                        </div>
                        <div className="step-card-top">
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
                      Đánh giá của bạn: <b>{plan.feedback.rating}/5</b>
                      {plan.feedback.comment ? ` — “${plan.feedback.comment}”` : ''}
                    </span>
                  </div>
                )}

                {feedbackPlanId === plan.planId && (
                  <div className="feedback-editor">
                    <div className="feedback-stars">
                      <span>Điểm cảm nhận:</span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          type="button"
                          key={n}
                          className={rating >= n ? 'star-btn active' : 'star-btn'}
                          onClick={() => setRating(n)}
                        >
                          <Star size={16} fill={rating >= n ? 'currentColor' : 'none'} />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Nhận xét mức độ phù hợp (phục vụ đánh giá hệ thống, không tự sửa mô hình)..."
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
                        className="btn-pill btn-teal btn-sm"
                        onClick={() => handleSaveFeedback(plan.planId)}
                      >
                        Lưu phản hồi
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
          {previewPlans.length === 0 ? (
            <div className="empty-filter-box">
              <h2>Không có bản xem trước nào đang chờ</h2>
              <p>Các đề xuất mới bạn tạo ở mục Đề xuất sẽ xuất hiện tại đây trước khi áp dụng.</p>
            </div>
          ) : (
            previewPlans.map((plan) => (
              <div key={plan.planId} className="panel-card history-plan-row">
                <div>
                  <span className="status-pill preview">BẢN XEM TRƯỚC · REVISION #{plan.revision}</span>
                  <h3>
                    {plan.domain === 'nutrition'
                      ? `Thực đơn ${plan.periodLabel} (${plan.nutritionPlan?.totalKcal} kcal)`
                      : `${plan.workoutPlan?.selectedProgram.name} (${plan.periodLabel})`}
                  </h3>
                  <small>Tạo lúc {new Date(plan.createdAt).toLocaleString('vi-VN')}</small>
                </div>
                <button
                  type="button"
                  className="btn-pill btn-coral btn-sm"
                  onClick={() => {
                    setPlans(applyPreviewPlan(plan.planId));
                    setTab('applied');
                  }}
                >
                  <Check size={14} /> ÁP DỤNG BẢN NÀY
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="stack-col">
          {historyPlans.length === 0 ? (
            <div className="empty-filter-box">
              <h2>Chưa có phiên bản cũ trong lịch sử</h2>
              <p>Khi bạn thay thế hoặc dừng một kế hoạch đang áp dụng, bản chụp cũ được giữ nguyên tại đây.</p>
            </div>
          ) : (
            historyPlans.map((plan) => (
              <div key={plan.planId} className="panel-card history-plan-row">
                <div>
                  <span className={`status-pill ${plan.status}`}>
                    {plan.status === 'replaced' ? 'ĐÃ THAY THẾ' : 'ĐÃ DỪNG'} · REVISION #{plan.revision}
                  </span>
                  <h3>
                    {plan.domain === 'nutrition'
                      ? `Thực đơn ${plan.periodLabel} (${plan.nutritionPlan?.totalKcal} kcal)`
                      : `${plan.workoutPlan?.selectedProgram.name} (${plan.periodLabel})`}
                  </h3>
                  <small>
                    Tạo: {new Date(plan.createdAt).toLocaleString('vi-VN')} · Bộ xử lý: {plan.processorVersion}
                  </small>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {stopTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setStopTarget(null)}>
          <div className="modal-card confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Xác nhận dừng kế hoạch?</h2>
            <p>
              Kế hoạch sẽ chuyển sang trạng thái <b>Đã dừng</b> để tra cứu lịch sử (không tự kích hoạt lại bản cũ). Các nhật ký ăn uống/tập luyện đã ghi trước đó vẫn được bảo toàn.
            </p>
            <div className="confirm-actions">
              <button type="button" className="btn-pill btn-outline" onClick={() => setStopTarget(null)}>
                Hủy
              </button>
              <button type="button" className="btn-pill btn-coral" onClick={handleStopConfirm}>
                XÁC NHẬN DỪNG
              </button>
            </div>
          </div>
        </div>
      )}

      <MealDetailModal meal={selectedMeal} isApplied onClose={() => setSelectedMeal(null)} />
    </div>
  );
}
