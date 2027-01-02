import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, Compass, MessageSquareText } from 'lucide-react';
import { api, session, type Bundle } from '../../api/health';
import { DiaryInsights } from './DiaryInsights';
import type { WeeklyReport, Completion } from '../../data/weeklyReadiness';

export function useWeeklyReport(bundle: Bundle | null, today: string) {
  const token = session()?.token;
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{
    token: string; bundle: Bundle; today: string; report?: WeeklyReport; failed?: boolean;
  }>();
  useEffect(() => {
    if (!token || !bundle) return;
    let live = true;
    setState(undefined);
    api<WeeklyReport>('/progress/weekly').then(report => {
      if (report.today !== today || !report.feedback || !report.nutrition || !report.workout) {
        throw new Error('Không có báo cáo cho ngày này.');
      }
      if (live) setState({ token, bundle, today, report });
    }).catch(() => {
      if (live) setState({ token, bundle, today, failed: true });
    });
    return () => { live = false; };
  }, [token, bundle, today, retry]);
  const current = state && state.token === token && state.bundle === bundle && state.today === today
    ? state : undefined;
  return { report: current?.report, failed: current?.failed, retry: () => setRetry(n => n + 1) };
}

function CompletionStat({ value, label }: { value: Completion; label: string }) {
  return <div>
    <span>{label}</span>
    <b>{value.due ? `${value.done}/${value.due} · ${Math.round(100 * value.done / value.due)}%` : 'Chưa có lịch'}</b>
    {value.due > 0 && <span>{value.unlogged} chưa ghi · {value.skipped} bỏ qua</span>}
    {value.partial > 0 && <span>{value.partial} tập một phần</span>}
    {value.in_progress > 0 && <span>{value.in_progress} đang tập</span>}
  </div>;
}

export function WeeklyInsights({ state, home = false }: {
  state: ReturnType<typeof useWeeklyReport>; home?: boolean;
}) {
  const { report, failed, retry } = state;
  const wrapper = home ? 'container home-section insights-home-section' : 'panel-card warnings-panel';
  if (!report) return (
    <section className={wrapper} role="status">
      {failed ? <>Chưa tải được báo cáo tuần. <button type="button" className="btn-pill btn-outline btn-sm" onClick={retry}>Thử lại</button></>
        : 'Đang tổng hợp nhật ký 7 ngày…'}
    </section>
  );
  const { persona, notice, feedback, nutrition, workout } = report;
  const short = (d: string) => d.slice(5).split('-').reverse().join('/');
  return (
    <section className={wrapper} aria-label="Báo cáo thói quen">
      <div className="section-head-row">
        <div>
          <h2>{home ? 'Gợi ý theo thói quen của bạn' : 'Lưu ý sức khỏe và thói quen 7 ngày'}</h2>
          <p className="section-lead">Từ {short(report.start)} đến {short(report.today)} · Tính cả hôm nay, chỉ xét kế hoạch đang áp dụng.</p>
        </div>
        {home && <Link to="/tien-do" className="section-more-link">Xem tiến độ và mô phỏng</Link>}
      </div>
      {report.protein_days && <DiaryInsights report={report} home={home} />}
      <div className="insights-band-grid">
        <article className="persona-card">
          <div className="persona-card-top">
            <span className="persona-badge"><Compass size={14} /> Tiến độ theo kế hoạch</span>
            {persona && <span className="persona-bmi">BMI {persona.bmi}</span>}
          </div>
          <h3>{persona?.label ?? 'Chưa đủ dữ liệu phân nhóm'}</h3>
          <p>{persona?.summary ?? notice}</p>
          {persona && <p>Nhóm tham khảo từ mô hình huấn luyện trên dữ liệu mô phỏng.</p>}
          <div className="persona-stats-row">
            <CompletionStat value={nutrition} label="Bữa đã ăn" />
            <CompletionStat value={workout} label="Buổi hoàn thành" />
          </div>
          <p>Bữa ăn tính theo đúng ngày. Buổi tập tính một lần khi đến lịch, kể cả tập sớm hoặc tập bù.</p>
        </article>
        <div className="warning-stack">
          <article className="smart-warning-card sev-info">
            <div className="smart-warning-head"><MessageSquareText size={17} /><h3>Phản hồi của bạn</h3></div>
            {feedback.count ? <>
              <p>{feedback.count} phản hồi gần nhất về kế hoạch, bữa ăn và bài tập.
                {feedback.average != null && <> Điểm trung bình <b>{feedback.average.toLocaleString('vi-VN')}/5</b> từ {feedback.rated} lượt chấm.</>}</p>
              {feedback.topics.length > 0 && <p>Chủ đề ước tính từ nhận xét · {feedback.topics.map(([name, count]) => `${name} (${count})`).join(' · ')}</p>}
              {feedback.sentiment && feedback.topics.length > 0 && <p>
                Cảm xúc ước tính từ văn bản · {feedback.sentiment.positive} tích cực, {feedback.sentiment.neutral} trung lập, {feedback.sentiment.negative} tiêu cực.
              </p>}
            </> : <p>Chưa có đánh giá hoặc nhận xét để tổng hợp.</p>}
            <Link to="/ke-hoach" className="smart-warning-link">Xem kế hoạch →</Link>
          </article>
          {report.prompt && <Link to={report.prompt.href} className="smart-warning-link">{report.prompt.label} →</Link>}
          {report.warnings.slice(0, home ? 2 : undefined).map(w => (
            <article key={w.id} className={`smart-warning-card sev-${w.severity}`}>
              <div className="smart-warning-head">
                {w.severity === 'info' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                <h3>{w.title}</h3>
              </div>
              <p>{w.message}</p>
              <Link to={w.action_route} className="smart-warning-link">{w.action_label} →</Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
