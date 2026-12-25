import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertTriangle,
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

export function WorkoutRecommend() {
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

  // Exercise swap modal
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
    const session = selectedProgram.sessions[activeSessionIdx];
    const existingNames = session ? session.exercises.map((item) => item.name) : [];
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
    const nextProgram: WorkoutProgramCandidate = {
      ...selectedProgram,
      sessions: nextSessions,
    };
    setSelectedProgram(nextProgram);
    const updated = createPreviewPlan({
      requestId: previewPlan.requestId,
      domain: 'workout',
      periodLabel: previewPlan.periodLabel,
      processorVersion: previewPlan.processorVersion,
      modelVersion: previewPlan.modelVersion,
      workoutPlan: {
        ...previewPlan.workoutPlan,
        selectedProgram: nextProgram,
      },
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
                Đang thay thế: <b>{swapExTarget.name}</b> ({swapExTarget.sets} hiệp × {swapExTarget.repsText})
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
                        <span className="swap-fit-pill pass">
                          Phù hợp {opt.similarityPct}%
                        </span>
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
              {currentApplied?.workoutPlan?.selectedProgram.name}) sang trạng thái <b>Đã thay thế</b> và giữ nguyên các buổi tập đã ghi nhật ký.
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
