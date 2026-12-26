import { useOutletContext } from 'react-router';
import { Fragment, useEffect, useState } from 'react';
import { Brain, Cpu, Lock, MessageSquare, RefreshCw, RotateCcw, Shield, Sparkles, Unlock } from 'lucide-react';
import '../../styles/week.css';
import {
  getAdminAccounts,
  getAdminAiStatus,
  getAdminRequests,
  reloadWorkoutCatalog,
  retrainWorkoutAi,
  rollbackWorkoutAi,
  session,
  setAdminAccountLock,
  type AdminAccountRow,
  type AdminAiStatus,
  type AdminRequestRow,
  type RetrainReport,
} from '../../api/health';
import {
  loginOrRegisterDemoUser,
  readAdminAccounts,
  readCurrentUser,
  readPlans,
  readRequests,
  toggleAccountLock,
} from '../../data/appStore';
import {
  fetchAdminIntelligenceStatus,
  type IntelligenceStatusResponse,
} from '../../data/intelligenceApi';
import type { DemoUser, PlanRecord, RecommendationRequestRecord } from '../../types';

export function AdminPage() {
  const { login } = useOutletContext<{ login: () => void }>();
  const [user, setUser] = useState<DemoUser | null>(() => readCurrentUser());
  const [accounts, setAccounts] = useState<DemoUser[]>(() => readAdminAccounts());
  const [requests, setRequests] = useState<RecommendationRequestRecord[]>(() => readRequests());
  const [plans, setPlans] = useState<PlanRecord[]>(() => readPlans());
  const [apiAccounts, setApiAccounts] = useState<AdminAccountRow[] | null>(null);
  const [apiRequests, setApiRequests] = useState<AdminRequestRow[] | null>(null);
  const [aiStatus, setAiStatus] = useState<AdminAiStatus | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [retrainBusy, setRetrainBusy] = useState(false);
  const [retrainNotice, setRetrainNotice] = useState('');
  const [lastRetrain, setLastRetrain] = useState<RetrainReport | null>(null);
  const [decayRate, setDecayRate] = useState(0.5);
  const [sampleDecay, setSampleDecay] = useState(0.35);
  const [autoActivate, setAutoActivate] = useState(true);
  const [tab, setTab] = useState<'ai' | 'ml' | 'requests' | 'accounts'>(() =>
    session()?.user.role === 'admin' ? 'ai' : 'ml'
  );
  const [expandedReq, setExpandedReq] = useState<string | null>(null);
  const [health, setHealth] = useState<Record<string, any> | null>(null);
  const [mlStatus, setMlStatus] = useState<IntelligenceStatusResponse | null>(null);

  const authSession = session();
  const isApiAdmin = authSession?.user.role === 'admin';
  const effectiveRole = authSession?.user.role || user?.role;

  useEffect(() => {
    const sync = () => {
      setUser(readCurrentUser());
      setAccounts(readAdminAccounts());
      setRequests(readRequests());
      setPlans(readPlans());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  async function refreshAdminApi() {
    if (!isApiAdmin) return;
    setAiLoading(true);
    setAiError('');
    try {
      const [status, reqs, accs] = await Promise.all([
        getAdminAiStatus(),
        getAdminRequests(),
        getAdminAccounts(),
      ]);
      setAiStatus(status);
      setApiRequests(reqs);
      setApiAccounts(accs);
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  }

  useEffect(() => {
    if (isApiAdmin) void refreshAdminApi();
  }, [isApiAdmin]);

  useEffect(() => {
    if (effectiveRole === 'admin' && tab === 'ml') {
      fetchAdminIntelligenceStatus().then((res) => {
        setHealth(res.health);
        setMlStatus(res.status);
      });
    }
  }, [effectiveRole, tab]);

  async function handleRetrain() {
    setRetrainBusy(true);
    setRetrainNotice('');
    try {
      const res = await retrainWorkoutAi({
        decay_rate: decayRate,
        sample_decay: sampleDecay,
        activate: autoActivate,
      });
      setLastRetrain(res);
      if (res.status === 'retrained') {
        setRetrainNotice(
          res.activated
            ? `Đã huấn luyện và kích hoạt model mới ${res.active_model_version}!`
            : `Đã huấn luyện ứng viên ${res.candidate_model_version} (chưa kích hoạt).`,
        );
        await refreshAdminApi();
      } else {
        setRetrainNotice(res.message || 'Chưa đủ phản hồi đồng ý để huấn luyện lại.');
      }
    } catch (err) {
      setRetrainNotice((err as Error).message);
    } finally {
      setRetrainBusy(false);
    }
  }

  async function handleReloadCatalog() {
    setRetrainBusy(true);
    setRetrainNotice('');
    try {
      const res = await reloadWorkoutCatalog();
      setRetrainNotice(
        `Đã tải lại danh mục bài tập zero-shot (${res.catalog_size} bài) cho model ${res.model_version}.`,
      );
      await refreshAdminApi();
    } catch (err) {
      setRetrainNotice((err as Error).message);
    } finally {
      setRetrainBusy(false);
    }
  }

  async function handleRollback() {
    setRetrainBusy(true);
    setRetrainNotice('');
    try {
      const res = await rollbackWorkoutAi('models/v3_feedback');
      setRetrainNotice(`Đã khôi phục về model nền ${res.model_version} (${res.model_dir}).`);
      await refreshAdminApi();
    } catch (err) {
      setRetrainNotice((err as Error).message);
    } finally {
      setRetrainBusy(false);
    }
  }

  async function handleToggleApiLock(acc: AdminAccountRow) {
    const nextLocked = !acc.locked_at;
    await setAdminAccountLock(
      acc.account_id,
      nextLocked,
      nextLocked ? 'Khóa tạm thời từ màn hình quản trị' : undefined,
    );
    await refreshAdminApi();
  }

  if (effectiveRole !== 'admin') {
    return (
      <div className="container page-section">
        <div className="empty-filter-box">
          <Shield size={36} className="admin-shield-icon" />
          <h2>Khu vực dành cho quản trị viên</h2>
          <p>
            Vui lòng đăng nhập với vai trò Quản trị viên (ví dụ <code>admin@mamkhoe.vn</code> /{' '}
            <code>Admin@123</code>) để theo dõi 3 tiêu chí AI, huấn luyện lại model từ phản hồi MySQL,
            kiểm tra mô-đun phân tích phản hồi và quản lý tài khoản.
          </p>
          <div className="cta-band-actions">
            <button type="button" className="btn-pill btn-forest" onClick={login}>
              <Shield size={15} /> Đăng nhập quản trị viên
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={() =>
                loginOrRegisterDemoUser({
                  name: 'Quản trị viên hệ thống',
                  email: 'admin@mamkhoe.vn',
                  role: 'admin',
                })
              }
            >
              Đăng nhập quản trị viên (chế độ thử nghiệm)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const feedbacksWithPlans = plans.filter((p) => p.feedback);
  const shownRequestsCount = apiRequests ? apiRequests.length : requests.length;
  const shownAccountsCount = apiAccounts ? apiAccounts.length : accounts.length;
  const offline = aiStatus?.reports.offline_metrics;
  const qa = aiStatus?.reports.scenario_summary;
  const fb = aiStatus?.reports.feedback_loop;
  const drift = aiStatus?.reports.drift;
  const liveHistory = aiStatus?.reports.live_retrain_history || [];

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">QUẢN TRỊ HỆ THỐNG · WORKOUT AI V3</span>
          <h1>Giám sát 3 tiêu chí AI, Retrain &amp; Quản trị</h1>
          <p>
            Theo dõi model đang chạy, đánh giá 3 tiêu chí cuối kỳ (AI vs Rule, Drift Adaptation, Feedback Loop),
            huấn luyện lại model từ phản hồi MySQL và giám sát các mô-đun học máy.
          </p>
        </div>
        {isApiAdmin && (
          <button
            type="button"
            className="btn-pill btn-teal-soft btn-sm"
            disabled={aiLoading}
            onClick={() => void refreshAdminApi()}
          >
            <RefreshCw size={14} /> {aiLoading ? 'Đang tải…' : 'Làm mới dữ liệu'}
          </button>
        )}
      </section>

      <div className="filter-chips-row plan-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ai'}
          className={`pill-filter ${tab === 'ai' ? 'active' : ''}`}
          onClick={() => setTab('ai')}
        >
          <Brain size={14} /> AI V3 &amp; 3 Tiêu chí
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ml'}
          className={`pill-filter ${tab === 'ml' ? 'active' : ''}`}
          onClick={() => setTab('ml')}
        >
          Mô hình &amp; phân tích phản hồi
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'requests'}
          className={`pill-filter ${tab === 'requests' ? 'active' : ''}`}
          onClick={() => setTab('requests')}
        >
          Yêu cầu đề xuất ({shownRequestsCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'accounts'}
          className={`pill-filter ${tab === 'accounts' ? 'active' : ''}`}
          onClick={() => setTab('accounts')}
        >
          Tài khoản hệ thống ({shownAccountsCount})
        </button>
      </div>

      {tab === 'ai' && (
        <div className="stack-col">
          {!isApiAdmin ? (
            <section className="panel-card">
              <p>Hãy đăng nhập bằng tài khoản Quản trị viên trên máy chủ API để xem trạng thái AI và kích hoạt retrain.</p>
            </section>
          ) : aiError ? (
            <section className="panel-card">
              <p role="alert">{aiError}</p>
            </section>
          ) : !aiStatus ? (
            <section className="panel-card">
              <p>Đang tải trạng thái Workout AI V3…</p>
            </section>
          ) : (
            <>
              <section className="panel-card">
                <div className="panel-head">
                  <div>
                    <span className="eyebrow-tag">MÔ HÌNH ĐANG PHỤC VỤ</span>
                    <h2>
                      {aiStatus.active_model.model_version} ({aiStatus.active_model.feature_count} đặc trưng)
                    </h2>
                  </div>
                  <div className="plan-card-actions">
                    <button
                      type="button"
                      className="btn-pill btn-outline btn-sm"
                      disabled={retrainBusy}
                      onClick={() => void handleReloadCatalog()}
                    >
                      <RefreshCw size={14} /> Nạp lại Catalog (Zero-shot)
                    </button>
                    <button
                      type="button"
                      className="btn-pill btn-outline btn-sm"
                      disabled={retrainBusy}
                      onClick={() => void handleRollback()}
                    >
                      <RotateCcw size={14} /> Về v3.0-feedback gốc
                    </button>
                  </div>
                </div>
                <div className="mk-ai-grid">
                  <div className="mk-ai-stat">
                    <small>Thư mục model</small>
                    <code>{aiStatus.active_model.model_dir}</code>
                  </div>
                  <div className="mk-ai-stat">
                    <small>Kho bài tập</small>
                    <strong>{aiStatus.active_model.catalog_size} bài (Zero-shot OK)</strong>
                  </div>
                  <div className="mk-ai-stat">
                    <small>Học phản hồi & Time-Decay</small>
                    <strong>
                      {aiStatus.active_model.uses_feedback_history ? 'Bật' : 'Tắt'} · λ ={' '}
                      {aiStatus.active_model.default_decay_rate}
                    </strong>
                  </div>
                  <div className="mk-ai-stat">
                    <small>Phản hồi thật MySQL (đồng ý chia sẻ)</small>
                    <strong>
                      {aiStatus.operational_feedback.consented_eligible_rows} /{' '}
                      {aiStatus.operational_feedback.total_workout_feedback_rows} lượt (
                      {aiStatus.operational_feedback.consented_users} user ·{' '}
                      {aiStatus.operational_feedback.consented_sessions} buổi)
                    </strong>
                  </div>
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-head">
                  <div>
                    <span className="eyebrow-tag">TIÊU CHÍ 3 · VÒNG LẶP KHÉP KÍN TRÊN MYSQL THỰC TẾ</span>
                    <h2>Huấn luyện lại model từ phản hồi vận hành (Fine-tune / Retrain)</h2>
                  </div>
                  <Sparkles size={18} />
                </div>
                <p className="muted-line">
                  Kết hợp tập nền phòng thí nghiệm (Lab Cold-start Anchor) với các phản hồi mới từ người dùng đã bật{' '}
                  <b>đồng ý chia sẻ dữ liệu</b> (không lấy email hay ghi chú tự do). Sau khi train, hệ thống tự kiểm
                  chứng Cold-start Retention (<code>NDCG@5 ≥ 0.88</code>) trước khi kích hoạt.
                </p>
                <div className="mk-retrain-controls">
                  <label>
                    Time-Decay lịch sử (λ)
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="5"
                      value={decayRate}
                      onChange={(e) => setDecayRate(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Sample-Decay theo thời gian
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="5"
                      value={sampleDecay}
                      onChange={(e) => setSampleDecay(Number(e.target.value))}
                    />
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={autoActivate}
                      onChange={(e) => setAutoActivate(e.target.checked)}
                    />
                    Tự động kích hoạt nếu qua kiểm chứng
                  </label>
                  <button
                    type="button"
                    className="btn-pill btn-teal"
                    disabled={retrainBusy}
                    onClick={() => void handleRetrain()}
                  >
                    <Sparkles size={15} />
                    {retrainBusy ? 'Đang huấn luyện lại…' : 'Huấn luyện lại model V3 từ MySQL'}
                  </button>
                </div>
                {retrainNotice && (
                  <p role="status" className="mk-saved">
                    {retrainNotice}
                  </p>
                )}

                {lastRetrain?.status === 'retrained' && lastRetrain.metrics && (
                  <div className="mk-v3-banner">
                    <strong>
                      Kết quả Retrain: {lastRetrain.candidate_model_version} (
                      {lastRetrain.activated ? 'Đã kích hoạt' : 'Chưa kích hoạt'})
                    </strong>
                    <small>
                      Phản hồi vận hành: Rule NDCG@5 = {lastRetrain.metrics.operational_rule_ndcg5} → Trước AI ={' '}
                      {lastRetrain.metrics.operational_before_ai_ndcg5} → Sau Retrain ={' '}
                      <b>{lastRetrain.metrics.operational_after_ai_ndcg5}</b> · Giữ chất lượng Cold-start:{' '}
                      {lastRetrain.metrics.cold_start_before_ndcg5} →{' '}
                      <b>{lastRetrain.metrics.cold_start_after_ndcg5}</b>
                    </small>
                  </div>
                )}

                {liveHistory.length > 0 && (
                  <div className="admin-table-wrap">
                    <table className="check-table">
                      <thead>
                        <tr>
                          <th>Phiên bản</th>
                          <th>Dữ liệu MySQL</th>
                          <th>Rule NDCG@5</th>
                          <th>AI trước</th>
                          <th>AI sau retrain</th>
                          <th>Cold-start</th>
                          <th>Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {liveHistory.slice(0, 5).map((run) => (
                          <tr key={run.candidate_model_version}>
                            <td>
                              <code>{run.candidate_model_version}</code>
                            </td>
                            <td>
                              {run.operational_data?.used_training_rows} dòng ·{' '}
                              {run.operational_data?.informative_queries} truy vấn
                            </td>
                            <td>{run.metrics?.operational_rule_ndcg5}</td>
                            <td>{run.metrics?.operational_before_ai_ndcg5}</td>
                            <td>
                              <b>{run.metrics?.operational_after_ai_ndcg5}</b>
                            </td>
                            <td>{run.metrics?.cold_start_after_ndcg5}</td>
                            <td>{run.activated ? 'Đang chạy / Đã duyệt' : 'Ứng viên'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <div className="two-col-grid">
                {offline && (
                  <section className="panel-card">
                    <span className="eyebrow-tag">TIÊU CHÍ 1 · AI VƯỢT TRỘI NON-AI / RULE-BASED</span>
                    <h2>So sánh ngoại tuyến ({offline.test_queries} truy vấn user mới)</h2>
                    <div className="admin-table-wrap">
                      <table className="check-table">
                        <thead>
                          <tr>
                            <th>Phương pháp</th>
                            <th>NDCG@5</th>
                            <th>NDCG@10</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(offline.metrics).map(([name, m]) => (
                            <tr key={name}>
                              <td>
                                <b>{name}</b>
                              </td>
                              <td>{m['ndcg@5'].toFixed(4)}</td>
                              <td>{m['ndcg@10'].toFixed(4)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {qa && (
                      <p className="muted-line">
                        QA {qa.profile_count} hồ sơ: <b>{qa.status_counts.assembled}/{qa.profile_count}</b> ghép đủ,{' '}
                        <b>{Object.keys(qa.violation_counts || {}).length}</b> vi phạm, độ phủ{' '}
                        {qa.selected_catalog_exercises}/{qa.catalog_size} bài.
                      </p>
                    )}
                  </section>
                )}

                {drift && (
                  <section className="panel-card">
                    <span className="eyebrow-tag">TIÊU CHÍ 2 · THÍCH ỨNG DRIFT THEO THỜI GIAN</span>
                    <h2>Kiểm chứng 4 kịch bản biến động</h2>
                    <div className="admin-table-wrap">
                      <table className="check-table">
                        <thead>
                          <tr>
                            <th>Kịch bản Drift</th>
                            <th>Rule NDCG@5</th>
                            <th>AI V3 NDCG@5</th>
                            <th>Vi phạm</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>1. Gym → Home (Body Only)</td>
                            <td>{drift.scenario_1_environment_drift.post_drift_home['rule_ndcg@5']}</td>
                            <td>
                              <b>{drift.scenario_1_environment_drift.post_drift_home['ai_v3_ndcg@5']}</b>
                            </td>
                            <td>{drift.scenario_1_environment_drift.post_drift_home.equipment_violations}</td>
                          </tr>
                          <tr>
                            <td>2A. Đổi BMI & mục tiêu</td>
                            <td>
                              {drift.scenario_2_body_state_and_injury_drift.bmi_and_goal_shift.post_healthy_bmi_muscle_gain['rule_ndcg@5']}
                            </td>
                            <td>
                              <b>
                                {drift.scenario_2_body_state_and_injury_drift.bmi_and_goal_shift.post_healthy_bmi_muscle_gain['ai_v3_ndcg@5']}
                              </b>
                            </td>
                            <td>0</td>
                          </tr>
                          <tr>
                            <td>2B. Chấn thương gối / lưng dưới</td>
                            <td>
                              {drift.scenario_2_body_state_and_injury_drift.sudden_injury.knee['rule_ndcg@5']} /{' '}
                              {drift.scenario_2_body_state_and_injury_drift.sudden_injury.lower_back['rule_ndcg@5']}
                            </td>
                            <td>
                              <b>
                                {drift.scenario_2_body_state_and_injury_drift.sudden_injury.knee['ai_v3_ndcg@5']} /{' '}
                                {drift.scenario_2_body_state_and_injury_drift.sudden_injury.lower_back['ai_v3_ndcg@5']}
                              </b>
                            </td>
                            <td>
                              {drift.scenario_2_body_state_and_injury_drift.sudden_injury.knee.contraindicated_part_violations +
                                drift.scenario_2_body_state_and_injury_drift.sudden_injury.lower_back.contraindicated_part_violations}
                            </td>
                          </tr>
                          <tr>
                            <td>3. Concept Drift (Time-Decay)</td>
                            <td>
                              {(
                                drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_ndcg@5_final'] -
                                drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_vs_rule_final_ndcg@5']
                              ).toFixed(4)}
                            </td>
                            <td>
                              <b>
                                {drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_ndcg@5_shock']} →{' '}
                                {drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_ndcg@5_final']}
                              </b>
                            </td>
                            <td>0</td>
                          </tr>
                          <tr>
                            <td>4. Catalog Drift (+{drift.scenario_4_catalog_drift_zero_shot.new_unseen_exercises_added} bài zero-shot)</td>
                            <td>{drift.scenario_4_catalog_drift_zero_shot['rule_ndcg@5']}</td>
                            <td>
                              <b>{drift.scenario_4_catalog_drift_zero_shot['ai_v3_zero_shot_ndcg@5']}</b>
                            </td>
                            <td>{drift.scenario_4_catalog_drift_zero_shot.zero_shot_errors}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </div>

              {fb && (
                <section className="panel-card">
                  <span className="eyebrow-tag">
                    TIÊU CHÍ 3 · THỰC NGHIỆM PHẢN HỒI {fb.rounds} CHU KỲ ({fb.operational_users} USER ·{' '}
                    {fb.total_logged_interactions} LOG)
                  </span>
                  <h2>Tiến trình cải thiện theo phản hồi người dùng</h2>
                  <div className="admin-table-wrap">
                    <table className="check-table">
                      <thead>
                        <tr>
                          <th>Vòng</th>
                          <th>Rule NDCG@5</th>
                          <th>Static AI NDCG@5</th>
                          <th>Feedback V3 NDCG@5</th>
                          <th>Tỷ lệ hoàn thành</th>
                          <th>Hài lòng TB</th>
                          <th>Lặp bài liên tiếp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fb.round_progression.map((r) => (
                          <tr key={r.round}>
                            <td>Vòng {r.round}</td>
                            <td>{r.rule_based['ndcg@5']}</td>
                            <td>{r.static_cold_start_ai['ndcg@5']}</td>
                            <td>
                              <b>{r.feedback_loop_ai['ndcg@5']}</b>
                            </td>
                            <td>{(r.feedback_loop_ai.completion_rate * 100).toFixed(1)}%</td>
                            <td>{r.feedback_loop_ai.mean_satisfaction} / 5</td>
                            <td>{(r.feedback_loop_ai.back_to_back_repeat_rate * 100).toFixed(1)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="muted-line">
                    Giữ nguyên chất lượng Cold-start: Static V2 = <b>{fb.cold_start_retention['static_v2_ndcg@5']}</b>{' '}
                    vs Feedback V3 = <b>{fb.cold_start_retention['feedback_v3_ndcg@5']}</b>.
                  </p>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'requests' && (
        <section className="panel-card">
          <h2>Nhật ký yêu cầu đề xuất ({shownRequestsCount})</h2>
          {apiRequests ? (
            apiRequests.length === 0 ? (
              <p className="muted-line">Chưa có yêu cầu đề xuất nào trong cơ sở dữ liệu.</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="check-table">
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>Tài khoản</th>
                      <th>Lĩnh vực</th>
                      <th>Trạng thái</th>
                      <th>Model</th>
                      <th>Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apiRequests.map((r) => (
                      <Fragment key={r.request_id}>
                        <tr>
                          <td>
                            <code>{r.request_id.slice(0, 12)}…</code>
                          </td>
                          <td>{r.account_email}</td>
                          <td>{r.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</td>
                          <td>
                            <span
                              className={`status-pill ${r.execution_status === 'passed' ? 'active' : 'stopped'}`}
                            >
                              {r.execution_status}
                            </span>
                          </td>
                          <td>
                            <code>{r.model_version}</code>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn-pill btn-outline btn-sm"
                              onClick={() =>
                                setExpandedReq(expandedReq === r.request_id ? null : r.request_id)
                              }
                            >
                              {expandedReq === r.request_id ? 'Ẩn JSON' : 'Xem Snapshot'}
                            </button>
                          </td>
                        </tr>
                        {expandedReq === r.request_id && (
                          <tr>
                            <td colSpan={6}>
                              <pre className="json-snapshot-pre">
                                {typeof r.input_snapshot === 'string'
                                  ? r.input_snapshot
                                  : JSON.stringify(r.input_snapshot, null, 2)}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : requests.length === 0 ? (
            <p className="muted-line">
              Chưa có yêu cầu đề xuất nào được gửi trong phiên làm việc này. Hãy thử chạy ở mục Đề xuất thực đơn hoặc lịch tập.
            </p>
          ) : (
            <div className="admin-table-wrap">
              <table className="check-table">
                <thead>
                  <tr>
                    <th>Mã yêu cầu</th>
                    <th>Lĩnh vực</th>
                    <th>Trạng thái</th>
                    <th>Phiên bản mô hình</th>
                    <th>Tóm tắt</th>
                    <th>Dữ liệu đầu vào</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <Fragment key={r.requestId}>
                      <tr>
                        <td>
                          <code>{r.requestId}</code>
                        </td>
                        <td>{r.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              r.executionStatus === 'passed' ? 'active' : 'stopped'
                            }`}
                          >
                            {r.executionStatus}
                          </span>
                        </td>
                        <td>
                          <code>{r.modelVersion}</code>
                        </td>
                        <td>{r.summary}</td>
                        <td>
                          <button
                            type="button"
                            className="btn-pill btn-outline btn-sm"
                            onClick={() =>
                              setExpandedReq(expandedReq === r.requestId ? null : r.requestId)
                            }
                          >
                            {expandedReq === r.requestId ? 'Ẩn JSON' : 'Xem snapshot'}
                          </button>
                        </td>
                      </tr>
                      {expandedReq === r.requestId && (
                        <tr>
                          <td colSpan={6}>
                            <pre className="json-snapshot-pre">
                              {JSON.stringify(r.inputSnapshot, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'accounts' && (
        <section className="panel-card">
          <h2>Danh sách tài khoản ({shownAccountsCount})</h2>
          <div className="admin-table-wrap">
            <table className="check-table">
              <thead>
                <tr>
                  <th>Tên hiển thị</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {apiAccounts
                  ? apiAccounts.map((acc) => {
                      const locked = Boolean(acc.locked_at);
                      const isSelf = String(acc.account_id) === authSession?.user.id;
                      return (
                        <tr key={acc.account_id}>
                          <td>
                            <b>{acc.display_name}</b>
                          </td>
                          <td>{acc.email}</td>
                          <td>{acc.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}</td>
                          <td>
                            <span className={`status-pill ${locked ? 'stopped' : 'active'}`}>
                              {locked ? 'Đã khóa' : 'Hoạt động'}
                            </span>
                          </td>
                          <td>
                            {!isSelf && (
                              <button
                                type="button"
                                className="btn-pill btn-outline btn-sm"
                                onClick={() => void handleToggleApiLock(acc)}
                              >
                                {locked ? (
                                  <>
                                    <Unlock size={13} /> Mở khóa
                                  </>
                                ) : (
                                  <>
                                    <Lock size={13} /> Khóa
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  : accounts.map((acc) => (
                      <tr key={acc.id}>
                        <td>
                          <b>{acc.name}</b>
                        </td>
                        <td>{acc.email}</td>
                        <td>{acc.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}</td>
                        <td>
                          <span className={`status-pill ${acc.locked ? 'stopped' : 'active'}`}>
                            {acc.locked ? 'Đã khóa' : 'Hoạt động'}
                          </span>
                        </td>
                        <td>
                          {acc.id !== user?.id && (
                            <button
                              type="button"
                              className="btn-pill btn-outline btn-sm"
                              onClick={() =>
                                setAccounts(toggleAccountLock(acc.id, 'Khóa tạm thời từ màn hình quản trị'))
                              }
                            >
                              {acc.locked ? (
                                <>
                                  <Unlock size={13} /> Mở khóa
                                </>
                              ) : (
                                <>
                                  <Lock size={13} /> Khóa
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'ml' && (
        <div className="stack-col">
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Trạng thái backend &amp; mô-đun học máy</h2>
                <p className="muted-line">
                  Dành cho kiểm tra kỹ thuật / bảo vệ đồ án — hoàn toàn ẩn khỏi giao diện người dùng cuối.
                </p>
              </div>
              <span className="panel-icon">
                <Cpu size={18} />
              </span>
            </div>

            {health ? (
              <div className="snapshot-totals-strip">
                <span>
                  API: <b>{health.status}</b>
                </span>
                <span>
                  Engine: <b>{health.intelligence_engine}</b>
                </span>
                <span>
                  Nutrition mode: <code>{health.nutrition_ai_mode}</code>
                </span>
                <span>
                  Workout mode: <code>{health.workout_ai_mode}</code>
                </span>
              </div>
            ) : (
              <p className="muted-line">Chưa kết nối được API `/api/health`.</p>
            )}

            {mlStatus && (
              <div className="admin-ml-grid">
                {mlStatus.modules.map((mod) => (
                  <article key={mod.name} className="admin-ml-card">
                    <div className="admin-ml-top">
                      <b>{mod.name}</b>
                      <span className="status-pill active">{mod.status}</span>
                    </div>
                    <small>
                      Version: <code>{mod.model_version || mod.version}</code>
                    </small>
                    {mod.pipeline && <small>Pipeline: {mod.pipeline}</small>}
                    {mod.checksum && (
                      <small>
                        Artifact: <code>{mod.artifact}</code> (SHA-256: <code>{mod.checksum}</code>)
                      </small>
                    )}
                    {mod.training_samples && (
                      <small>
                        Samples: sentiment={mod.training_samples.sentiment}, topic={mod.training_samples.topic}
                      </small>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Phản hồi đã phân loại ({feedbacksWithPlans.length})</h2>
                <p className="muted-line">
                  Kết quả phân tích cảm xúc và chủ đề bằng pipeline TF-IDF + Linear SVC.
                </p>
              </div>
              <span className="panel-icon">
                <MessageSquare size={18} />
              </span>
            </div>

            {feedbacksWithPlans.length === 0 ? (
              <p className="muted-line">
                Chưa có nhận xét kế hoạch nào. Hãy gửi đánh giá ở trang Kế hoạch của tôi để xem kết quả phân loại.
              </p>
            ) : (
              <div className="admin-table-wrap">
                <table className="check-table">
                  <thead>
                    <tr>
                      <th>Kế hoạch</th>
                      <th>Điểm</th>
                      <th>Nội dung</th>
                      <th>Cảm xúc</th>
                      <th>Chủ đề</th>
                      <th>Độ tin cậy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feedbacksWithPlans.map((p) => {
                      const a = p.feedback?.analysis;
                      return (
                        <tr key={p.planId}>
                          <td>{p.periodLabel}</td>
                          <td>{p.feedback?.rating}/5</td>
                          <td>{p.feedback?.comment || '—'}</td>
                          <td>
                            {a ? (
                              <span
                                className={`status-pill ${
                                  a.sentiment === 'positive'
                                    ? 'active'
                                    : a.sentiment === 'negative'
                                    ? 'stopped'
                                    : 'preview'
                                }`}
                              >
                                {a.sentimentLabel}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>{a?.topicLabel || '—'}</td>
                          <td>{a ? `${Math.round(a.confidence * 100)}%` : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
