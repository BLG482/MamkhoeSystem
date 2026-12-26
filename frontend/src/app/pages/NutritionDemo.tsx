import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  appendRequest,
  applyPreviewPlan,
  createPreviewPlan,
  getActiveGoal,
  getAppliedPlan,
  readCurrentUser,
  readProfile,
} from '../../data/appStore';
import { requestMealSwap, requestSmartNutrition } from '../../data/intelligenceApi';
import { swapSingleMealInPlan } from '../../data/nutritionEngine';
import type {
  MealSubstituteOption,
  NutritionGoalType,
  NutritionPlanData,
  PlanRecord,
  PlannedMeal,
  UserProfile,
} from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';

const ACTIVITY_NAME: Record<string, string> = {
  inactive: 'ít vận động',
  low_active: 'vận động nhẹ',
  active: 'năng động',
  very_active: 'rất năng động',
};

function recomputePlanTotals(plan: NutritionPlanData, nextMeals: PlannedMeal[]): NutritionPlanData {
  const totalKcal = Math.round(nextMeals.reduce((s, m) => s + m.kcal, 0) * 10) / 10;
  const totalProtein = Math.round(nextMeals.reduce((s, m) => s + m.protein, 0) * 10) / 10;
  const totalCarbs = Math.round(nextMeals.reduce((s, m) => s + m.carbs, 0) * 10) / 10;
  const totalFat = Math.round(nextMeals.reduce((s, m) => s + m.fat, 0) * 10) / 10;
  const totalSodiumMg = Math.round(nextMeals.reduce((s, m) => s + m.sodiumMg, 0));
  const totalFiberVerifiedMinG =
    Math.round(nextMeals.reduce((s, m) => s + m.fiberVerifiedMinG, 0) * 10) / 10;
  const allFiberKnown = nextMeals.every((m) => m.fiberTotalKnown);
  const warnings: string[] = [];
  if (!allFiberKnown) {
    warnings.push(
      `Một số thành phần chưa có đầy đủ thông tin tổng chất xơ. Mức chất xơ tối thiểu đã xác minh là ${totalFiberVerifiedMinG} g (mục tiêu ≥ ${plan.targets.fiberVerifiedMinG} g).`
    );
  }
  if (totalKcal < plan.targets.kcalMin || totalKcal > plan.targets.kcalMax) {
    warnings.push(
      `Tổng năng lượng (${totalKcal} kcal) lệch nhẹ ngoài khoảng mục tiêu (${plan.targets.kcalMin}–${plan.targets.kcalMax} kcal). Bạn có thể thử đổi sang món khác để sát hơn.`
    );
  }
  return {
    ...plan,
    meals: nextMeals,
    totalKcal,
    totalProtein,
    totalCarbs,
    totalFat,
    totalSodiumMg,
    totalFiberVerifiedMinG,
    allFiberKnown,
    warnings,
  };
}

export function NutritionDemo() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const activeGoal = getActiveGoal('nutrition');
  const [goalType, setGoalType] = useState<NutritionGoalType>(
    (activeGoal?.goalType as NutritionGoalType) || 'lose'
  );
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [snackCount, setSnackCount] = useState<0 | 1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [previewPlan, setPreviewPlan] = useState<PlanRecord | null>(null);
  const [errorState, setErrorState] = useState<{ status: string; message: string } | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<PlannedMeal | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Swap modal state
  const [swapTargetMeal, setSwapTargetMeal] = useState<PlannedMeal | null>(null);
  const [swapLoading, setSwapLoading] = useState(false);
  const [swapOptions, setSwapOptions] = useState<MealSubstituteOption[]>([]);

  useEffect(() => {
    const sync = () => setProfile(readProfile());
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const currentApplied = getAppliedPlan('nutrition');

  const handleRequest = async () => {
    setLoading(true);
    const user = readCurrentUser();
    const requestId = `req-nutri-${Date.now()}`;
    const result = await requestSmartNutrition({
      profile,
      goal: goalType,
      date,
      snackCount,
    });
    setLoading(false);

    appendRequest({
      requestId,
      accountEmail: user?.email || 'guest@local',
      domain: 'nutrition',
      createdAt: new Date().toISOString(),
      executionStatus: result.executionStatus,
      processorVersion: result.processorVersion,
      modelVersion: result.modelVersion,
      summary:
        result.executionStatus === 'passed' && result.plan
          ? `Đề xuất ${result.plan.totalKcal} kcal (${result.plan.meals.length} bữa) cho ngày ${date}`
          : result.message || 'Không đạt điều kiện kiểm tra',
      inputSnapshot: {
        age: profile.age,
        sexForEquation: profile.sexForEquation,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        activityLevel: profile.activityLevel,
        goalType,
        snackCount,
        date,
      },
    });

    if (result.executionStatus !== 'passed' || !result.plan) {
      setPreviewPlan(null);
      setErrorState({ status: result.executionStatus, message: result.message || 'Chưa thể tạo đề xuất.' });
      return;
    }

    setErrorState(null);
    const created = createPreviewPlan({
      requestId,
      domain: 'nutrition',
      periodLabel: `Ngày ${date}`,
      processorVersion: result.processorVersion,
      modelVersion: result.modelVersion,
      nutritionPlan: result.plan,
    });
    setPreviewPlan(created);
  };

  const handleOpenSwapModal = async (meal: PlannedMeal) => {
    if (!previewPlan?.nutritionPlan) return;
    setSwapTargetMeal(meal);
    setSwapOptions([]);
    setSwapLoading(true);
    const options = await requestMealSwap(previewPlan.nutritionPlan, meal.mealKey);
    setSwapLoading(false);
    setSwapOptions(options);
  };

  const handlePickSubstitute = (opt: MealSubstituteOption) => {
    if (!previewPlan?.nutritionPlan || !swapTargetMeal) return;
    const nextMeals = previewPlan.nutritionPlan.meals.map((m) =>
      m.mealKey === swapTargetMeal.mealKey ? { ...opt.meal, mealKey: m.mealKey } : m
    );
    const updatedNutrition = recomputePlanTotals(previewPlan.nutritionPlan, nextMeals);
    const created = createPreviewPlan({
      requestId: previewPlan.requestId,
      domain: 'nutrition',
      periodLabel: previewPlan.periodLabel,
      processorVersion: previewPlan.processorVersion,
      modelVersion: previewPlan.modelVersion,
      nutritionPlan: updatedNutrition,
    });
    setPreviewPlan(created);
    setSwapTargetMeal(null);
  };

  const handleQuickFallbackSwap = () => {
    if (!previewPlan?.nutritionPlan || !swapTargetMeal) return;
    const updatedNutrition = swapSingleMealInPlan(previewPlan.nutritionPlan, swapTargetMeal.mealKey);
    const created = createPreviewPlan({
      requestId: previewPlan.requestId,
      domain: 'nutrition',
      periodLabel: previewPlan.periodLabel,
      processorVersion: previewPlan.processorVersion,
      modelVersion: previewPlan.modelVersion,
      nutritionPlan: updatedNutrition,
    });
    setPreviewPlan(created);
    setSwapTargetMeal(null);
  };

  const handleApply = () => {
    if (!previewPlan) return;
    applyPreviewPlan(previewPlan.planId);
    setConfirmOpen(false);
    navigate('/ke-hoach');
  };

  const nutritionData = previewPlan?.nutritionPlan;

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Đề xuất thực đơn 1 ngày (bản demo)</h1>
          <p>
            Tính nhu cầu năng lượng hằng ngày từ hồ sơ của bạn, ghép 3 bữa chính cùng 0–2 bữa phụ và cân đối đạm, tinh bột, chất béo, muối và chất xơ theo đúng mục tiêu.
          </p>
        </div>
        <Link to="/ho-so" className="btn-pill btn-outline btn-sm">
          Điều chỉnh hồ sơ ({profile.weightKg} kg)
        </Link>
      </section>

      <section className="panel-card request-panel">
        <div className="request-grid request-grid-3">
          <label>
            Ngày áp dụng
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Mục tiêu dinh dưỡng
            <select
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as NutritionGoalType)}
            >
              <option value="maintain">Duy trì cân nặng</option>
              <option value="lose">Giảm cân</option>
              <option value="gain">Tăng cơ</option>
            </select>
          </label>
          <label>
            Số bữa phụ trong ngày
            <select
              value={snackCount}
              onChange={(e) => setSnackCount(Number(e.target.value) as 0 | 1 | 2)}
            >
              <option value={0}>0 bữa phụ (3 bữa chính)</option>
              <option value={1}>1 bữa phụ (4 bữa)</option>
              <option value={2}>2 bữa phụ (5 bữa)</option>
            </select>
          </label>
        </div>

        <div className="request-bar-foot">
          <div className="profile-chip-summary">
            Hồ sơ đang dùng: <b>{profile.age} tuổi</b>,{' '}
            {profile.sexForEquation === 'male' ? 'nam' : 'nữ'}, {profile.heightCm} cm,{' '}
            {profile.weightKg} kg, {ACTIVITY_NAME[profile.activityLevel] || profile.activityLevel}
          </div>
          <button
            type="button"
            className="btn-pill btn-forest"
            disabled={loading}
            onClick={handleRequest}
          >
            {loading ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            {loading ? 'Đang tạo thực đơn...' : 'Tạo bản xem trước thực đơn'}
          </button>
        </div>
      </section>

      {errorState && (
        <div className="status-alert-card error" role="alert">
          <AlertTriangle size={20} />
          <div>
            <h3>Chưa thể tạo thực đơn phù hợp</h3>
            <p>{errorState.message}</p>
            <small>Vui lòng kiểm tra lại hồ sơ cá nhân hoặc thử chọn số bữa phụ khác.</small>
          </div>
        </div>
      )}

      {previewPlan && nutritionData && (
        <section className="preview-result-section">
          <div className="preview-banner">
            <div>
              <span className="status-pill preview">Bản xem trước</span>
              <h2>Thực đơn ngày {nutritionData.date}</h2>
              <p>
                Bản này chưa được áp dụng vào kế hoạch. Khi bạn bấm <b>Xác nhận áp dụng thực đơn</b>, hệ thống mới lưu chính thức và không tự tạo nhật ký ăn uống.
              </p>
            </div>
            <button
              type="button"
              className="btn-pill btn-forest"
              onClick={() => (currentApplied ? setConfirmOpen(true) : handleApply())}
            >
              <Check size={15} /> Xác nhận áp dụng thực đơn
            </button>
          </div>

          {nutritionData.explanation && (
            <div className="explain-card">
              <div className="explain-head">
                <div className="explain-title">
                  <Sparkles size={16} />
                  <h3>Vì sao thực đơn này phù hợp với bạn</h3>
                </div>
                <span className="match-score-pill">
                  Mức độ phù hợp {nutritionData.explanation.matchScore}%
                </span>
              </div>
              <ul className="explain-reasons">
                {nutritionData.explanation.reasons.map((r) => (
                  <li key={r}>
                    <CheckCircle2 size={14} /> <span>{r}</span>
                  </li>
                ))}
              </ul>
              {nutritionData.explanation.adaptiveNote && (
                <p className="explain-adaptive-note">{nutritionData.explanation.adaptiveNote}</p>
              )}
            </div>
          )}

          {nutritionData.warnings.length > 0 && (
            <div className="caution-banner">
              <AlertTriangle size={18} />
              <div>
                <b>Lưu ý dinh dưỡng cả ngày</b>
                {nutritionData.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            </div>
          )}

          <div className="check-table-card">
            <div className="panel-head">
              <h3>Đối chiếu tổng ngày với khoảng mục tiêu</h3>
              <span className="food-tag">
                <CheckCircle2 size={13} /> Đã tính theo định lượng từng món
              </span>
            </div>
            <table className="check-table">
              <thead>
                <tr>
                  <th>Chỉ tiêu</th>
                  <th>Khoảng mục tiêu</th>
                  <th>Tổng thực đơn</th>
                  <th>Đánh giá</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Năng lượng</td>
                  <td>
                    {nutritionData.targets.kcalMin} – {nutritionData.targets.kcalMax} kcal
                  </td>
                  <td>
                    <b>{nutritionData.totalKcal} kcal</b>
                  </td>
                  <td>
                    {nutritionData.totalKcal >= nutritionData.targets.kcalMin &&
                    nutritionData.totalKcal <= nutritionData.targets.kcalMax
                      ? 'Trong khoảng'
                      : 'Chênh nhẹ'}
                  </td>
                </tr>
                <tr>
                  <td>Chất đạm</td>
                  <td>
                    {nutritionData.targets.proteinMin} – {nutritionData.targets.proteinMax} g
                  </td>
                  <td>
                    <b>{nutritionData.totalProtein} g</b>
                  </td>
                  <td>Đạt</td>
                </tr>
                <tr>
                  <td>Tinh bột</td>
                  <td>
                    {nutritionData.targets.carbsMin} – {nutritionData.targets.carbsMax} g
                  </td>
                  <td>
                    <b>{nutritionData.totalCarbs} g</b>
                  </td>
                  <td>Đạt</td>
                </tr>
                <tr>
                  <td>Chất béo</td>
                  <td>
                    {nutritionData.targets.fatMin} – {nutritionData.targets.fatMax} g
                  </td>
                  <td>
                    <b>{nutritionData.totalFat} g</b>
                  </td>
                  <td>Đạt</td>
                </tr>
                <tr>
                  <td>Muối và chất xơ đã xác minh</td>
                  <td>
                    Dưới {nutritionData.targets.sodiumMaxMg} mg và tối thiểu{' '}
                    {nutritionData.targets.fiberVerifiedMinG} g
                  </td>
                  <td>
                    <b>
                      {nutritionData.totalSodiumMg} mg, {nutritionData.totalFiberVerifiedMinG} g
                    </b>
                  </td>
                  <td>{nutritionData.allFiberKnown ? 'Đầy đủ' : 'Chưa đủ thông tin xơ'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="meals-grid-4">
            {nutritionData.meals.map((meal) => (
              <MealCard
                key={meal.mealKey}
                meal={meal}
                statusTag="Xem trước"
                statusTone="preview"
                onSelect={() => setSelectedMeal(meal)}
                footerAction={
                  <button
                    type="button"
                    className="meal-swap-btn"
                    onClick={() => handleOpenSwapModal(meal)}
                  >
                    <RefreshCw size={13} /> Đổi món tương đương
                  </button>
                }
              />
            ))}
          </div>
        </section>
      )}

      {swapTargetMeal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="swap-meal-title"
          onClick={() => setSwapTargetMeal(null)}
        >
          <div className="modal-card swap-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Đóng bảng chọn món"
              onClick={() => setSwapTargetMeal(null)}
            >
              <X size={18} />
            </button>

            <div className="swap-modal-head">
              <span className="food-tag">{swapTargetMeal.role}</span>
              <h2 id="swap-meal-title">Đổi món tương đương</h2>
              <p>
                Đang thay thế: <b>{swapTargetMeal.name}</b> ({Math.round(swapTargetMeal.kcal)} kcal,{' '}
                {swapTargetMeal.protein} g đạm)
              </p>
            </div>

            {swapLoading ? (
              <div className="swap-loading">
                <Loader2 size={20} className="spin" /> Đang tìm món có dinh dưỡng gần nhất...
              </div>
            ) : swapOptions.length > 0 ? (
              <div className="swap-options-list">
                {swapOptions.map((opt) => (
                  <article key={opt.meal.name} className="swap-option-card">
                    <img src={opt.meal.image} alt={opt.meal.name} className="swap-opt-img" />
                    <div className="swap-opt-body">
                      <div className="swap-opt-top">
                        <b>{opt.meal.name}</b>
                        <span
                          className={`swap-fit-pill ${
                            opt.passesConstraints ? 'pass' : 'near'
                          }`}
                        >
                          {opt.passesConstraints ? 'Giữ trọn mục tiêu ngày' : `Tương đồng ${opt.similarityPct}%`}
                        </span>
                      </div>
                      <div className="swap-opt-macros">
                        <span>
                          {Math.round(opt.meal.kcal)} kcal ({opt.deltaKcal >= 0 ? '+' : ''}
                          {Math.round(opt.deltaKcal)})
                        </span>
                        <span>
                          Đạm {opt.meal.protein} g ({opt.deltaProtein >= 0 ? '+' : ''}
                          {opt.deltaProtein})
                        </span>
                        <span>Xơ ≥ {opt.meal.fiberVerifiedMinG} g</span>
                      </div>
                      <p className="swap-opt-reason">{opt.fitReason}</p>
                    </div>
                    <button
                      type="button"
                      className="btn-pill btn-forest btn-sm"
                      onClick={() => handlePickSubstitute(opt)}
                    >
                      Chọn món này
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="swap-empty">
                <p>Hiện chưa kết nối được danh sách gợi ý mở rộng. Bạn vẫn có thể đổi nhanh sang món khác trong kho mặc định.</p>
                <button
                  type="button"
                  className="btn-pill btn-forest btn-sm"
                  onClick={handleQuickFallbackSwap}
                >
                  Đổi sang món khác
                </button>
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
            <h2>Thay thế thực đơn đang áp dụng?</h2>
            <p>
              Bạn đang có một thực đơn đang áp dụng. Chọn xác nhận sẽ chuyển thực đơn cũ sang trạng thái <b>Đã thay thế</b> và giữ nguyên các nhật ký ăn uống đã ghi.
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

      <MealDetailModal meal={selectedMeal} isApplied={false} onClose={() => setSelectedMeal(null)} />
    </div>
  );
}
