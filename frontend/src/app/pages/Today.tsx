import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useDesktop } from '../useDesktop';
import { Check, Dumbbell, Plus, Utensils } from 'lucide-react';
import { createFoodLog, deleteRemoteFoodLog, getFoodLogs, getWorkoutLogs, session,
  type RemoteFoodLogsResponse, type RemoteWorkoutLog } from '../../api/health';
import { today } from '../../api/profile';
import type { NutritionPlanData, PlannedMeal, PlannedSession } from '../../types';
import { mealConflicts, plannedItem } from './mealLog';
import { findExistingForSession } from './workoutLogState';

type Props = {
  date: string;
  plan?: NutritionPlanData;
  workout?: { sessions: PlannedSession[] };
  earlyWorkouts?: Record<string, string>;
  day?: RemoteFoodLogsResponse | null;
  workoutError: string;
  loadingWorkout: boolean;
  loadingMeals: boolean;
  foodError: string;
  refresh: () => void;
  showMeal: (meal: PlannedMeal) => void;
};

export function Today({ date, plan, workout, earlyWorkouts, day, refresh, showMeal, workoutError, foodError, loadingWorkout, loadingMeals }: Props) {
  const [training, setTraining] = useState<RemoteWorkoutLog[] | null>();
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<{ id: number; name: string }>();
  const [message, setMessage] = useState('');
  const [syncing, setSyncing] = useState(false);
  const writing = useRef(false);
  const user = session()?.user;
  const desktop = useDesktop();
  useEffect(() => {
    let live = true;
    getWorkoutLogs({ workoutDate: date }).then((rows) => {
      if (live) setTraining(rows);
    }).catch(() => { if (live) setTraining(null); });
    return () => { live = false; };
  }, [date]);
  useEffect(() => { setSyncing(false); }, [day]);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(undefined), 10000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  const meals = plan?.meals || [];
  const keys = new Set(meals.map((m) => m.mealKey.slice(0, 36)));
  const entry = (m: PlannedMeal) => day?.logs.find((l) => l.planned_meal_key === m.mealKey.slice(0, 36));
  const eaten = meals.filter((m) => entry(m)?.result === 'logged').length;
  const next = day && meals.find((m) => !entry(m));
  const conflict = next && day && mealConflicts(next, day.logs, keys).length > 0;
  const scheduled = workout?.sessions.filter((s) => s.scheduledDate === date) || [];
  const summary = day?.summary;
  const total = (value?: number) => value == null ? '—' :
    (summary?.has_unknown_nutrition ? '≥ ' : '') + Math.round(value);
  const calendar = new Date(date + 'T12:00:00').toLocaleDateString('vi-VN',
    { weekday: 'long', day: 'numeric', month: 'long' });

  async function record(remove = false) {
    if (writing.current || syncing || (!remove && !next) || (remove && !undo)) return;
    writing.current = true;
    setBusy(true);
    setMessage('');
    try {
      const latest = await getFoodLogs(date);
      if (today() !== date || session()?.user.id !== user?.id) {
        setMessage('Ngày hoặc tài khoản đã thay đổi. Hãy tải lại trang.');
        return;
      }
      if (remove && undo) {
        if (latest.logs.some((l) => l.food_log_id === undo.id && l.eaten_date.slice(0, 10) === date)) {
          await deleteRemoteFoodLog(undo.id, date);
        }
        setUndo(undefined);
        setMessage('Đã hoàn tác.');
      } else if (next) {
        if (mealConflicts(next, latest.logs, keys).length) {
          setMessage('Bữa này đã có ghi nhận. Hãy kiểm tra nhật ký.');
          return;
        }
        const saved = await createFoodLog({
          eaten_date: date, planned_meal_key: next.mealKey.slice(0, 36),
          result: 'logged', note: next.role + ': ' + next.name,
          replace_existing_planned: false, items: [plannedItem(next)],
        });
        setUndo({ id: saved.food_log_id, name: next.name });
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Hãy kiểm tra lại nhật ký.');
    } finally {
      writing.current = false;
      setBusy(false);
      setSyncing(true);
      refresh();
    }
  }

  return (
    <section className="container daily" aria-label="Hôm nay">
      <div className="daily-heading">
        <h1>Hôm nay</h1>
        <span>{calendar}</span>
        {desktop && <nav className="today-create" aria-label="Tạo kế hoạch">
          <Link className="btn-pill btn-forest" to="/de-xuat/dinh-duong"><Utensils size={17} /> Tạo thực đơn</Link>
          <Link className="btn-pill btn-forest" to="/de-xuat/tap-luyen"><Dumbbell size={18} /> Tạo lịch tập</Link>
        </nav>}
      </div>
      <div className="day-overview">
        <div className="day-totals">
          <h2>Chào {user?.name || 'bạn'}!</h2>
          <p>Đã ăn hôm nay</p>
          <div><b>{total(summary?.energy_kcal)}</b> {plan && '/ ' + plan.totalKcal} kcal</div>
          {plan && summary && <progress aria-label="Năng lượng so với thực đơn"
            max={Math.max(1, plan.totalKcal)} value={summary.energy_kcal} />}
          <div className="day-metrics">
            <span>Đạm <strong>{total(summary?.protein_g)}{plan && ' / ' + plan.totalProtein} g</strong></span>
            <span>Bữa đã ăn <strong>{day ? (plan ? eaten + ' / ' + meals.length :
              day.logs.filter((l) => l.result === 'logged').length) : '—'}</strong></span>
          </div>
          {summary?.has_unknown_nutrition && <small>Một số món chưa đủ số liệu.</small>}
        </div>
        <div className="day-next">
          <div className="day-title"><Utensils size={18} />{next ? next.role : 'Ăn uống'}
            <Link to="/nhat-ky/an-uong">Nhật ký ăn uống</Link>
          </div>
          {day === null ? <button className="btn-pill btn-outline" onClick={refresh}>Tải lại nhật ký</button>
          : !day || loadingMeals ? <p>Đang tải nhật ký…</p>
          : next ? <>
            <div className="day-dish">
              {next.image && <img src={next.image} alt="" />}
              <div><h2>{next.name}</h2><p>{Math.round(next.kcal)} kcal · {next.totalGrams} g</p></div>
            </div>
            <div className="day-actions">
              {conflict ? <Link className="btn-pill btn-forest" to="/nhat-ky/an-uong">Kiểm tra bữa đã ghi</Link>
              : <button className="btn-pill btn-forest" disabled={busy || syncing} onClick={() => void record()}>
                <Check size={17} /> Đã ăn</button>}
              <button className="btn-pill btn-outline" onClick={() => showMeal(next)}>Xem chi tiết</button>
            </div>
          </> : plan ? <h2>Đã ghi hết các bữa trong thực đơn</h2>
          : <><p>{foodError || 'Chưa có thực đơn cho hôm nay.'}</p>
            {!desktop && <Link className="btn-pill btn-forest" to="/de-xuat/dinh-duong">Tạo thực đơn</Link>}</>}
          <div role="status">
            {undo && <div className="day-undo">Đã ghi {undo.name}
              <button disabled={busy || syncing} onClick={() => void record(true)}>Hoàn tác</button></div>}
            {message}
          </div>
          <Link className="day-extra" to="/nhat-ky/an-uong#mon-ngoai"><Plus size={16} /> Ghi món ăn ngoài</Link>
        </div>
        <div className="day-training">
          <div className="day-title"><Dumbbell size={19} />Tập luyện<Link to="/nhat-ky/tap-luyen">Nhật ký tập</Link></div>
          {workoutError || training === null ? <p>Chưa tải được lịch hoặc nhật ký tập.</p>
          : !training || loadingWorkout ? <p>Đang tải buổi tập…</p>
          : scheduled.length ? scheduled.map((s) => {
            const log = findExistingForSession(s, date, training);
            const early = !log && earlyWorkouts?.[s.sessionKey];
            const label = log && { completed: 'Hoàn thành', in_progress: 'Đang tập', partial: 'Đã tập một phần', skipped: 'Đã bỏ qua' }[log.result];
            return <div key={s.sessionKey}>
              <h2>{s.name}</h2>
              <p>{early ? 'Đã tập sớm ngày ' + early.split('-').reverse().join('/') + ' · ' : label && label + ' · '}{s.exercises.length} bài · {s.estimatedDurationMinutes} phút</p>
              <Link className="btn-pill btn-forest" to={'/nhat-ky/tap-luyen?buoi=' + encodeURIComponent(s.sessionKey)}
                state={early ? { workoutDate: early } : undefined}>
                {!log && !early ? 'Bắt đầu tập' : log?.result === 'in_progress' ? 'Tiếp tục tập' : 'Xem buổi tập'}
              </Link>
            </div>;
          }) : <>
            <p>{training.length ? 'Đã ghi ' + training.length + ' buổi hôm nay.' : 'Hôm nay chưa có buổi tập nào trong lịch.'}</p>
            {(workout || !desktop) && <Link className="btn-pill btn-outline" to={workout ? '/ke-hoach' : '/de-xuat/tap-luyen'}>
              {workout ? 'Xem lịch tuần' : 'Tạo lịch tập'}
            </Link>}
          </>}
        </div>
      </div>
    </section>
  );
}
