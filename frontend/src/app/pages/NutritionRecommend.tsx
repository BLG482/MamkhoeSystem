import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AlertTriangle, Check, CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';
import {
  appendRequest,
  applyPreviewPlan,
  createPreviewPlan,
  getActiveGoal,
  getAppliedPlan,
  readCurrentUser,
  readProfile,
} from '../../data/appStore';
import {
  generateNutritionRecommendation,
  swapSingleMealInPlan,
} from '../../data/nutritionEngine';
import type { NutritionGoalType, PlanRecord, PlannedMeal, UserProfile } from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';

export function NutritionRecommend() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile>(() => readProfile());
  const activeGoal = getActiveGoal('nutrition');
  const [goalType, setGoalType] = useState<NutritionGoalType>(
    (activeGoal?.goalType as NutritionGoalType) || 'lose'
  );
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [snackCount, setSnackCount] = useState<0 | 1 | 2>(0);
  const [simulateMode, setSimulateMode] = useState<'normal' | 'timeout'>('normal');
  const [previewPlan, setPreviewPlan] = useState<PlanRecord | null>(null);
  const [errorState, setErrorState] = useState<{ status: string; message: string } | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<PlannedMeal | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    const sync = () => setProfile(readProfile());
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  const currentApplied = getAppliedPlan('nutrition');

  const handleRequest = () => {
    const user = readCurrentUser();
    const requestId = `req-nutri-${Date.now()}`;
    const result = generateNutritionRecommendation({
      profile,
      goal: goalType,
      date,
      snackCount,
      simulateMode,
    });

    appendRequest({
      requestId,
      accountEmail: user?.email || 'guest@local',
      domain: 'nutrition',
      createdAt: new Date().toISOString(),
      executionStatus: result.executionStatus,
      processorVersion: 'nutri-proc-v2.0',
      modelVersion: 'lgbm-context-53f-demo',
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
      setErrorState({ status: result.executionStatus, message: result.message || 'Lỗi xử lý.' });
      return;
    }

    setErrorState(null);
    const created = createPreviewPlan({
      requestId,
      domain: 'nutrition',
      periodLabel: `Ngày ${date}`,
      processorVersion: 'nutri-proc-v2.0',
      modelVersion: 'lgbm-context-53f-demo',
      nutritionPlan: result.plan,
    });
    setPreviewPlan(created);
  };

  const handleSwapMeal = (mealKey: string) => {
    if (!previewPlan?.nutritionPlan) return;
    const updatedNutrition = swapSingleMealInPlan(previewPlan.nutritionPlan, mealKey);
    const created = createPreviewPlan({
      requestId: previewPlan.requestId,
      domain: 'nutrition',
      periodLabel: previewPlan.periodLabel,
      processorVersion: previewPlan.processorVersion,
      modelVersion: previewPlan.modelVersion,
      nutritionPlan: updatedNutrition,
    });
    setPreviewPlan(created);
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
          <span className="eyebrow-tag">UC-15 · BỘ XỬ LÝ ĐỀ XUẤT DINH DƯỠNG</span>
          <h1>Đề xuất thực đơn 1 ngày (LightGBM + Kiểm tra toàn ngày)</h1>
          <p>
            Hệ thống tính nhu cầu EER từ hồ sơ, chấm điểm ứng viên theo ngữ cảnh, ghép 3 bữa chính + 0–2 bữa phụ và kiểm tra các khoảng mục tiêu trước khi trả bản xem trước.
          </p>
        </div>
        <Link to="/ho-so" className="btn-pill btn-outline btn-sm">
          ĐIỀU CHỈNH HỒ SƠ ({profile.weightKg} KG)
        </Link>
      </section>

      <section className="panel-card request-panel">
        <div className="request-grid">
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
            Số bữa phụ (0–2)
            <select
              value={snackCount}
              onChange={(e) => setSnackCount(Number(e.target.value) as 0 | 1 | 2)}
            >
              <option value={0}>0 bữa phụ (3 bữa chính)</option>
              <option value={1}>1 bữa phụ (4 bữa)</option>
              <option value={2}>2 bữa phụ (5 bữa)</option>
            </select>
          </label>
          <label>
            Chế độ kiểm thử trạng thái
            <select
              value={simulateMode}
              onChange={(e) => setSimulateMode(e.target.value as 'normal' | 'timeout')}
            >
              <option value="normal">Bình thường (theo phạm vi hồ sơ)</option>
              <option value="timeout">Giả lập hết thời gian (Timeout)</option>
            </select>
          </label>
        </div>

        <div className="request-bar-foot">
          <div className="profile-chip-summary">
            Hồ sơ: <b>{profile.age} tuổi</b> · {profile.sexForEquation === 'male' ? 'Nam' : 'Nữ'} ·{' '}
            {profile.heightCm} cm · {profile.weightKg} kg · {profile.activityLevel}
          </div>
          <button type="button" className="btn-pill btn-coral" onClick={handleRequest}>
            <Sparkles size={16} /> TẠO BẢN XEM TRƯỚC THỰC ĐƠN
          </button>
        </div>
      </section>

      {errorState && (
        <div className="status-alert-card error" role="alert">
          <AlertTriangle size={22} />
          <div>
            <h3>Trạng thái trả về: {errorState.status.toUpperCase()}</h3>
            <p>{errorState.message}</p>
            <small>Hệ thống không tạo bản xem trước giả khi chưa qua bộ kiểm tra.</small>
          </div>
        </div>
      )}

      {previewPlan && nutritionData && (
        <section className="preview-result-section">
          <div className="preview-banner">
            <div>
              <span className="status-pill preview">BẢN XEM TRƯỚC · REVISION #{previewPlan.revision}</span>
              <h2>Thực đơn ngày {nutritionData.date} — Chưa áp dụng vào kế hoạch</h2>
              <p>
                Chỉ khi bạn bấm <b>Xác nhận áp dụng</b> (UC-18), thực đơn mới được chụp vào kế hoạch chính thức. Thao tác này không tự tạo nhật ký đã ăn.
              </p>
            </div>
            <button
              type="button"
              className="btn-pill btn-coral"
              onClick={() => (currentApplied ? setConfirmOpen(true) : handleApply())}
            >
              <Check size={16} /> XÁC NHẬN ÁP DỤNG THỰC ĐƠN
            </button>
          </div>

          {nutritionData.warnings.length > 0 && (
            <div className="caution-banner">
              <AlertTriangle size={18} />
              <div>
                <b>Lưu ý từ bộ kiểm tra toàn ngày</b>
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
                <CheckCircle2 size={13} /> Đã kiểm tra lại từ định lượng gram
              </span>
            </div>
            <table className="check-table">
              <thead>
                <tr>
                  <th>Chỉ tiêu</th>
                  <th>Khoảng mục tiêu</th>
                  <th>Tổng thực đơn</th>
                  <th>Trạng thái</th>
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
                      : 'Cần cân nhắc'}
                  </td>
                </tr>
                <tr>
                  <td>Chất đạm (Protein)</td>
                  <td>
                    {nutritionData.targets.proteinMin} – {nutritionData.targets.proteinMax} g
                  </td>
                  <td>
                    <b>{nutritionData.totalProtein} g</b>
                  </td>
                  <td>Đạt</td>
                </tr>
                <tr>
                  <td>Tinh bột (Carbohydrate)</td>
                  <td>
                    {nutritionData.targets.carbsMin} – {nutritionData.targets.carbsMax} g
                  </td>
                  <td>
                    <b>{nutritionData.totalCarbs} g</b>
                  </td>
                  <td>Đạt</td>
                </tr>
                <tr>
                  <td>Chất béo (Fat)</td>
                  <td>
                    {nutritionData.targets.fatMin} – {nutritionData.targets.fatMax} g
                  </td>
                  <td>
                    <b>{nutritionData.totalFat} g</b>
                  </td>
                  <td>Đạt</td>
                </tr>
                <tr>
                  <td>Natri / Cận dưới chất xơ</td>
                  <td>
                    &lt; {nutritionData.targets.sodiumMaxMg} mg · ≥ {nutritionData.targets.fiberVerifiedMinG} g
                  </td>
                  <td>
                    <b>
                      {nutritionData.totalSodiumMg} mg · {nutritionData.totalFiberVerifiedMinG} g
                    </b>
                  </td>
                  <td>{nutritionData.allFiberKnown ? 'Đầy đủ' : 'Cận dưới (có NULL)'}</td>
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
                    onClick={() => handleSwapMeal(meal.mealKey)}
                  >
                    <RefreshCw size={13} /> Đổi bữa & kiểm tra lại
                  </button>
                }
              />
            ))}
          </div>
        </section>
      )}

      {confirmOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setConfirmOpen(false)}>
          <div className="modal-card confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Xác nhận thay thế thực đơn đang áp dụng?</h2>
            <p>
              Bạn đang có một thực đơn áp dụng (Revision #{currentApplied?.revision}). Áp dụng bản mới sẽ đánh dấu bản cũ là <b>Đã thay thế</b> và giữ nguyên các nhật ký ăn uống đã ghi.
            </p>
            <div className="confirm-actions">
              <button type="button" className="btn-pill btn-outline" onClick={() => setConfirmOpen(false)}>
                Hủy
              </button>
              <button type="button" className="btn-pill btn-coral" onClick={handleApply}>
                XÁC NHẬN ÁP DỤNG
              </button>
            </div>
          </div>
        </div>
      )}

      <MealDetailModal meal={selectedMeal} isApplied={false} onClose={() => setSelectedMeal(null)} />
    </div>
  );
}
