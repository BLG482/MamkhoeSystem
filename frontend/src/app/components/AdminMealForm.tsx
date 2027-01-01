import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../../api/health';
import '../../styles/admin-meal-form.css';

const fields = [
  ['kcal', 'Năng lượng', 'kcal'], ['protein_g', 'Chất đạm', 'g'],
  ['carbs_g', 'Bột đường', 'g'], ['fat_g', 'Chất béo', 'g'], ['sodium_mg', 'Natri', 'mg'],
] as const;
type Nutrient = typeof fields[number][0];
type Ingredient = {
  food_id: number; name: string; source_name: string;
  per_100g: Record<Nutrient, number>;
};
type Portion = { ingredient: Ingredient; grams: string };
export type CreatedMeal = { meal_id: number; title: string };

const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const normalize = (text: string) => text.toLocaleLowerCase('vi').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').trim();
const validGrams = (value: string) => Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= 1500;

export function AdminMealForm({ slots, onClose, onCreated }: {
  slots: [string, string][]; onClose: () => void; onCreated: (meal: CreatedMeal) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<{ body: string; key: string }>(undefined);
  const [title, setTitle] = useState('');
  const [slot, setSlot] = useState('');
  const [query, setQuery] = useState('');
  const [ingredients, setIngredients] = useState<Ingredient[]>();
  const [portions, setPortions] = useState<Portion[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let live = true;
    setLoadError('');
    api<Ingredient[]>('/admin/nutrition/meals/ingredients')
      .then(rows => { if (live) setIngredients(rows); })
      .catch(error => { if (live) setLoadError(error.message); });
    return () => { live = false; };
  }, [reload]);

  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const results = terms.length ? (ingredients ?? []).filter(ingredient => {
    const label = normalize(`${ingredient.name} ${ingredient.food_id}`);
    return terms.every(term => label.includes(term));
  }) : [];
  const totals = fields.map(([key, label, unit]) => ({
    key, label, unit, value: portions.reduce((sum, row) =>
      sum + (validGrams(row.grams) ? row.ingredient.per_100g[key] * Number(row.grams) / 100 : 0), 0),
  }));
  const ready = title.trim().length >= 2 && !!slot && portions.length > 0 && portions.every(row => validGrams(row.grams));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready) return;
    const body = { title: title.trim(), slot, ingredients: portions.map(row => ({
      food_id: row.ingredient.food_id, grams: Number(row.grams),
    })) };
    const serialized = JSON.stringify(body);
    if (request.current?.body !== serialized) request.current = { body: serialized, key: crypto.randomUUID() };
    setError('');
    setBusy(true);
    try {
      const saved = await api<CreatedMeal>('/admin/nutrition/meals', 'POST',
        { ...body, request_key: request.current.key }, false, 100000);
      onCreated(saved);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="meal-create-dialog" onClose={onClose} aria-labelledby="meal-create-title"
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <form onSubmit={save}>
      <div className="admin-modal-head">
        <h3 id="meal-create-title">Thêm bữa ăn</h3>
        <button type="button" className="admin-icon-action" aria-label="Đóng" disabled={busy} onClick={onClose}><X size={18}/></button>
      </div>
      <div className="meal-create-body">
        <fieldset className="meal-create-editor" disabled={busy}>
          <div className="meal-create-fields">
            <label>Tên bữa<input className="admin-control" autoFocus value={title} maxLength={120}
              placeholder="Ví dụ cơm gạo lứt và ức gà nướng" onChange={event => setTitle(event.target.value)}/></label>
            <label>Loại bữa<select className="admin-control" value={slot} onChange={event => setSlot(event.target.value)}>
              <option value="">Chọn loại bữa</option>
              {slots.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select></label>
          </div>
          <section className="meal-create-ingredients">
            <h4>Nguyên liệu và khẩu phần</h4>
            <p>Cân theo trạng thái trong tên nguyên liệu, ví dụ cơm đã nấu chín.</p>
            <label className="meal-create-search"><Search size={17} aria-hidden="true"/>
              <input className="admin-control" type="search" aria-label="Tìm nguyên liệu" value={query}
                disabled={!ingredients} placeholder="Tìm tên hoặc mã nguyên liệu"
                onChange={event => setQuery(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}/>
            </label>
            {!ingredients && !loadError && <p role="status">Đang tải kho nguyên liệu…</p>}
            {loadError && <div className="catalog-warning" role="alert">{loadError}{' '}
              <button type="button" className="admin-icon-action" onClick={() => setReload(value => value + 1)}>Thử lại</button>
            </div>}
            {terms.length > 0 && !!ingredients && (
              <ul className="meal-create-matches">
                {results.slice(0, 10).map(ingredient => {
                  const added = portions.some(row => row.ingredient.food_id === ingredient.food_id);
                  return <li key={ingredient.food_id}>
                    <button type="button" disabled={added || portions.length >= 24}
                      onClick={() => { setPortions(rows => [...rows, { ingredient, grams: '' }]); setQuery(''); }}>
                      <span>{ingredient.name}<small>Mã {ingredient.food_id}</small></span>
                      <span>{added ? 'Đã chọn' : <Plus size={17} aria-label="Thêm"/>}</span>
                    </button>
                  </li>;
                })}
                {!results.length && <li className="meal-create-empty">Không tìm thấy nguyên liệu có dữ liệu phù hợp.</li>}
                {results.length > 10 && <li className="meal-create-empty">Nhập tên cụ thể hơn để thu hẹp {results.length} kết quả.</li>}
              </ul>
            )}
            {!!portions.length && <ul className="meal-create-portions">
              {portions.map(({ ingredient, grams }) => <li key={ingredient.food_id}>
                <div><strong>{ingredient.name}</strong><small>Mã {ingredient.food_id}</small></div>
                <label className="meal-create-grams">
                  <input className="admin-control" type="number" min="0.01" max="1500" step="any" inputMode="decimal"
                    aria-label={`Khẩu phần ${ingredient.name}`} value={grams}
                    onChange={event => setPortions(rows => rows.map(row => row.ingredient.food_id === ingredient.food_id
                      ? { ...row, grams: event.target.value } : row))}/> g
                </label>
                <button type="button" className="admin-icon-action" aria-label={`Bỏ ${ingredient.name}`}
                  onClick={() => setPortions(rows => rows.filter(row => row.ingredient.food_id !== ingredient.food_id))}><Trash2 size={16}/></button>
              </li>)}
            </ul>}
          </section>
        </fieldset>
        <aside className="meal-create-summary">
          <h4>Dinh dưỡng dự tính</h4>
          <dl>{totals.map(({key, label, unit, value}) => <div key={key}>
            <dt>{label}</dt><dd>{format.format(value)} <small>{unit}</small></dd>
          </div>)}</dl>
          <small>Nguồn thành phần theo 100 g từ PROTEIN NAP.</small>
        </aside>
      </div>
      <div className="admin-modal-foot meal-create-foot">
        <div>
          {error && <div className="catalog-warning" role="alert">{error}</div>}
          <small>Bữa mới có thể được R10 chọn ngay sau khi lưu. Hãy rà thành phần và khẩu phần trước khi đưa vào kho.</small>
        </div>
        <div className="admin-filterbar-right">
          <button type="button" className="admin-btn-outline" disabled={busy} onClick={onClose}>Hủy</button>
          <button type="submit" className="admin-btn-primary" disabled={busy || !ready}>
            {busy ? 'Đang lưu…' : 'Lưu và đưa vào kho'}
          </button>
        </div>
      </div>
    </form>
  </dialog>;
}
