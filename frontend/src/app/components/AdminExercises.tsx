import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { api } from '../../api/health';
import { ExerciseMediaEditor, ImageCredit, useExerciseImages } from './ExerciseImages';
import '../../styles/admin-exercises.css';

const fields = { body_part: 'Nhóm cơ', equipment: 'Dụng cụ', level: 'Độ khó', exercise_type: 'Loại bài' };
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
type Input = Record<Field, string> & { name: string; name_vi: string; description: string; is_active: boolean };
type Item = Input & {
  exercise_id: string;
  revision: number;
  rating: string;
  feedback: null | {
    average_rating: number | null;
    rating_count: number;
    feedback_count: number;
    completed_count: number;
    skipped_count: number;
  };
};
type Catalog = { items: Item[]; options: Record<Field, Record<string, string>>; sync_warning: string | null };
const empty: Input = {
  name: '', name_vi: '', description: '', body_part: '', equipment: '',
  level: '', exercise_type: '', is_active: true,
};
const endpoint = '/admin/exercises';
const size = 12;
const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const inputOf = ({ name, name_vi, description, body_part, equipment, level, exercise_type, is_active }: Input) =>
  ({ name, name_vi, description, body_part, equipment, level, exercise_type, is_active });

export function AdminExercises() {
  const [catalog, setCatalog] = useState<Catalog>();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Item>();
  const [form, setForm] = useState<Input>(empty);
  const dialog = useRef<HTMLDialogElement>(null);
  const { media, credits, mediaError, update, reloadMedia } = useExerciseImages();
  const [photoItem, setPhotoItem] = useState<{ id: string; name: string }>();

  async function load() {
    setBusy(true);
    setError('');
    try {
      setCatalog(await api<Catalog>(endpoint));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, []);

  function edit(item?: Item) {
    setError('');
    setNotice('');
    setEditing(item);
    setForm(item ? inputOf(item) : empty);
    dialog.current?.showModal();
  }

  async function save(input?: Input, item?: Item, openPhotos = false) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const suffix = !input ? '/sync' : item ? '/' + encodeURIComponent(item.exercise_id) : '';
      const result = await api<{ sync_warning: string | null; exercise_id?: string }>(
        endpoint + suffix, item ? 'PUT' : 'POST', item ? { ...input, revision: item.revision } : input,
      );
      dialog.current?.close();
      if (openPhotos && input && result.exercise_id) {
        setPhotoItem({ id: result.exercise_id, name: input.name_vi || input.name });
      }
      if (input && !item) {
        setSearch(''); setFilters({}); setStatus(''); setPage(1);
      }
      const saved = input ? 'Đã lưu “' + (input.name_vi || input.name) + '” vào MySQL. ' : '';
      setNotice(saved + (result.sync_warning ? 'Đang chờ đồng bộ.' : 'Đã đồng bộ với Workout AI.'));
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error && <div role="alert" className="status-alert-card error">{error}</div>;
  if (!catalog) return <div className="admin-empty-box">
    {busy ? 'Đang tải danh mục bài tập…' : <>{errorBox}<button className="admin-btn-outline" onClick={load}>Thử lại</button></>}
  </div>;

  const { items, options, sync_warning } = catalog;
  const active = items.filter(i => i.is_active).length;
  const term = normalize(search.trim());
  const results = items.filter(i =>
    normalize([i.name, i.name_vi, i.exercise_id].join(' ')).includes(term) &&
    keys.every(k => !filters[k] || filters[k] === i[k]) &&
    (!status || (status === 'missing' ? !i.description : i.is_active === (status === 'active')))
  ).reverse();
  const pages = Math.max(1, Math.ceil(results.length / size));
  const current = Math.min(page, pages);
  const choices = (key: Field) => Object.entries(options[key]).map(([value, label]) =>
    <option key={value} value={value}>{label}</option>);
  return (
    <section className="admin-flat-card exercise-catalog" aria-busy={busy}>
      <div className="admin-filterbar">
        <div>
          <h2>Danh mục bài tập</h2>
          <small>Thay đổi áp dụng cho gợi ý mới sau khi đồng bộ. Lịch đã lưu được giữ nguyên.</small>
        </div>
        <div className="admin-filterbar-right">
          <button className="admin-btn-outline" disabled={busy} onClick={() => { setNotice(''); reloadMedia(); void load(); }}>
            <RefreshCw size={15}/> Tải lại
          </button>
          <button className="admin-btn-primary" disabled={busy} onClick={() => edit()}><Plus size={16}/> Thêm bài tập</button>
        </div>
      </div>
      <div className="catalog-stats">
        {Object.entries({ 'Tổng số bài': items.length, 'Đang đề xuất': active, 'Tạm ẩn': items.length - active,
          'Thiếu hướng dẫn': items.filter(i => !i.description).length }).map(([label, count]) =>
          <div key={label}><small>{label}</small><strong>{count}</strong></div>)}
      </div>
      {sync_warning ? <div className="catalog-warning admin-filterbar" role="alert">
        <span>{sync_warning}</span>
        <button className="admin-btn-outline" disabled={busy} onClick={() => void save()}>Đồng bộ từ MySQL</button>
      </div> : <span className="catalog-ok">● Đã đồng bộ với Workout AI</span>}
      {notice && <div role="status">{notice}</div>}
      {mediaError && <div role="alert">{mediaError}</div>}
      {errorBox}
      <div className="admin-filterbar-left">
        <input className="admin-control" type="search" aria-label="Tìm bài tập" placeholder="Tìm tên hoặc mã bài tập"
          value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}/>
        {keys.map(k => <select className="admin-control" key={k} aria-label={'Lọc theo ' + fields[k]} value={filters[k] || ''}
          onChange={e => { setFilters({ ...filters, [k]: e.target.value }); setPage(1); }}>
          <option value="">{fields[k]}</option>{choices(k)}
        </select>)}
        <select className="admin-control" aria-label="Trạng thái bài tập" value={status}
          onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Mọi trạng thái</option><option value="active">Đang hoạt động</option>
          <option value="hidden">Tạm ẩn</option><option value="missing">Thiếu hướng dẫn</option>
        </select>
        <button className="admin-icon-action" onClick={() => { setSearch(''); setFilters({}); setStatus(''); setPage(1); }}>Xóa lọc</button>
      </div>
      <div className="admin-table-box">
        <table className="admin-data-table">
          <thead><tr><th>Bài tập</th><th>Nhóm cơ / Loại</th><th>Dụng cụ / Độ khó</th><th>Đánh giá người dùng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>{results.slice((current - 1) * size, current * size).map(i => (
            <tr key={i.exercise_id}>
              <td>
                {media[i.exercise_id]?.start && <img className="pose-thumb" loading="lazy" src={media[i.exercise_id].start} alt=""/>}
                <strong>{i.name_vi || i.name}</strong><small>{i.name_vi ? i.name : i.exercise_id}</small>
                <ImageCredit url={media[i.exercise_id]?.start} credits={credits}/>
                {!i.description && <small className="catalog-missing">Thiếu hướng dẫn</small>}</td>
              <td>{options.body_part[i.body_part]}<small>{options.exercise_type[i.exercise_type]}</small></td>
              <td>{options.equipment[i.equipment]}<small>{options.level[i.level]}</small></td>
              <td>{i.feedback?.rating_count ? Number(i.feedback.average_rating).toFixed(2) + ' / 5 · ' + i.feedback.rating_count + ' lượt' : 'Chưa có điểm'}
                {i.feedback && <small>{i.feedback.completed_count} hoàn thành · {i.feedback.skipped_count} bỏ qua</small>}</td>
              <td><span className={i.is_active ? 'catalog-ok' : 'catalog-muted'}>{i.is_active ? 'Hoạt động' : 'Tạm ẩn'}</span></td>
              <td><div className="admin-row-actions">
                <button disabled={busy || !!mediaError} className="admin-icon-action"
                  onClick={() => setPhotoItem({ id: i.exercise_id, name: i.name_vi || i.name })}>
                  Ảnh {Object.values(media[i.exercise_id] || {}).filter(Boolean).length}/2
                </button>
                <button disabled={busy} className="admin-icon-action" onClick={() => edit(i)}><Pencil size={13}/> Sửa</button>
                <button disabled={busy} className="admin-icon-action" onClick={() => void save({ ...inputOf(i), is_active: !i.is_active }, i)}>
                  {i.is_active ? <><EyeOff size={13}/> Ẩn</> : <><Eye size={13}/> Hiện</>}
                </button>
              </div></td>
            </tr>
          ))}</tbody>
        </table>
        {!results.length && <div className="admin-empty-box">Không có bài tập phù hợp.</div>}
      </div>
      <div className="admin-filterbar">
        <span>{results.length} bài tập</span>
        <div className="admin-filterbar-right">
          <button className="admin-icon-action" aria-label="Trang trước" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button>
          Trang {current} / {pages}
          <button className="admin-icon-action" aria-label="Trang sau" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button>
        </div>
      </div>
      {photoItem && <ExerciseMediaEditor {...photoItem} images={media[photoItem.id]} credits={credits} onChange={update}
        close={() => setPhotoItem(undefined)} />}
      <dialog ref={dialog} aria-labelledby="catalog-form-title" onCancel={e => { if (busy) e.preventDefault(); }}>
        <form onSubmit={e => { e.preventDefault(); void save(form, editing); }}>
          <div className="admin-modal-head">
            <h3 id="catalog-form-title">{editing ? 'Chỉnh sửa bài tập' : 'Thêm bài tập'}</h3>
            <button type="button" disabled={busy} aria-label="Đóng" className="admin-icon-action" onClick={() => dialog.current?.close()}><X size={16}/></button>
          </div>
          <div className="admin-modal-body admin-form-grid">
            {editing && <small className="admin-form-field full">{editing.exercise_id} · Điểm nguồn {editing.rating ? editing.rating + '/10' : 'chưa có'} · {editing.feedback?.feedback_count || 0} phản hồi</small>}
            <label className="admin-form-field">Tên gốc (tiếng Anh)
              <input required maxLength={200} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/>
            </label>
            <label className="admin-form-field">Tên hiển thị tiếng Việt
              <input maxLength={200} value={form.name_vi} onChange={e => setForm({ ...form, name_vi: e.target.value })}/>
            </label>
            <small className="admin-form-field full">AI dùng tên gốc để nhận diện động tác. Để đổi tên hiển thị, hãy sửa tên tiếng Việt.</small>
            {keys.map(k => <label key={k} className="admin-form-field">{fields[k]}
              <select required value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })}>
                <option value="">Chọn {fields[k].toLowerCase()}</option>{choices(k)}
              </select>
            </label>)}
            <label className="admin-form-field full">Hướng dẫn tập
              <textarea rows={5} maxLength={4000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/>
            </label>
            <label className="catalog-checkbox"><input type="checkbox" checked={form.is_active}
              onChange={e => setForm({ ...form, is_active: e.target.checked })}/> Cho phép AI đề xuất</label>
          </div>
          {errorBox}
          <div className="admin-modal-foot">
            <button type="button" disabled={busy} className="admin-btn-outline" onClick={() => dialog.current?.close()}>Hủy</button>
            <button type="button" className="admin-btn-outline" disabled={busy || !form.name.trim() || !!mediaError}
              onClick={e => { if (e.currentTarget.form?.reportValidity()) void save(form, editing, true); }}>
              Lưu và chọn ảnh
            </button>
            <button type="submit" className="admin-btn-primary" disabled={busy || !form.name.trim()}>{busy ? 'Đang lưu…' : 'Lưu và đồng bộ'}</button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
