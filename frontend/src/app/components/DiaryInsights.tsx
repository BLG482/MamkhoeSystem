import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Bell, ChartNoAxesCombined, Clock3 } from 'lucide-react';
import { api, session } from '../../api/health';
import type { WeeklyReport } from '../../data/weeklyReadiness';
import './diary-insights.css';

type Habit = { days: number; minute: number | null; recorded_today: boolean };
type Point = { day: string; value: number };
type Exercise = {
  name: string; unit: string; points: Point[]; peak: Point;
  change: number | null; previous: number | null; recent: number | null;
};
type Diary = {
  today: string; days: number; last7: number; prev7: number; food: Habit; workout: Habit;
  quick: number; detailed: number; timed: number; seconds: number; exercises: Exercise[];
};
const short = (date: string) => date.slice(5).split('-').reverse().join('/');
const number = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });

function ExerciseTrend({ exercises }: { exercises: Exercise[] }) {
  const [index, setIndex] = useState(0);
  const item = exercises[index] || exercises[0];
  if (!item) return <div className="diary-trend"><h3>Tiến bộ từng bài</h3>
    <p>Ghi số lần hoặc thời gian của một hiệp hoàn thành để xem lần tập đầu tiên tại đây.</p>
    <Link to="/nhat-ky/tap-luyen">Ghi chi tiết buổi tập →</Link></div>;
  const { points, peak, unit, change, previous, recent } = item;
  const visible = points.slice(-10);
  const last = points[points.length - 1];
  const max = Math.max(...visible.map(p => p.value));
  const status = change == null ? '' : change >= 5 ? 'Tăng' : change <= -5 ? 'Giảm' : 'Ổn định';
  return <div className="diary-trend">
    <div className="diary-heading">
      <h3><ChartNoAxesCombined size={18}/> Tiến bộ từng bài</h3>
      <select aria-label="Chọn bài tập để xem tiến bộ" value={item === exercises[index] ? index : 0}
        onChange={e => setIndex(Number(e.target.value))}>
        {exercises.map((ex, i) => <option key={i} value={i}>{ex.name} · {ex.unit}</option>)}
      </select>
    </div>
    <div className="diary-comparison">
      <div>
        <strong>{number(last.value)} {unit}</strong> ngày {short(last.day)}
        <p>Cao nhất trong 90 ngày · {number(peak.value)} {unit} ({short(peak.day)})</p>
        {change == null || previous == null || recent == null ?
          <p>Cần thêm {6 - points.length} ngày tập bài này để so sánh hai nhóm 3 ngày.</p> :
          <p><b>{status} {change > 0 ? '+' : ''}{number(change)}%</b> · Trung bình 3 ngày tập gần nhất đạt {number(recent)} {unit}, 3 ngày tập trước đạt {number(previous)} {unit}.</p>}
      </div>
      <div className="diary-bars" role="list" ref={el => { if (el) el.scrollLeft = el.scrollWidth; }} aria-label={'Tổng theo ngày tập, đơn vị ' + unit}>
        {visible.map(p => <div role="listitem" key={p.day}>
          <span>{number(p.value)}</span><i style={{height: Math.max(3, 65 * p.value / max)}}/>
          <span>{short(p.day)}</span>
        </div>)}
      </div>
    </div>
    <details><summary>Cách tính xu hướng</summary>
      <p>Biểu đồ hiển thị tối đa 10 ngày tập gần nhất trong 90 ngày. Chỉ cộng hiệp chính hoàn thành của buổi đã tập.
        Tách riêng tổng tạ × số lần, số lần không ghi tạ và số giây. Mức thay đổi dưới 5% theo cả hai chiều được xem là ổn định.
        Khối lượng tập có thể thay đổi theo số hiệp, thời gian nghỉ và lịch tập.</p>
    </details>
  </div>;
}

function Reminders({ data, report }: { data: Diary; report: WeeklyReport }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const local = new Date(now + 7 * 3600000);
  if (local.toISOString().slice(0, 10) !== data.today || data.days < 7) return null;
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const user = session()?.user;
  const items = [
    { habit: data.food, due: report.today_meals.unlogged, title: 'bữa ăn', path: 'an-uong' },
    { habit: data.workout, due: report.today_workout?.unlogged, title: 'buổi tập', path: 'tap-luyen' },
  ];
  return <>{items.map(({ habit, due, title, path }) => {
    const key = 'diary-reminder-' + (user?.id ?? user?.email) + '-' + path;
    const time = habit.minute;
    if (!due || habit.recorded_today || time == null || time > minute || hidden.includes(key)) return null;
    try { if (localStorage.getItem(key) === data.today) return null; } catch { /* Memory only */ }
    const clock = [Math.floor(time / 60), time % 60].map(n => String(n).padStart(2, '0')).join(':');
    return <div className="diary-reminder" key={key}>
      <Bell size={18}/><p>Bạn thường ghi {title} đầu tiên khoảng <b>{clock}</b> theo {habit.days} ngày đã ghi đúng ngày trong 28 ngày qua.
        Hôm nay còn {due} {title} chưa ghi.</p>
      <Link to={'/nhat-ky/' + path}>Ghi ngay</Link>
      <button type="button" onClick={() => {
        setHidden(old => [...old, key]);
        try { localStorage.setItem(key, data.today); } catch { /* Memory only */ }
      }}>Ẩn hôm nay</button>
    </div>;
  })}</>;
}

function guide(d: Diary) {
  if (!d.days) return 'Bắt đầu bằng một bữa ăn hoặc buổi tập. Mỗi ngày có ghi nhận được tính một lần.';
  if (d.days < 7) return 'Ghi thêm ' + (7 - d.days) + ' ngày ăn hoặc tập để xem tần suất theo tuần.';
  const frequency = 'Bạn đã ghi ' + d.last7 + '/7 ngày gần nhất.';
  if (d.days < 14) return frequency + ' Ghi thêm ' + (14 - d.days) + ' ngày để so sánh hai tuần.';
  const comparison = frequency + ' Tuần liền trước có ' + d.prev7 + '/7 ngày.';
  return comparison + (d.days < 30 ? ' Xem những ngày dễ bỏ sót để điều chỉnh thói quen.' :
    ' Dự báo gián đoạn còn phụ thuộc vào số tuần có đủ dữ liệu và kết quả kiểm định.');
}

export function DiaryInsights({ report, home }: { report: WeeklyReport; home: boolean }) {
  const [result, setResult] = useState<{ report: WeeklyReport; data?: Diary }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    api<Diary>('/progress/diary').then(data => {
      if (live) setResult({ report, data: data?.today === report.today && Array.isArray(data.exercises) ? data : undefined });
    }).catch(() => { if (live) setResult({ report }); });
    return () => { live = false; };
  }, [report, retry]);
  if (result?.report !== report) return null;
  const d = result.data;
  if (!d) return home ? null : <button type="button" className="btn-pill btn-outline btn-sm"
    onClick={() => setRetry(n => n + 1)}>Tải lại phân tích nhật ký</button>;
  const n = report.nutrition;
  const recorded = n.due - n.unlogged;
  const count = d.quick + d.detailed;
  return <div className="diary-insights">
    <Reminders data={d} report={report}/>
    <div className="diary-guide"><b>{d.days} ngày có nhật ký trong 90 ngày</b><p>{guide(d)}</p></div>
    {!home && <>
      <div className="diary-quality">
        <div><h3>{n.due ? Math.round(100 * recorded / n.due) + '% bữa đã ghi nhận' : 'Chưa có bữa theo kế hoạch'}</h3>
          <p>{n.done} đã ăn · {n.skipped} bỏ qua · {n.unlogged} chưa ghi</p>
          <p>{report.protein_days?.length ?? 0}/7 ngày ghi đủ bữa và có số liệu đạm. Cần 3 ngày để xét cảnh báo thiếu đạm.</p>
        </div>
        <div><h3><Clock3 size={17}/> {d.timed ? number(d.seconds / 60) + ' phút đã ghi' : 'Chưa ghi thời lượng'}</h3>
          <p>{d.quick} buổi ghi nhanh · {d.detailed} buổi chi tiết</p>
          <p>{count ? d.timed + '/' + count + ' buổi tập thực tế trong 7 ngày có thời lượng.' : 'Chưa có buổi tập thực tế trong 7 ngày.'} <Link to="/nhat-ky/tap-luyen">Mở nhật ký →</Link></p>
        </div>
      </div>
      <ExerciseTrend exercises={d.exercises}/>
    </>}
  </div>;
}
