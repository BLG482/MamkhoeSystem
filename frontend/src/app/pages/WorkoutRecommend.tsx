import { useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, Check, Dumbbell, Layers, Sparkles } from 'lucide-react';
import {
  appendRequest,
  applyPreviewPlan,
  createPreviewPlan,
  getActiveGoal,
  getAppliedPlan,
  readCurrentUser,
} from '../../data/appStore';
import { rankWorkoutPrograms } from '../../data/programs';
import type {
  EquipmentGroup,
  ExperienceLevel,
  PlanRecord,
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

  const [previewPlan, setPreviewPlan] = useState<PlanRecord | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<WorkoutProgramCandidate | null>(null);
  const [activeSessionIdx, setActiveSessionIdx] = useState(0);
  const [infeasibleMsg, setInfeasibleMsg] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const currentApplied = getAppliedPlan('workout');

  const handleRank = () => {
    const user = readCurrentUser();
    const requestId = `req-work-${Date.now()}`;
    const res = rankWorkoutPrograms({
      goal,
      level,
      daysPerWeek,
      maxMinutes,
      equipment,
      weekIndex,
    });

    appendRequest({
      requestId,
      accountEmail: user?.email || 'guest@local',
      domain: 'workout',
      createdAt: new Date().toISOString(),
      executionStatus: res.status,
      processorVersion: 'workout-boostcamp-v1.5',
      modelVersion: 'lgbm-ranker-42f',
      summary:
        res.status === 'passed'
          ? `Top 1: ${res.candidates[0].name} (${daysPerWeek} buổi/tuần, ${equipment})`
          : res.reason || 'Không có chương trình phù hợp',
      inputSnapshot: { goal, level, daysPerWeek, maxMinutes, equipment, weekIndex },
    });

    if (res.status !== 'passed' || res.candidates.length === 0) {
      setPreviewPlan(null);
      setSelectedProgram(null);
      setInfeasibleMsg(res.reason || 'Không tìm thấy chương trình đáp ứng.');
      return;
    }

    setInfeasibleMsg(null);
    const top = res.candidates[0];
    setSelectedProgram(top);
    setActiveSessionIdx(0);

    const created = createPreviewPlan({
      requestId,
      domain: 'workout',
      periodLabel: `Tuần ${weekIndex}`,
      processorVersion: 'workout-boostcamp-v1.5',
      modelVersion: 'lgbm-ranker-42f',
      workoutPlan: {
        weekIndex,
        periodLabel: `Tuần ${weekIndex}`,
        selectedProgram: top,
        topCandidates: res.candidates,
      },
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

  const handleApply = () => {
    if (!previewPlan) return;
    applyPreviewPlan(previewPlan.planId);
    setConfirmOpen(false);
    navigate('/ke-hoach');
  };

  const sessions = selectedProgram?.sessions || [];
  const activeSession = sessions[activeSessionIdx];

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">UC-22 · BỘ XỬ LÝ XẾP HẠNG CHƯƠNG TRÌNH BOOSTCAMP</span>
          <h1>Đề xuất lịch tập tuần (LightGBM Ranker · 42 đặc trưng)</h1>
          <p>
            Lọc điều kiện cứng (số buổi, thời lượng tối đa, độ tinh khiết dụng cụ), xếp hạng chương trình Boostcamp bằng LightGBM LambdaRank và trích xuất từng buổi theo tuần chương trình.
          </p>
        </div>
      </section>

      <section className="panel-card request-panel">
        <div className="request-grid six">
          <label>
            Mục tiêu tập luyện
            <select value={goal} onChange={(e) => setGoal(e.target.value as WorkoutGoalType)}>
              <option value="hypertrophy">Tăng cơ (Hypertrophy)</option>
              <option value="strength">Tăng sức mạnh (Strength)</option>
              <option value="fitness">Cải thiện thể lực (Fitness)</option>
            </select>
          </label>
          <label>
            Trình độ kinh nghiệm
            <select value={level} onChange={(e) => setLevel(e.target.value as ExperienceLevel)}>
              <option value="beginner">Mới bắt đầu (Beginner)</option>
              <option value="intermediate">Trung cấp (Intermediate)</option>
              <option value="advanced">Nâng cao (Advanced)</option>
            </select>
          </label>
          <label>
            Số buổi / tuần
            <select value={daysPerWeek} onChange={(e) => setDaysPerWeek(Number(e.target.value))}>
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} buổi/tuần
                </option>
              ))}
            </select>
          </label>
          <label>
            Thời lượng tối đa / buổi
            <select value={maxMinutes} onChange={(e) => setMaxMinutes(Number(e.target.value))}>
              {[25, 30, 45, 60, 75, 90].map((m) => (
                <option key={m} value={m}>
                  {m} phút
                </option>
              ))}
            </select>
          </label>
          <label>
            Nhóm dụng cụ chuẩn
            <select
              value={equipment}
              onChange={(e) => setEquipment(e.target.value as EquipmentGroup)}
            >
              <option value="Full Gym">Full Gym</option>
              <option value="Garage Gym">Garage Gym</option>
              <option value="Dumbbell Only">Dumbbell Only</option>
              <option value="At Home">At Home</option>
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
            Dữ liệu chuẩn hóa: <b>952 chương trình Boostcamp</b> · Thang đánh giá đa tiêu chí 0–7
          </div>
          <button type="button" className="btn-pill btn-coral" onClick={handleRank}>
            <Sparkles size={16} /> XẾP HẠNG & XEM LỊCH TUẦN
          </button>
        </div>
      </section>

      {infeasibleMsg && (
        <div className="status-alert-card error" role="alert">
          <AlertTriangle size={22} />
          <div>
            <h3>Trạng thái trả về: INFEASIBLE (Không có ứng viên đạt điều kiện)</h3>
            <p>{infeasibleMsg}</p>
          </div>
        </div>
      )}

      {previewPlan && selectedProgram && (
        <section className="preview-result-section">
          <div className="preview-banner">
            <div>
              <span className="status-pill preview">BẢN XEM TRƯỚC · REVISION #{previewPlan.revision}</span>
              <h2>{selectedProgram.name} — Chưa áp dụng vào kế hoạch</h2>
              <p>
                Điểm xếp hạng LightGBM: <b>{selectedProgram.rankScore}</b> · Thời lượng ước tính:{' '}
                <b>{selectedProgram.estimatedMinutes} phút/buổi</b> · Độ tinh khiết dụng cụ:{' '}
                <b>{selectedProgram.equipmentPurityPct}%</b>
              </p>
            </div>
            <button
              type="button"
              className="btn-pill btn-coral"
              onClick={() => (currentApplied ? setConfirmOpen(true) : handleApply())}
            >
              <Check size={16} /> XÁC NHẬN ÁP DỤNG LỊCH TẬP
            </button>
          </div>

          <div className="summary-grid workout-metrics-grid">
            <article className="summary-card">
              <div className="summary-top">
                <span>CHỈ SỐ BUỔI TẬP</span>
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
                <span>ĐỘ KHỚP CHUYÊN MÔN</span>
                <span className="summary-icon">
                  <Layers size={16} />
                </span>
              </div>
              <div className="summary-value">
                {selectedProgram.targetRepZonePct}% <small>đúng vùng reps</small>
              </div>
              <span className="summary-foot">
                Bài đa khớp nền tảng: {selectedProgram.compoundPct}%
              </span>
            </article>
            <article className="summary-card">
              <div className="summary-top">
                <span>TOP CHƯƠNG TRÌNH PHÙ HỢP</span>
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
                    <b>{cand.rankScore}</b>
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
                <span className="workout-date">TUẦN {weekIndex} · {activeSession.dayLabel.toUpperCase()}</span>
                <h3>{activeSession.name}</h3>
                <p>Thời lượng ước tính: ~{activeSession.estimatedDurationMinutes} phút</p>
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
                    <span className="rest-time">Nghỉ {ex.restSeconds}s</span>
                  </div>
                ))}
              </div>
            </article>
          )}
        </section>
      )}

      {confirmOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setConfirmOpen(false)}>
          <div className="modal-card confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Xác nhận áp dụng lịch tập tuần mới?</h2>
            <p>
              Áp dụng <b>{selectedProgram?.name}</b> sẽ chuyển lịch cũ ({currentApplied?.workoutPlan?.selectedProgram.name}) sang trạng thái <b>Đã thay thế</b> và giữ nguyên các buổi đã có nhật ký tập.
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
    </div>
  );
}
