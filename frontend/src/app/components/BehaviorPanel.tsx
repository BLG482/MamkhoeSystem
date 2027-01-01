import { useEffect, useState } from 'react';
import { BarChart3, ChevronDown, Fingerprint, ScanLine } from 'lucide-react';
import { api, session, type Bundle } from '../../api/health';
import '../../styles/behavior.css';

type Week = { start: string; end: string; meals: number; training: number; observed: number };
type Pattern = {
  context: string; action: string; hits: number; base: number;
  support: number; confidence: number; lift: number;
};
type Check = {
  label: string; days: number;
  anomaly: null | { day: string; unit: string; value: number; median: number; previous: number };
};
const clusterNotes = {
  not_enabled: 'Bạn chưa bật chia sẻ phản hồi để huấn luyện. Nhật ký cá nhân vẫn được phân tích riêng.',
  insufficient_history: 'Cần ít nhất 5 đánh giá có kết quả từ 3 buổi tập sau khi đồng ý chia sẻ.',
  insufficient_cohort: 'Chưa đủ người tham gia hoặc các nhóm còn quá giống nhau để phân nhóm.',
};
type Report = {
  start: string; today: string; observed: number; weeks: Week[];
  rules: Pattern[]; min_days: number; checks: Check[]; min_observations: number;
  cluster: { status: keyof typeof clusterNotes } |
    { status: 'ready'; label: string; samples: number; completed: number };
};

const day = (date: string) => date.slice(5).split('-').reverse().join('/');
const number = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 });

function WeekChart({ weeks }: { weeks: Week[] }) {
  const [index, select] = useState(weeks.length - 1);
  const selected = weeks[index];
  const previous = weeks[index - 1];
  const change = (key: 'meals' | 'training') => {
    if (!previous?.observed || !selected.observed) return '';
    const delta = selected[key] - previous[key];
    return delta === 0 ? ' · như tuần trước' : ` · ${delta > 0 ? '+' : '−'}${Math.abs(delta)} ngày`;
  };
  return (
    <div className="habit-chart">
      <header><b>{day(selected.start)} – {day(selected.end)}</b><span>Chọn tuần để so sánh</span></header>
      <div className="habit-bars" role="group" aria-label="Chọn tuần">
        {weeks.map((w, i) => (
          <button key={w.start} type="button" aria-pressed={index === i} onClick={() => select(i)}
            aria-label={`Tuần ${day(w.start)} đến ${day(w.end)}, ${w.meals} ngày ghi ăn, ${w.training} ngày tập`}>
            <span>
              <i style={{ height: `${w.meals / 7 * 100}%` }} />
              <i style={{ height: `${w.training / 7 * 100}%` }} />
            </span>{day(w.start)}
          </button>
        ))}
      </div>
      <div className="habit-legend" aria-live="polite">
        <span>Ghi bữa ăn <b>{selected.meals}/7</b>{change('meals')}</span>
        <span>Ghi tập <b>{selected.training}/7</b>{change('training')}</span>
      </div>
      <p>{!selected.observed ? 'Tuần này chưa có nhật ký.' : previous?.observed
        ? 'So với 7 ngày liền trước. Ngày tập một phần vẫn được tính là có tập.'
        : 'Chưa có dữ liệu tuần trước để so sánh.'}</p>
    </div>
  );
}

function Results({ report }: { report: Report }) {
  const { cluster, rules, observed, checks } = report;
  const alerts = checks.filter(c => c.anomaly);
  return <>
    <div className="habit-columns">
      <div>
        <h3>Số ngày ghi nhật ký</h3>
        <p>{observed} ngày có ghi nhận từ {day(report.start)} đến {day(report.today)}, tính cả hôm nay.</p>
        <WeekChart weeks={report.weeks} />
      </div>
      <div>
        <h3>Thói quen lặp lại</h3>
        {rules.length ? <>
          {rules.map(r => <div className="habit-rule" key={r.action}>
            <strong>{r.context} · {r.action}</strong>
            <p>{r.hits}/{r.base} ngày có nhật ký trong nhóm này ({Math.round(r.confidence * 100)}%).
              Tần suất gấp {number(r.lift)} lần mức chung trên {observed} ngày có ghi nhận.</p>
          </div>)}
          <p>Chỉ phản ánh nhật ký đã ghi. Ngày trống không được tính là bỏ bữa hoặc nghỉ tập.</p>
        </> : <p>{observed < report.min_days
          ? `Cần thêm ${report.min_days - observed} ngày có nhật ký để bắt đầu tìm quy luật.`
          : 'Chưa có thói quen nào lặp lại đủ thường xuyên để kết luận.'}</p>}
        <h3><Fingerprint size={18} /> Nhóm thói quen tập luyện</h3>
        {cluster.status === 'ready' ? <>
          <strong>{cluster.label}</strong>
          <p>Bạn hoàn thành {cluster.completed}/{cluster.samples} bài có phản hồi đủ điều kiện. Nhóm dựa trên kết quả tập của những người đã đồng ý chia sẻ.</p>
        </> : <p>{clusterNotes[cluster.status]}</p>}
      </div>
    </div>
    <div className="habit-checks">
      <h3><ScanLine size={18} /> Kiểm tra số liệu mới nhất</h3>
      {alerts.map(({ label, anomaly: a }) => a && <p className="habit-alert" key={label}>
        <strong>{label} ngày {day(a.day)} · {number(a.value)} {a.unit}</strong>
        {' '}Trung vị của {a.previous} ngày trước có số liệu là {number(a.median)} {a.unit}. Hãy kiểm tra lại giá trị đã nhập. Hệ thống giữ nguyên bản ghi.
      </p>)}
      {!alerts.length && <p>{checks.some(c => c.days >= report.min_observations)
        ? 'Chưa phát hiện giá trị khác thường ở các mục đủ dữ liệu.'
        : `Cần ít nhất ${report.min_observations} ngày có số liệu cho từng mục.`}</p>}
      <div>{checks.map(c => <span key={c.label}>{c.label} · {c.days} ngày
        {c.days < report.min_observations ? ' (chưa đủ)' : c.anomaly ? ' (cần xem lại)' : ''}</span>)}</div>
    </div>
    <details className="habit-method">
      <summary>Cách tính và giới hạn dữ liệu</summary>
      <p>Apriori tìm các cặp ngày và hành vi xuất hiện ít nhất 4 lần, chiếm từ 10% số ngày có ghi nhận. Tần suất trong nhóm ngày phải đạt 70% và gấp ít nhất 1,25 lần mức chung.</p>
      {rules.map(r => <p key={r.action}>{r.context} · {r.action} chiếm {number(r.support * 100)}% tổng số ngày có nhật ký.</p>)}
      <p>K-Means phân 3 nhóm theo tỷ lệ hoàn thành, tập một phần và bỏ qua. Cần ít nhất 12 người đủ điều kiện. Nhóm này độc lập với nhóm tham khảo trong báo cáo 7 ngày.</p>
      <p>Isolation Forest đối chiếu số đo cuối ngày, tổng số phút tập hoặc mức tạ cao nhất của hiệp chính đã hoàn thành. Tối đa 3 bài có nhiều ngày ghi tạ nhất được xét riêng.</p>
      <p>Phần phản hồi dùng SVM để ước tính cảm xúc và chủ đề từ nhận xét có văn bản trong tối đa 20 đánh giá gần nhất, không giới hạn ở 8 tuần. Mô hình có thể hiểu sai ngữ cảnh.</p>
    </details>
  </>;
}

export function BehaviorPanel({ bundle, today }: { bundle: Bundle; today: string }) {
  const token = session()?.token;
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ bundle: Bundle; token: string; today: string; data?: Report }>();
  const current = result && result.bundle === bundle && result.token === token && result.today === today
    ? result : undefined;
  useEffect(() => {
    if (!open || !token) return;
    let live = true;
    setResult(undefined);
    api<Report>('/progress/behavior').then(data => {
      if (data.today !== today || data.weeks?.length !== 8) throw new Error();
      if (live) setResult({ bundle, token, today, data });
    }).catch(() => {
      if (live) setResult({ bundle, token, today });
    });
    return () => { live = false; };
  }, [open, token, today, bundle, attempt]);
  return (
    <section className="habit-panel" aria-label="Phân tích hành vi">
      <button type="button" className="habit-open" aria-expanded={open} aria-controls="habit-body"
        onClick={() => { setResult(undefined); setOpen(!open); }}>
        <BarChart3 size={21} /><b>Thói quen 8 tuần</b>
        <span>{open ? 'Thu gọn' : 'Xem phân tích'}</span><ChevronDown size={18} />
      </button>
      <div id="habit-body" hidden={!open}>
        {open && (!current ? <p role="status">Đang phân tích nhật ký…</p>
          : current.data ? <Results report={current.data} />
          : <p role="alert">Chưa tải được phân tích. <button type="button" className="btn-pill btn-outline btn-sm"
              onClick={() => setAttempt(a => a + 1)}>Thử lại</button></p>)}
      </div>
    </section>
  );
}
