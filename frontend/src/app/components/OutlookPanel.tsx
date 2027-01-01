import { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, ChevronDown, Scale } from 'lucide-react';
import { Link } from 'react-router';
import { api, session, type Bundle } from '../../api/health';
import '../../styles/outlook.css';

const levels = {
  high: 'Nguy cơ gián đoạn cao', watch: 'Nhịp ghi đang giảm', low: 'Nguy cơ gián đoạn thấp',
  paused: 'Đang tạm ngưng ghi', returned: 'Đã ghi trở lại', recorded: 'Đã ghi hôm nay',
  unknown: 'Chưa rõ xu hướng',
};
const limits = {
  stale: 'Cần một lần cân mới trong 7 ngày gần đây.',
  review: 'Hai lần cân gần nhau chênh lệch lớn. Hãy kiểm tra lại số đo.',
  outside: 'Số đo hoặc ước tính nằm ngoài phạm vi dự báo từ 30 đến 250 kg.',
  insufficient: 'Cần ít nhất 5 ngày cân trong 8 tuần, cách nhau ít nhất 14 ngày từ lần đầu đến lần cuối.',
};
type Model = {
  status: 'not_applicable' | 'insufficient' | 'one_sided' | 'weak' | 'disagree' | 'ready';
  weeks?: number; required?: number; train?: number; validation?: number; forest?: number; logistic?: number;
  driver?: { feature: string; days: number; direction: 'up' | 'down' } | null;
};
type Report = {
  today: string;
  rhythm: { level: keyof typeof levels; recent: number; previous: number; gap: number | null;
    recorded_today: boolean; model: Model };
  weight: { status: keyof typeof limits | 'ready'; count: number; last_day?: string; last_value?: number;
    target?: string; estimate?: number; comparisons?: number; mae?: number | null };
  priorities: { rank: number; title: string; reason: string; action: string; href: string }[];
};

const shortDate = (iso: string) => iso.slice(5).split('-').reverse().join('/');
const decimal = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });

function Explanation({ rhythm, weight }: Report) {
  const m = rhythm.model;
  return <details className="habit-method">
    <summary>Vì sao có kết quả này?</summary>
    <p>Mỗi ngày tạo nhật ký ăn hoặc tập chỉ tính một lần theo giờ Việt Nam, kể cả khi ghi bù hoặc đánh dấu bỏ qua.
      Ngày trống chỉ cho biết chưa có bản ghi mới.</p>
    {m.status === 'insufficient' && <p>Có {m.weeks}/{m.required} tuần đủ điều kiện để so sánh hai mô hình.
      Mỗi tuần cần 28 ngày lịch sử và ít nhất một ngày ghi trong 7 ngày trước khi dự báo.</p>}
    {m.status === 'one_sided' && <p>Chưa có đủ ví dụ cho cả hai trường hợp duy trì và gián đoạn để so sánh mô hình.</p>}
    {m.forest != null && m.logistic != null && <p>Random Forest học từ {m.train} tuần đủ điều kiện. Logistic Regression xét thêm các mốc từng ngày trong giai đoạn học. Cả hai được kiểm tra trên {m.validation} tuần sau đó.
      Độ chính xác cân bằng của Random Forest là {decimal(100*m.forest)}%, của Logistic Regression là {decimal(100*m.logistic)}%.
      Đây là điểm kiểm tra trên lịch sử cá nhân, không phải xác suất bạn sẽ gián đoạn.</p>}
    {m.status === 'weak' && <p>Ít nhất một mô hình có điểm dưới 60% nên dự báo từ mô hình được tạm ẩn.</p>}
    {m.status === 'disagree' && <p>Hai mô hình cho kết quả khác nhau nên hệ thống tạm dùng quy tắc.</p>}
    {m.driver && <p>Yếu tố ảnh hưởng mạnh nhất đến Random Forest là <strong>{m.driver.feature.toLowerCase()} ({m.driver.days} ngày)</strong>.
      Yếu tố này làm mức dự báo {m.driver.direction === 'up' ? 'tăng' : 'giảm'}.</p>}
    {m.status !== 'ready' && ['high','watch','low'].includes(rhythm.level) &&
      <p>Đánh giá theo quy tắc. {rhythm.level === 'high' ? ((rhythm.gap ?? 0) >= 4
        ? 'Đã trống ít nhất 4 ngày liên tiếp sau một tuần ghi từ 3 ngày.'
        : 'Đã trống 3 ngày liên tiếp và số ngày ghi giảm ít nhất 3 ngày so với tuần trước.')
        : rhythm.level === 'watch' ? 'Đã trống ít nhất 3 ngày hoặc số ngày ghi giảm từ 2 ngày so với tuần trước.'
        : 'Có ít nhất 8 ngày ghi trong 4 tuần, trong đó ít nhất 3 ngày thuộc tuần vừa qua.'}</p>}
    {weight.status === 'ready' && <p>Hồi quy Ridge dùng lần cân cuối mỗi ngày trong 8 tuần, ưu tiên số đo gần đây.
      Ước tính cho 7 ngày sau lần cân cuối chỉ phản ánh xu hướng cũ.
      Sai số được tính khi có ít nhất 3 lần đối chiếu với số đo đúng ngày, mỗi lần chỉ dùng dữ liệu có trước.</p>}
  </details>;
}

function Results({ report }: { report: Report }) {
  const { rhythm: r, weight: w, priorities } = report;
  const forecast = ['high', 'low', 'watch'].includes(r.level);
  return <>
    <div className="outlook-cards">
      <div className="outlook-rhythm">
        <span>Nhịp ghi nhật ký · {r.model.status === 'ready' ? 'Hai mô hình đồng thuận' : forecast ? 'Theo quy tắc' : 'Theo lịch sử'}</span>
        <h3>{levels[r.level]}</h3>
        <p>{forecast ? 'Gián đoạn là không tạo nhật ký mới trong 7 ngày tính từ hôm nay.'
          : r.level === 'unknown' ? (r.recorded_today ? 'Hôm nay bạn đã ghi nhật ký. ' : '') + 'Cần thêm lịch sử để nhận diện nhịp ghi.'
          : r.level === 'paused' ? 'Đã qua ' + r.gap + ' ngày trọn vẹn chưa có bản ghi mới.'
          : r.level === 'returned' ? 'Hôm nay bạn đã ghi lại sau ' + r.gap + ' ngày trống.'
          : 'Đã có bản ghi mới trong khoảng dự báo.'}</p>
        <div className="outlook-counts">
          <span>7 ngày đến hôm qua <b>{r.recent}/7</b></span>
          <span>7 ngày trước đó <b>{r.previous}/7</b></span>
        </div>
      </div>
      <div className="outlook-weight">
        <span><Scale size={17}/> Xu hướng cân nặng · {w.count} ngày có số đo</span>
        {w.status === 'ready' ? <>
          <h3>Khoảng {decimal(w.estimate!)} kg ngày {shortDate(w.target!)}</h3>
          <p>Lần cân gần nhất vào {shortDate(w.last_day!)} là {decimal(w.last_value!)} kg.</p>
          <p>{w.mae == null ? 'Chưa đủ lần đối chiếu để tính sai số.'
            : 'Sai số tuyệt đối trung bình ' + decimal(w.mae) + ' kg qua ' + w.comparisons + ' lần đối chiếu trước đây.'}</p>
        </> : <><h3>Chưa thể ước tính</h3><p>{limits[w.status]}</p></>}
      </div>
    </div>
    {priorities.length > 0 && <div className="outlook-actions">
      <h3>Việc nên làm trước</h3>
      {priorities.map((item, index) => <div key={item.rank}>
        <b>{index + 1}</b>
        <div><strong>{item.title}</strong><p>{item.reason}</p></div>
        <Link to={item.href}>{item.action} <ArrowRight size={16}/></Link>
      </div>)}
    </div>}
    <Explanation {...report} />
  </>;
}

export function OutlookPanel({ bundle, today }: { bundle: Bundle; today: string }) {
  const token = session()?.token;
  const [open, setOpen] = useState(false);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ bundle: Bundle; token: string; today: string; data?: Report }>();
  const current = result && result.bundle === bundle && result.token === token && result.today === today
    ? result : undefined;
  useEffect(() => {
    if (!open || !token) return;
    let live = true;
    setResult(undefined);
    api<Report>('/progress/outlook').then(data => {
      if (data.today !== today || !data.rhythm?.model || !data.weight || !Array.isArray(data.priorities)) throw new Error();
      if (live) setResult({ bundle, token, today, data });
    }).catch(() => {
      if (live) setResult({ bundle, token, today });
    });
    return () => { live = false; };
  }, [open, token, today, bundle, attempt]);
  return (
    <section className="habit-panel" aria-label="Dự báo 7 ngày">
      <button type="button" className="habit-open" aria-expanded={open} aria-controls="outlook-body"
        onClick={() => { setResult(undefined); setOpen(!open); }}>
        <CalendarClock size={21} /><b>Dự báo 7 ngày</b>
        <span>{open ? 'Thu gọn' : 'Nhật ký và cân nặng'}</span><ChevronDown size={18} />
      </button>
      <div id="outlook-body" hidden={!open}>
        {open && (!current ? <p role="status">Đang phân tích lịch sử…</p>
          : current.data ? <Results report={current.data} />
          : <p role="alert">Chưa tải được dự báo. <button type="button" className="btn-pill btn-outline btn-sm"
              onClick={() => retry(a => a + 1)}>Thử lại</button></p>)}
      </div>
    </section>
  );
}
