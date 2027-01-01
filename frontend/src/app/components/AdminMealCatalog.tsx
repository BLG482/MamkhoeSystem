import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Image as ImageIcon, Play, Plus, RefreshCw, X } from 'lucide-react';
import { api } from '../../api/health';
import { nutritionMealTitle } from '../../api/nutritionTitles';
import { AdminMealForm, type CreatedMeal } from './AdminMealForm';
import { ExerciseMediaEditor } from './ExerciseImages';
import { useMealImages } from '../../api/mealMedia';
import '../../styles/admin-exercises.css';

type Meal = {
  meal_id: number; title: string; slot: string; label: string; kcal: number; active: boolean;
  unavailable_reason: 'paused' | 'configuration' | 'dependency' | null;
};
type Catalog = { processor_version: string; items: Meal[] };
const unavailableLabels = {
  paused: 'Tạm ngừng',
  configuration: 'Tạm ngừng từ cấu hình',
  dependency: 'Có bữa thành phần tạm ngừng',
};
type Unavailable = Record<string, keyof typeof unavailableLabels | undefined>;
type Portion = { food_id: number; name: string; grams: number; weighing_note: string };
type MealDetail = {
  food: Portion[];
  drink: Portion[];
  nutrients: Record<string, number | null>;
  fiber_total_g: number | null;
};

const slotOrder = ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner'];
const pageSize = 20;
const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const searchWords = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').match(/[a-z0-9]+/g) ?? [];
const nutrientLabels = [
  ['kcal', 'Năng lượng', 'kcal'], ['protein_g', 'Chất đạm', 'g'],
  ['carbs_g', 'Bột đường', 'g'], ['fat_g', 'Chất béo', 'g'], ['sodium_mg', 'Natri', 'mg'],
] as const;

function MealPortions({ title, items }: { title: string; items: Portion[] }) {
  if (!items.length) return null;
  return <section>
    <h4>{title}</h4>
    <table className="admin-data-table">
      <thead><tr><th>Thành phần</th><th>Khẩu phần</th></tr></thead>
      <tbody>{items.map((item, index) => <tr key={`${item.food_id}-${index}`}>
        <td>{item.name}<small>Mã {item.food_id}{item.weighing_note && ` · ${item.weighing_note}`}</small></td>
        <td>{format.format(item.grams)} g</td>
      </tr>)}</tbody>
    </table>
  </section>;
}

function MealDetailDialog({ meal, onClose }: { meal: Meal; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<MealDetail>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    dialog.current?.showModal();
    api<MealDetail>(`/admin/nutrition/meals/${meal.meal_id}`)
      .then(data => { if (live) setDetail(data); })
      .catch(error => { if (live) setError(error.message); });
    return () => { live = false; };
  }, [meal.meal_id]);

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="meal-detail-title">
    <div className="admin-modal-head">
      <div>
        <h3 id="meal-detail-title">{meal.title}</h3>
        <small>{meal.label} · Mã {meal.meal_id}</small>
      </div>
      <button className="admin-icon-action" aria-label="Đóng" onClick={onClose}><X size={17}/></button>
    </div>
    <div className="admin-modal-body">
      {error && <p className="catalog-warning" role="alert">{error}</p>}
      {!detail && !error && <p role="status">Đang tải chi tiết bữa ăn…</p>}
      {detail && <>
        <dl className="meal-catalog-totals">
          {nutrientLabels.map(([key, label, unit]) => {
            const value = detail.nutrients[key];
            return <div key={key}><dt>{label}</dt><dd>{typeof value === 'number' ? `${format.format(value)} ${unit}` : 'Chưa rõ'}</dd></div>;
          })}
          {detail.fiber_total_g !== null && <div><dt>Chất xơ</dt><dd>{format.format(detail.fiber_total_g)} g</dd></div>}
        </dl>
        <MealPortions title="Món ăn và phần ăn kèm" items={detail.food}/>
        <MealPortions title="Đồ uống" items={detail.drink}/>
      </>}
    </div>
  </dialog>;
}

export function AdminMealCatalog() {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState<number>();
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [slot, setSlot] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Meal>();
  const [creating, setCreating] = useState(false);
  const [photoMeal, setPhotoMeal] = useState<Meal>();
  const { images, mediaError, update, reloadMedia } = useMealImages();

  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    api<Catalog>('/admin/nutrition/meals')
      .then(data => { if (live) setCatalog(data); })
      .catch(error => { if (live) setError(error.message); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [refresh]);

  async function toggleAvailability(meal: Meal) {
    setSaving(meal.meal_id);
    setError('');
    setNotice('');
    try {
      const unavailable = await api<Unavailable>(
        `/admin/nutrition/meals/${meal.meal_id}/availability`, 'PUT', { active: !meal.active },
      );
      setCatalog(current => current && ({
        ...current,
        items: current.items.map(item => ({
          ...item, active: !unavailable[item.meal_id], unavailable_reason: unavailable[item.meal_id] ?? null,
        })),
      }));
      const reason = unavailable[meal.meal_id];
      setNotice(reason ? `${meal.title} · ${unavailableLabels[reason]}` : `Đã cho phép đề xuất lại ${meal.title}.`);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving(undefined);
    }
  }

  const items = (catalog?.items ?? []).map(item => ({
    ...item,
    sourceTitle: item.title,
    title: nutritionMealTitle(item.meal_id, item.title, item.slot, []),
  }));
  const activeCount = items.filter(item => item.active).length;
  const stats = [
    ['Tổng số bữa', items.length],
    ['Có thể đề xuất', activeCount],
    ['Tạm ngừng', items.length - activeCount],
  ] as const;
  const slots = [...new Map(items.map(item => [item.slot, item.label]))]
    .sort(([a], [b]) => slotOrder.indexOf(a) - slotOrder.indexOf(b));
  const terms = searchWords(search);
  const results = items.filter(item => {
    if (slot && item.slot !== slot) return false;
    if (!terms.length) return true;
    const words = searchWords(`${item.title} ${item.sourceTitle} ${item.meal_id}`);
    if (terms.length === 1) return words.some(word => word.startsWith(terms[0]));
    return terms.every(term => words.includes(term));
  });
  const pages = Math.max(1, Math.ceil(results.length / pageSize));
  const current = Math.min(page, pages);
  function onCreated(meal: CreatedMeal) {
    setCreating(false);
    setSearch(String(meal.meal_id));
    setSlot('');
    setPage(1);
    setNotice(`Đã đưa ${meal.title} vào kho đề xuất.`);
    setRefresh(value => value + 1);
  }

  return <section className="admin-flat-card exercise-catalog" aria-busy={busy}>
    <div className="admin-filterbar">
      <div>
        <h2>Danh mục bữa ăn</h2>
        <small>R10 dùng kho này để ghép thực đơn. Thay đổi trạng thái áp dụng cho các lượt đề xuất mới.</small>
      </div>
      <div className="admin-filterbar-right">
        <button className="admin-btn-outline" disabled={busy || saving !== undefined} onClick={() => {
          setNotice('');
          setRefresh(value => value + 1);
          reloadMedia();
        }}><RefreshCw size={15}/> Tải lại</button>
        <button className="admin-btn-primary" disabled={busy || !catalog || saving !== undefined}
          onClick={() => setCreating(true)}><Plus size={16}/> Thêm bữa ăn</button>
      </div>
    </div>
    {error && <p className="catalog-warning" role="alert">{error}</p>}
    {mediaError && <p className="catalog-warning" role="alert">{mediaError}</p>}
    {notice && <p role="status">{notice}</p>}
    {busy && <p role="status">Đang tải danh mục bữa ăn…</p>}
    {catalog && <>
      <div className="catalog-stats meal-catalog-stats" aria-label="Tổng quan kho bữa ăn">
        {stats.map(([label, count]) => <div key={label}><small>{label}</small><strong>{count}</strong></div>)}
      </div>
      <div className="admin-filterbar-left">
        <input className="admin-control" type="search" aria-label="Tìm bữa ăn" placeholder="Tìm tên hoặc mã bữa"
          value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/>
        <select className="admin-control" aria-label="Loại bữa" value={slot}
          onChange={event => { setSlot(event.target.value); setPage(1); }}>
          <option value="">Mọi loại bữa</option>
          {slots.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {(search || slot) && <button className="admin-icon-action"
          onClick={() => { setSearch(''); setSlot(''); setPage(1); }}>Xóa lọc</button>}
      </div>
      <div className="admin-table-box">
        <table className="admin-data-table">
          <thead><tr><th>Bữa ăn</th><th>Loại bữa</th><th>Năng lượng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>{results.slice((current - 1) * pageSize, current * pageSize).map(meal =>
            <tr key={meal.meal_id}>
              <td>
                {images?.[meal.meal_id] && <img key={images[meal.meal_id]} className="pose-thumb"
                  src={images[meal.meal_id]} loading="lazy" alt="" onError={event => { event.currentTarget.hidden = true; }}/>}
                <strong>{meal.title}</strong><small>Mã {meal.meal_id}</small>
              </td>
              <td>{meal.label}</td>
              <td>{format.format(meal.kcal)} kcal</td>
              <td><span className={meal.active ? 'catalog-ok' : 'catalog-muted'}>
                {meal.unavailable_reason ? unavailableLabels[meal.unavailable_reason] : 'Đang dùng'}
              </span></td>
              <td><div className="admin-row-actions">
                <button className="admin-icon-action" onClick={() => setSelected(meal)}><Eye size={15}/> Xem chi tiết</button>
                <button className="admin-icon-action" disabled={!images}
                  aria-label={`Ảnh ${images?.[meal.meal_id] ? 1 : 0}/1 · ${meal.title}`}
                  onClick={() => setPhotoMeal(meal)}><ImageIcon size={15}/> Ảnh {images?.[meal.meal_id] ? 1 : 0}/1</button>
                {(meal.active || meal.unavailable_reason === 'paused') &&
                  <button className="admin-icon-action" disabled={busy || saving !== undefined}
                    onClick={() => void toggleAvailability(meal)}>
                    {saving === meal.meal_id ? 'Đang cập nhật…' : meal.active
                      ? <><EyeOff size={15}/> Tạm ngừng đề xuất</>
                      : <><Play size={15}/> Cho phép đề xuất lại</>}
                  </button>}
              </div></td>
            </tr>,
          )}</tbody>
        </table>
        {!results.length && <div className="admin-empty-box">Không tìm thấy bữa phù hợp.</div>}
      </div>
      <div className="admin-filterbar">
        <span>{results.length} bữa</span>
        <div className="admin-filterbar-right">
          <button className="admin-icon-action" aria-label="Trang trước" disabled={current === 1}
            onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button>
          Trang {current} / {pages}
          <button className="admin-icon-action" aria-label="Trang sau" disabled={current === pages}
            onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button>
        </div>
      </div>
    </>}
    {selected && <MealDetailDialog key={selected.meal_id} meal={selected} onClose={() => setSelected(undefined)}/>}
    {creating && <AdminMealForm slots={slots} onClose={() => setCreating(false)} onCreated={onCreated}/>}
    {photoMeal && <ExerciseMediaEditor meal id={String(photoMeal.meal_id)} name={photoMeal.title}
      images={{ start: images?.[photoMeal.meal_id] }} credits={{}}
      onChange={(id, _slot, url) => update(id, url)} close={() => setPhotoMeal(undefined)}/>}
  </section>;
}
