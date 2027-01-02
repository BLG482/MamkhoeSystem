import { useState } from 'react';
import {
  ChartNoAxesCombined, ChevronDown, Clock3, Dumbbell, History, Info, ListChecks,
  MessageSquareText, RefreshCw, RotateCcw, SlidersHorizontal, Sparkles, Users,
} from 'lucide-react';
import type { AdminAiStatus, RetrainReport } from '../../api/health';
import '../../styles/admin-workout-ai.css';

export type WorkoutAiAction = 'train' | 'reload' | 'rollback' | null;

type Props = {
  status: AdminAiStatus;
  busy: WorkoutAiAction;
  notice: string;
  lastRun: RetrainReport | null;
  decayRate: number;
  sampleDecay: number;
  autoActivate: boolean;
  setDecayRate: (value: number) => void;
  setSampleDecay: (value: number) => void;
  setAutoActivate: (value: boolean) => void;
  onTrain: () => void;
  onReload: () => void;
  onRollback: () => void;
};

const number = new Intl.NumberFormat('vi-VN');
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function trainedAt(run: RetrainReport) {
  const date = Date.parse(run.trained_at_utc ?? '');
  return Number.isFinite(date) ? dateTime.format(date) : 'Chưa rõ thời gian';
}

const reasons: Record<string, string> = {
  insufficient_users: 'Chưa đủ 5 người dùng để tách nhóm đánh giá độc lập.',
  cold_below_minimum: 'Điểm cho người dùng mới dưới 0,88.',
  cold_regression: 'Điểm cho người dùng mới giảm.',
  live_regression: 'Điểm trên nhóm đánh giá giảm.',
};

function runStatus(run: RetrainReport, active: string) {
  if (run.candidate_model_version === active) return ['active', 'Đang sử dụng'];
  if (run.activated) return ['past', 'Đã từng áp dụng'];
  if (run.activation_blockers?.includes('insufficient_users')) return ['warning', 'Thiếu dữ liệu đánh giá'];
  if (run.quality_gate_passed === false) return ['warning', 'Chưa đạt chuẩn'];
  return ['past', 'Chưa áp dụng'];
}

function RunDetails({ run }: { run: RetrainReport }) {
  const data = run.operational_data;
  const scores = run.metrics;
  return (
    <div className="wai-run-detail">
      {run.activation_blockers?.map((reason) => <p key={reason}>{reasons[reason] ?? reason}</p>)}
      {run.eval_scope === 'operational_feedback_in_sample_small_cohort' && (
        <p>Điểm phản hồi được tính trên chính dữ liệu huấn luyện.</p>
      )}
      {data && (
        <p>
          Nhận {data.received_rows} phản hồi từ {data.unique_users} người dùng, dùng {data.used_training_rows} dòng để huấn luyện.
          {!!data.held_out_users && ` Tách riêng ${data.held_out_users} người để đánh giá.`}
        </p>
      )}
      {scores && (
        <dl className="wai-scores">
          <div><dt>Quy tắc · NDCG@5</dt><dd>{scores.operational_rule_ndcg5}</dd></div>
          <div><dt>Phản hồi · NDCG@5</dt>
            <dd>{scores.operational_before_ai_ndcg5} → {scores.operational_after_ai_ndcg5}</dd></div>
          <div><dt>Người dùng mới · NDCG@5</dt>
            <dd>{scores.cold_start_before_ndcg5} → {scores.cold_start_after_ndcg5}</dd></div>
        </dl>
      )}
    </div>
  );
}

function TrainingHistory({ history, active }: { history: RetrainReport[]; active: string }) {
  const [all, setAll] = useState(false);
  return (
    <section className="admin-flat-card wai-history">
      <div className="wai-row">
        <h2>Lịch sử huấn luyện</h2>
        {history.length > 5 && (
          <button className="wai-link" type="button" onClick={() => setAll(!all)}>
            {all ? 'Thu gọn' : `Xem tất cả (${history.length})`}
          </button>
        )}
      </div>
      {!history.length ? (
        <div className="wai-empty">
          <History size={24} aria-hidden="true" />
          <div><strong>Chưa có lần huấn luyện lại nào</strong>
            <p>Phiên bản, thời gian và kết quả sẽ xuất hiện ở đây sau lần huấn luyện đầu tiên.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="wai-run wai-run-head" aria-hidden="true">
            <span>Phiên bản</span><span>Thời gian</span><span>Dữ liệu huấn luyện</span><span>Trạng thái</span>
          </div>
          {(all ? history : history.slice(0, 5)).map((run) => {
            const [tone, label] = runStatus(run, active);
            const rows = run.operational_data?.used_training_rows;
            return (
              <details key={run.candidate_model_version ?? run.trained_at_utc}>
                <summary className="wai-run">
                  <strong>{run.candidate_model_version || 'Chưa rõ phiên bản'}</strong>
                  <span>{trainedAt(run)}</span>
                  <span>{rows == null ? '—' : `${number.format(rows)} phản hồi`}</span>
                  <span className="wai-badge" data-tone={tone}>{label}</span>
                  <ChevronDown size={16} aria-hidden="true" />
                </summary>
                <RunDetails run={run} />
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}

export function AdminWorkoutAi(props: Props) {
  const { status, busy, notice, lastRun, autoActivate } = props;
  const { active_model: model, operational_feedback: feedback, reports } = status;
  const history = reports.live_retrain_history ?? [];
  const [confirmRollback, setConfirmRollback] = useState(false);
  const stats = [
    { Icon: Dumbbell, label: 'Kho bài tập', value: number.format(model.catalog_size), unit: 'bài' },
    { Icon: MessageSquareText, label: 'Phản hồi đủ điều kiện',
      value: number.format(feedback.consented_eligible_rows), unit: '/ ' + number.format(feedback.total_workout_feedback_rows) },
    { Icon: Users, label: 'Người đóng góp', value: number.format(feedback.consented_users), unit: 'người' },
    { Icon: Clock3, label: 'Huấn luyện gần nhất', value: history.length ? trainedAt(history[0]) : 'Chưa huấn luyện lại' },
  ];
  return (
    <div className="wai">
      <section className="admin-flat-card wai-overview">
        <div className="wai-row">
          <div className="wai-title">
            <h2>Đề xuất bài tập</h2>
            <span className="wai-badge" data-tone="active">Đang hoạt động</span>
            <span className="wai-version">Phiên bản {model.model_version}</span>
          </div>
          <button className="wai-link" type="button" disabled={!!busy} onClick={props.onReload}>
            <RefreshCw size={14} /> {busy === 'reload' ? 'Đang nạp…' : 'Nạp lại danh mục'}
          </button>
        </div>
        <dl className="wai-stats">
          {stats.map(({ Icon, label, value, unit }) => (
            <div key={label}>
              <dt><Icon size={16} aria-hidden="true" />{label}</dt>
              <dd>{value} {unit && <small>{unit}</small>}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="admin-flat-card wai-update" aria-busy={!!busy}>
        <div className="wai-row">
          <div className="wai-copy">
            <h2>Cập nhật mô hình</h2>
            <p>Chỉ sử dụng phản hồi của người dùng đã đồng ý chia sẻ.
              {autoActivate
                ? ' Hệ thống tự áp dụng phiên bản mới khi đạt chuẩn chất lượng.'
                : ' Phiên bản mới chỉ được đánh giá. Hệ thống sẽ giữ phiên bản đang dùng.'}</p>
          </div>
          <div className="wai-actions">
            <button type="button" className="admin-btn-primary" disabled={!!busy} onClick={() => {
              setConfirmRollback(false);
              props.onTrain();
            }}>
              <Sparkles size={16} /> {busy === 'train' ? 'Đang huấn luyện…' : 'Huấn luyện lại'}
            </button>
            <button type="button" className="admin-btn-outline" disabled={!!busy}
              aria-expanded={confirmRollback} onClick={() => setConfirmRollback(!confirmRollback)}>
              <RotateCcw size={15} /> {busy === 'rollback' ? 'Đang khôi phục…' : 'Khôi phục bản gốc'}
            </button>
          </div>
        </div>
        {confirmRollback && (
          <div className="wai-row wai-confirm">
            <p>Thay phiên bản đang dùng bằng phiên bản gốc v3.0?</p>
            <div className="wai-actions">
              <button type="button" className="admin-btn-outline" onClick={() => setConfirmRollback(false)}>Hủy</button>
              <button type="button" className="admin-btn-primary" disabled={!!busy}
                onClick={() => { setConfirmRollback(false); props.onRollback(); }}>Xác nhận khôi phục</button>
            </div>
          </div>
        )}
        {notice && (
          <div className="wai-notice" role="status">
            <strong>{notice}</strong>
            {lastRun?.status === 'retrained' && <RunDetails run={lastRun} />}
          </div>
        )}
        {feedback.consented_users < 5 && (
          <div className="wai-hint">
            <Info size={16} aria-hidden="true" />
            <p>{feedback.consented_eligible_rows < 2 && 'Chưa đủ phản hồi để huấn luyện. '}
              Cần ít nhất 5 người dùng có phản hồi phù hợp để đánh giá độc lập và tự áp dụng phiên bản mới.</p>
          </div>
        )}
        <details className="wai-fold">
          <summary><SlidersHorizontal size={17} />Cấu hình nâng cao<ChevronDown size={16} /></summary>
          <fieldset disabled={!!busy} className="mk-retrain-controls">
            <label>Time-Decay lịch sử (λ)
              <input type="number" min="0" max="5" step="0.05" value={props.decayRate}
                onChange={(e) => props.setDecayRate(Number(e.target.value))} />
            </label>
            <label>Sample-Decay theo thời gian
              <input type="number" min="0" max="5" step="0.05" value={props.sampleDecay}
                onChange={(e) => props.setSampleDecay(Number(e.target.value))} />
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={autoActivate} onChange={(e) => props.setAutoActivate(e.target.checked)} />
              Tự áp dụng khi đạt chuẩn
            </label>
          </fieldset>
          <p>Cần ít nhất 5 người dùng đủ điều kiện. NDCG@5 cho người dùng mới (cold-start) phải đạt từ 0,88.
            Cả điểm cold-start và điểm trên nhóm đánh giá riêng đều phải bằng hoặc cao hơn phiên bản đang dùng.</p>
          <p className="wai-meta">{model.feature_count} đặc trưng · Học từ lịch sử {model.uses_feedback_history ? 'đang bật' : 'đang tắt'}
            {' · '}λ mặc định {model.default_decay_rate} · Thư mục <code>{model.model_dir}</code>
            {model.catalog_drift && (model.catalog_drift.zero_shot_supported ? ' · Hỗ trợ zero-shot' : ' · Chưa hỗ trợ zero-shot')}</p>
        </details>
      </section>

      <TrainingHistory history={history} active={model.model_version} />
      <WorkoutReports reports={reports} />
    </div>
  );
}

function DriftResults({ drift }: { drift: NonNullable<AdminAiStatus['reports']['drift']> }) {
  const home = drift.scenario_1_environment_drift.post_drift_home;
  const body = drift.scenario_2_body_state_and_injury_drift;
  const goal = body.bmi_and_goal_shift.post_healthy_bmi_muscle_gain;
  const { knee, lower_back: back } = body.sudden_injury;
  const recovery = drift.scenario_3_concept_drift_time_decay.recovery_summary;
  const catalog = drift.scenario_4_catalog_drift_zero_shot;
  const final = recovery['time_decay_ndcg@5_final'];
  const rows = [
    ['1 · Từ phòng tập về nhà', home['rule_ndcg@5'], home['ai_v3_ndcg@5'], home.equipment_violations],
    ['2 · Thay đổi BMI và mục tiêu', goal['rule_ndcg@5'], goal['ai_v3_ndcg@5'], '—'],
    ['2 · Chấn thương gối', knee['rule_ndcg@5'], knee['ai_v3_ndcg@5'], knee.contraindicated_part_violations],
    ['2 · Chấn thương lưng dưới', back['rule_ndcg@5'], back['ai_v3_ndcg@5'], back.contraindicated_part_violations],
    ['3 · Thay đổi sở thích', (final - recovery['time_decay_vs_rule_final_ndcg@5']).toFixed(4),
      `${recovery['time_decay_ndcg@5_shock']} → ${final}`, '—'],
    [`4 · Thêm ${catalog.new_unseen_exercises_added} bài mới`, catalog['rule_ndcg@5'],
      catalog['ai_v3_zero_shot_ndcg@5'], catalog.zero_shot_errors],
  ];
  return (
    <div className="admin-table-box">
      <table className="admin-data-table">
        <thead><tr><th>Kịch bản</th><th>Quy tắc · NDCG@5</th><th>AI V3 · NDCG@5</th><th>Vi phạm</th></tr></thead>
        <tbody>
          {rows.map(([label, rule, ai, errors]) => (
            <tr key={label}><td>{label}</td><td>{rule}</td><td><b>{ai}</b></td><td>{errors}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WorkoutReports({ reports }: { reports: AdminAiStatus['reports'] }) {
  const { offline_metrics: offline, feedback_loop: feedback, scenario_summary: qa, drift } = reports;
  return (
    <section className="admin-flat-card wai-reports">
      <details className="wai-fold">
        <summary><ChartNoAxesCombined size={18} />Báo cáo hiệu suất mô hình<ChevronDown size={16} /></summary>
        <p>Điểm dưới đây được đo trên dữ liệu mô phỏng. Để xem kết quả từ phản hồi trên web, mở từng lần huấn luyện trong lịch sử.</p>
        {offline && (
          <>
            <h3>Tiêu chí 1 · So sánh ngoại tuyến trên {number.format(offline.test_queries)} truy vấn</h3>
            <div className="admin-table-box">
              <table className="admin-data-table">
                <thead><tr><th>Phương pháp</th><th>NDCG@5</th><th>NDCG@10</th></tr></thead>
                <tbody>
                  {Object.entries(offline.metrics).map(([name, metrics]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{metrics['ndcg@5'].toFixed(4)}</td>
                      <td>{metrics['ndcg@10'].toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {feedback && (
          <>
            <h3>Tiêu chí 3 · Học từ phản hồi qua {feedback.rounds} vòng</h3>
            <p>{number.format(feedback.total_logged_interactions)} lượt tương tác của {feedback.operational_users} người dùng mô phỏng.
              Điểm NDCG@5 cho người dùng mới đạt {feedback.cold_start_retention['feedback_v3_ndcg@5']} ở V3
              và {feedback.cold_start_retention['static_v2_ndcg@5']} ở V2.</p>
            <div className="admin-table-box">
              <table className="admin-data-table">
                <thead><tr>
                  <th>Vòng</th><th>Quy tắc · NDCG@5</th><th>AI cố định</th><th>AI học phản hồi</th>
                  <th>Hoàn thành</th><th>Hài lòng</th><th>Lặp bài</th>
                </tr></thead>
                <tbody>
                  {feedback.round_progression.map((round) => (
                    <tr key={round.round}>
                      <td>{round.round}</td><td>{round.rule_based['ndcg@5']}</td>
                      <td>{round.static_cold_start_ai['ndcg@5']}</td>
                      <td><b>{round.feedback_loop_ai['ndcg@5']}</b></td>
                      <td>{(round.feedback_loop_ai.completion_rate * 100).toFixed(1)}%</td>
                      <td>{round.feedback_loop_ai.mean_satisfaction} / 5</td>
                      <td>{(round.feedback_loop_ai.back_to_back_repeat_rate * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {!offline && !feedback && <p>Chưa có báo cáo hiệu suất.</p>}
      </details>
      <details className="wai-fold">
        <summary><ListChecks size={18} />Chi tiết đánh giá và kiểm thử<ChevronDown size={16} /></summary>
        {qa && (
          <p>Ghép đủ lịch cho {qa.status_counts.assembled ?? 0}/{qa.profile_count} hồ sơ kiểm thử.
            Tổng số vi phạm ghi nhận là {Object.values(qa.violation_counts ?? {}).reduce((sum, count) => sum + count, 0)}.</p>
        )}
        {drift ? (
          <>
            <h3>Tiêu chí 2 · Bốn kịch bản biến động dữ liệu (Drift)</h3>
            <DriftResults drift={drift} />
          </>
        ) : <p>Chưa có kết quả kiểm thử biến động dữ liệu.</p>}
      </details>
    </section>
  );
}
