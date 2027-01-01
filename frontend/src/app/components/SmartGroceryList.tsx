import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, ChevronDown, Copy, RotateCcw, ShoppingBag, SlidersHorizontal, X } from 'lucide-react';
import { api, session, type Summary } from '../../api/health';
import { today } from '../../api/profile';
import {
  GROCERY_CATEGORIES, buildGroceryCopyText, classifyGroceryItem, collectIngredients,
  datesFrom, dayLabel, money, purchaseFor, quantity, receipt, referenceRecipe, shoppingItems, suggestPack,
  type Ingredient, type Line, type Pantry, type Plan, type Purchase, type Recipe, type Recipes,
} from '../../data/groceryEngine';
import './SmartGroceryList.css';

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

function validDays(key: string) {
  const d = read(key, 3);
  return [1,3,7].includes(d) ? d : 3;
}

export function SmartGroceryList() {
  const user = session()?.user;
  return user ? <Market key={user.id} userId={String(user.id)} /> : null;
}

type Selection = { start: string; days: number; repeat: boolean };
type RangeResult = { selection: Selection; plans: Plan[]; missing: string[]; error?: string };

function Market({userId}: {userId: string}) {
  const token = session()?.token;
  const [attempt, setAttempt] = useState(0);
  const [menus, setMenus] = useState<Summary[]>();
  const [selection, setSelection] = useState<Selection>();
  const [result, setResult] = useState<RangeResult>();
  const [loadError, setLoadError] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const dayKey = (id?: number) => 'mamkhoe-grocery-days-' + userId + '-' + (id || 'none');
  const write = (key: string, data: unknown) => {
    try { localStorage.setItem(key, JSON.stringify(data)); }
    catch { setStorageError(true); }
  };

  useEffect(() => {
    let active = true;
    setLoadError(false);
    api<Summary[]>('/plans?domain=nutrition').then(rows => {
      if (!active || token !== session()?.token) return;
      const applied = rows.filter(p => p.status === 'applied' && p.period_start)
        .sort((a,b) => a.period_start.localeCompare(b.period_start));
      setMenus(applied);
      const first = applied.find(p => p.period_start >= today()) ?? applied.at(-1);
      setSelection(prev => prev ?? {start:first?.period_start ?? today(), days:validDays(dayKey(first?.plan_id)), repeat:false});
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [token, attempt, userId]);

  useEffect(() => {
    if (!selection || !menus?.length) return;
    let active = true;
    const dates = datesFrom(selection.start, selection.days);
    const selected = dates.map(date => menus.find(p => p.period_start === date));
    const missing = dates.filter((_,i) => !selected[i]);
    const requested = selected.filter((p): p is Summary => Boolean(p));
    Promise.all(requested.map(async p => {
      const plan = await api<Plan>('/plans/' + p.plan_id);
      if (plan.status !== 'applied' || plan.period_start !== p.period_start || plan.plan_id !== p.plan_id ||
          !plan.meals.length || plan.meals.some(m => !m.items?.length)) throw Error();
      collectIngredients([plan]);
      return plan;
    })).then(plans => {
      if (active && token === session()?.token) setResult({selection, plans, missing});
    }).catch(() => {
      if (active) setResult({selection, plans:[], missing:[], error:'Không tải đủ nguyên liệu. Hãy thử lại để tránh mua thiếu.'});
    });
    return () => { active = false; };
  }, [selection, menus, token]);

  const current = result?.selection === selection ? result : undefined;
  const error = loadError ? 'Không tải được danh sách thực đơn.' : current?.error;
  if (error) return <section className="panel-card" role="alert">{error}{' '}
    <button className="btn-pill btn-outline btn-sm" onClick={() => {setResult(undefined);setAttempt(a => a+1);}}>Thử lại</button>
  </section>;
  if (!menus || !selection) return <p role="status">Đang tìm thực đơn đã áp dụng…</p>;
  if (!menus.length) return <section className="panel-card grocery-empty-card">
    <ShoppingBag className="grocery-empty-icon" size={32}/><h2>Chưa có thực đơn để đi chợ</h2>
    <Link to="/de-xuat/dinh-duong" className="btn-pill btn-forest">Tạo thực đơn</Link>
  </section>;

  const {start, days, repeat} = selection;
  const dates = datesFrom(start,days);
  const first = menus.find(p => p.period_start === start);
  const actual = current?.plans ?? [];
  const fill = repeat && first && actual.length && current?.missing.length;
  const plans = fill ? dates.map(date => actual.find(p => p.period_start === date) ?? {...actual[0],period_start:date}) : actual;
  const changeDate = (value: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value < '9999-12-25') setSelection({start:value, days, repeat:false});
  };
  const base = 'mamkhoe-grocery-' + userId + '-';
  const listKey = base + start + '-' + days + 'd-' + plans.map(p => p.plan_id).join('.');
  const legacyKey = first && (days === 1 || plans.length === days && actual.length === 1)
    ? base + first.plan_id + '-' + days + 'd' : undefined;
  return <section className="panel-card market">
    <div className="market-head">
      <div><h2>Danh sách đi chợ</h2>
        <span>{current ? actual.length + '/' + days + ' ngày có thực đơn' : 'Đang tải…'} · {dayLabel(start)}{days > 1 && ' – ' + dayLabel(dates[days-1])}</span>
      </div>
      <label>Từ ngày<input type="date" value={start} max="9999-12-24" onChange={e => changeDate(e.target.value)} /></label>
      <div className="market-toggle" role="group" aria-label="Chọn số ngày đi chợ">
        {[1,3,7].map(n => <button key={n} aria-pressed={n === days} onClick={() => {
          write(dayKey(first?.plan_id), n);
          setSelection({start, days:n, repeat:false});
        }}>{n} ngày</button>)}
      </div>
    </div>
    {storageError && <p role="alert">Trình duyệt không lưu được thay đổi. Hãy sao chép danh sách trước khi rời trang.</p>}
    {!current ? <p role="status">Đang cộng nguyên liệu từng ngày…</p> : <>
      {!!current.missing.length && <div className="market-gap">
        <span>{fill ? 'Dùng lại thực đơn ngày ' + dayLabel(start) + ' cho ' : 'Chưa tính ngày '}
          {current.missing.map(dayLabel).join(', ')}{!fill && ' vì chưa có thực đơn.'}</span>
        {first && actual.length > 0 ? <label><input type="checkbox" checked={repeat}
          onChange={e => setSelection({...selection,repeat:e.target.checked})}/> Lặp ngày đầu cho ngày trống</label>
          : <select aria-label="Chọn ngày đã có thực đơn" value="" onChange={e => changeDate(e.target.value)}>
            <option disabled value="">Chọn ngày có thực đơn</option>
            {menus.map(p => <option key={p.plan_id} value={p.period_start}>{dayLabel(p.period_start)}</option>)}
          </select>}
      </div>}
      {plans.length ? <ShoppingList key={listKey} {...{base, listKey, legacyKey, plans, write}}
        missing={fill ? [] : current.missing} /> :
        <Link className="btn-pill btn-forest btn-sm" to="/de-xuat/dinh-duong">Tạo thực đơn</Link>}
    </>}
  </section>;
}

type ListProps = {
  base: string; listKey: string; legacyKey?: string; plans: Plan[]; missing: string[];
  write: (key: string, data: unknown) => void;
};
function ShoppingList({base, listKey, legacyKey, plans, missing, write}: ListProps) {
  const pantryKey = base + 'pantry-v1';
  const recipeKey = base + 'recipes-v1';
  const [pantry, setPantry] = useState<Pantry>(() => read(pantryKey, {}));
  const [recipes, setRecipes] = useState<Recipes>(() => read(recipeKey, {}));
  const [filter, setFilter] = useState<'all'|'remaining'|'unpriced'>('all');
  const [editing, setEditing] = useState('');
  const [recipeId, setRecipeId] = useState('');
  const [notice, setNotice] = useState('');
  const originals = useMemo(() => collectIngredients(plans), [plans]);
  const items = useMemo(() => shoppingItems(originals,recipes), [originals,recipes]);
  const [checked, setChecked] = useState<string[]>(() => {
    // A saved recipe can change the required amount in other date ranges too.
    const saved = read<Record<string, number> | null>(listKey, null);
    if (saved) return items.filter(i => saved[i.id] === i.grams).map(i => i.id);
    const old = legacyKey && read<string[]>(legacyKey, []);
    if (!Array.isArray(old)) return [];
    return items.filter(i => i.sources.every(s => {
      const source = originals.find(o => o.name === s.name);
      return source && old.includes(source.id);
    })).map(i => i.id);
  });
  const lines = items.map(i => purchaseFor(i, pantry[i.id] ?? {}, checked.includes(i.id)));
  const {remaining, total, priced} = receipt(lines);
  const unpriced = remaining.filter(line => line.cost === null);
  const visible = filter === 'all' ? lines : filter === 'remaining' ? remaining : unpriced;
  const recipeItem = originals.find(i => i.id === recipeId);
  const updateChecks = (ids: string[]) => {
    setChecked(ids);
    write(listKey,Object.fromEntries(items.filter(i => ids.includes(i.id)).map(i => [i.id,i.grams])));
    setNotice('');
  };
  const editRecipe = (id: string) => {setEditing('');setRecipeId(id);};
  const saveRecipe = (id: string, recipe?: Recipe | 'original') => {
    const next = {...recipes};
    if (recipe) next[id] = recipe;
    else delete next[id];
    const changed = shoppingItems(originals,next);
    updateChecks(checked.filter(key => {
      const before = items.find(i => i.id === key);
      return before && changed.find(i => i.id === key)?.grams === before.grams;
    }));
    setRecipes(next);write(recipeKey,next);setRecipeId('');
  };
  const copy = async () => {
    const text = buildGroceryCopyText(lines,plans.map(p=>p.period_start),missing);
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Đã sao chép danh sách cần mua. Bạn có thể dán vào Zalo.');
    } catch {
      setNotice('Không sao chép được. Hãy cho phép truy cập bộ nhớ tạm.');
    }
  };
  return <>
    <div className="market-tools">
      <div className="market-toggle" role="group" aria-label="Lọc nguyên liệu">
        <button aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>Tất cả ({lines.length})</button>
        <button aria-pressed={filter==='remaining'} onClick={()=>setFilter('remaining')}>Cần mua ({remaining.length})</button>
        <button aria-pressed={filter==='unpriced'} onClick={()=>setFilter('unpriced')}>Chưa có giá ({unpriced.length})</button>
      </div>
      {!!checked.length && <button className="btn-pill btn-outline btn-sm" onClick={()=>updateChecks([])}><RotateCcw size={14}/> Bỏ tích</button>}
    </div>
    <div className="market-body">
      <aside>
        <div className="market-ticket">
          <span>Chi phí còn lại · tạm tính</span>
          <strong aria-live="polite">{!remaining.length || priced ? money(total) : 'Chưa có giá'}</strong>
          <span>{remaining.length ? 'Đã tính ' + priced + '/' + remaining.length + ' mục cần mua' : 'Đã chuẩn bị đủ danh sách'}</span>
          <progress value={lines.length-remaining.length} max={lines.length}/>
          <span>Đã đủ {lines.length-remaining.length}/{lines.length} nguyên liệu</span>
          <button className="btn-pill btn-forest" onClick={copy}><Copy size={16}/> Sao chép gửi Zalo</button>
          {notice && <small role="status">{notice}</small>}
        </div>
        <p>Chọn <SlidersHorizontal size={14}/> để nhập lượng có sẵn, giá và quy cách mua. Tổng tiền chỉ tính những mục bạn đã nhập giá.</p>
        <details className="market-info"><summary>Quy đổi và công thức</summary>
          <p>Lượng mua là ước tính cho phần ăn được. Món chưa có hệ số giữ nguyên lượng thực đơn, kể cả món đã nấu. Chọn món để sửa hoặc tách nguyên liệu.</p>
          <select aria-label="Chọn món để tách" value={recipeId} onChange={e=>editRecipe(e.target.value)}>
            <option value="">Chọn món trong thực đơn</option>
            {originals.map(i=><option value={i.id} key={i.id}>{i.name}</option>)}
          </select>
          <p>Nguồn tham khảo</p>
          <a href="https://www.nutrition.org.uk/media/pwdjfvj5/your-balanced-diet_16pp_final_web.pdf" target="_blank" rel="noreferrer">British Nutrition Foundation, tr. 4–5</a>
          <a href="https://www.foodstandards.gov.au/science-data/food-nutrient-databases/ausnut/data-files" target="_blank" rel="noreferrer">AUSNUT 2023 · Công thức và đơn vị</a>
        </details>
        <p>Giá, lượng có sẵn và công thức lưu theo tài khoản trên trình duyệt này. Dấu tích lưu riêng từng danh sách.</p>
      </aside>
      <div className="market-aisles">
        {recipeItem && <RecipeEditor key={recipeId} item={recipeItem} saved={recipes[recipeId]}
          save={value=>saveRecipe(recipeId,value)} close={()=>setRecipeId('')}/>}
        {!visible.length && <p className="grocery-all-done"><Check size={18}/>{filter==='unpriced' ? 'Không còn mục thiếu giá.' : 'Đã chuẩn bị đủ danh sách.'}</p>}
        {GROCERY_CATEGORIES.map(group=>{
          const rows=visible.filter(l=>classifyGroceryItem(l.item.name)===group.key)
            .sort((a,b)=>a.item.name.localeCompare(b.item.name,'vi'));
          return rows.length ? <section key={group.key} className="market-aisle">
            <h3>{group.label} <small>{rows.length}</small></h3>
            {rows.map(line=>{
              const {item,done,enough,label,stock,unit,cost,need}=line;
              const open=editing===item.id;
              const converted=item.sources.some(s=>s.rule) || line.code;
              return <div key={item.id} className="market-row">
                <button className={'grocery-item-row'+(done?' is-checked':'')} aria-pressed={done}
                  disabled={enough} onClick={()=>updateChecks(done ? checked.filter(k=>k!==item.id) : [...checked,item.id])}>
                  <span className={'grocery-check'+(done?' checked':'')}>{done && <Check size={13}/>}</span>
                  <span className="grocery-item-main">
                    <span className="grocery-item-name">{item.name}</span>
                    <span className="grocery-item-roles">{[...new Set(item.sources.map(s=>s.role))].join(' · ')}
                      {converted ? ' · Ước tính' : ' · Theo thực đơn'}
                      {stock>0 && ' · Có ' + quantity(stock,unit)}</span>
                  </span>
                  <span className="market-qty"><b>{enough ? 'Đã đủ' : label}</b>
                    <small>{done ? quantity(need,unit) : cost !== null ? money(cost) : 'Chưa có giá'}</small></span>
                </button>
                <button className="market-edit" aria-label={'Chỉnh ' + item.name} aria-expanded={open}
                  onClick={()=>{setRecipeId('');setEditing(open?'':item.id);}}>
                  {open ? <ChevronDown size={17}/> : <SlidersHorizontal size={16}/>}
                </button>
                {open && <LineEditor line={line} initial={pantry[item.id] ?? {}} originals={originals}
                  editRecipe={editRecipe} close={()=>setEditing('')} save={prefs=>{
                    const next={...pantry,[item.id]:prefs};
                    write(pantryKey,next);setPantry(next);setEditing('');setNotice('');
                  }}/>}
              </div>;
            })}
          </section> : null;
        })}
      </div>
    </div>
  </>;
}
function LineEditor({line, initial, originals, editRecipe, save, close}: {
  line: Line; initial: Purchase; originals: Ingredient[]; editRecipe: (id:string)=>void;
  save: (p:Purchase)=>void; close: ()=>void;
}) {
  const [prefs,set] = useState(initial);
  const preview = purchaseFor(line.item,prefs,false);
  const suggested = suggestPack(preview);
  const {unit,need,code,item}=line;
  const number = (field: 'price'|'pack'|'stock', label:string) => (
    <label>{label}<input type="number" min={field==='pack' ? (unit==='quả'?1:0.01) : 0} max={1000000000}
      step={field==='price'||unit==='quả' ? 1 : 'any'} placeholder={field==='stock'?'0':'Chưa nhập'}
      value={prefs[field]??''} onChange={e=>{
        const value=e.target.value==='' ? undefined : Number(e.target.value);
        set({...prefs,[field]:value,...(field==='pack' && !!value!==!!prefs.pack ? {price:undefined} : {})});
      }}/></label>);
  return <form className="market-form" onSubmit={e=>{e.preventDefault();save(prefs);}}>
    <strong>Cần {quantity(need,unit)} cho các bữa đã chọn</strong>
    {item.sources.map((s,i)=><small key={i}>{dayLabel(s.date)} · {s.role} · {s.name} {quantity(s.grams)}{s.rule && ' · ' + s.rule}</small>)}
    {code && <small>Quy đổi gần đúng theo AUSNUT {code}</small>}
    <div className="market-fields">
      {number('stock','Có sẵn ('+unit+')')}
      <label>Cách mua<select aria-label="Cách mua" value={prefs.unit ?? 'loose'}
        onChange={e=>{
          const type=e.target.value;
          set({...prefs,unit:type==='loose'?undefined:type as Purchase['unit'],
            pack:type==='loose'?undefined:suggested?.size ?? (unit==='quả'?6:unit==='ml'?1000:500),price:undefined});
        }}>
        <option value="loose">Mua lẻ</option>
        {['gói','hộp','chai','túi'].map(v=><option key={v} value={v}>Theo {v}</option>)}
      </select></label>
      {prefs.unit && number('pack','Mỗi '+prefs.unit+' ('+unit+')')}
      {number('price','Giá (đ/'+preview.priceUnit+')')}
    </div>
    {suggested && !prefs.unit && <small>Nếu có bán theo {suggested.type}, thử {suggested.count} {suggested.type} × {quantity(suggested.size,unit)}
      {suggested.surplus > 0.001 ? ' (dư ' + quantity(suggested.surplus,unit) + ')' : ' (vừa đủ)'}.</small>}
    <span>{preview.enough ? 'Đã có đủ' : 'Cần mua ' + preview.label + (preview.cost == null ? '' : ' · ' + money(preview.cost))}
      {preview.toBuy - preview.missing > 0.001 && ' · Dư ' + quantity(preview.toBuy-preview.missing,unit)}</span>
    <div className="market-actions">
      <button className="btn-pill btn-forest btn-sm" disabled={!!prefs.unit && !prefs.pack}>Lưu</button>
      <button type="button" className="btn-pill btn-outline btn-sm" onClick={close}>Hủy</button>
      {originals.filter(o=>item.sources.some(s=>s.name===o.name)).map(o=>
        <button type="button" className="market-link" key={o.id} onClick={()=>editRecipe(o.id)}>Công thức · {o.name}</button>)}
    </div>
  </form>;
}

function RecipeEditor({item,saved,save,close}: {
  item: Ingredient; saved?: Recipe|'original'; save:(v?:Recipe|'original')=>void; close:()=>void;
}) {
  const reference=referenceRecipe(item.name);
  const recipe=saved==='original'?undefined:saved??reference;
  const [parts,setParts]=useState(recipe?.parts ?? [{name:'',grams:0}]);
  const [weight,setWeight]=useState(recipe?.yieldGrams ?? item.grams);
  const valid=weight>0 && parts.every(p=>p.name.trim() && p.grams>0);
  return <form className="market-form market-recipe" ref={el=>{
    if(el && !el.dataset.opened){el.dataset.opened='true';el.scrollIntoView({block:'nearest'});}
  }} onSubmit={e=>{e.preventDefault();if(valid)save({yieldGrams:weight,parts:parts.map(p=>({...p,name:p.name.trim()}))});}}>
    <strong>Công thức · {item.name}</strong>
    <small>{!saved && reference ? reference.source + ' · ' : ''}Nhập lượng mua cho một mẻ. Danh sách tự điều chỉnh theo khẩu phần.</small>
    <label>Thành phẩm (g)<input type="number" min="0.01" max="1000000" step="any" required value={weight||''}
      onChange={e=>setWeight(Number(e.target.value))}/></label>
    {parts.map((part,i)=><div className="market-part" key={i}>
      <label>Nguyên liệu {i+1}<input required maxLength={100} value={part.name}
        onChange={e=>setParts(parts.map((p,j)=>j===i?{...p,name:e.target.value}:p))}/></label>
      <label>Gram<input type="number" required min="0.01" max="1000000" step="any" value={part.grams||''}
        onChange={e=>setParts(parts.map((p,j)=>j===i?{...p,grams:Number(e.target.value)}:p))}/></label>
      <button type="button" className="market-edit" aria-label={'Xóa nguyên liệu '+(i+1)} disabled={parts.length===1}
        onClick={()=>setParts(parts.filter((_,j)=>j!==i))}><X size={16}/></button>
    </div>)}
    <button type="button" className="market-link" onClick={()=>setParts([...parts,{name:'',grams:0}])}>+ Thêm nguyên liệu</button>
    <div className="market-actions">
      <button className="btn-pill btn-forest btn-sm" disabled={!valid}>Lưu công thức</button>
      <button type="button" className="btn-pill btn-outline btn-sm" onClick={close}>Hủy</button>
      {recipe && <button type="button" className="market-link" onClick={()=>save('original')}>Giữ món gốc</button>}
      {saved && <button type="button" className="market-link" onClick={()=>save()}>Khôi phục mặc định</button>}
    </div>
  </form>;
}
