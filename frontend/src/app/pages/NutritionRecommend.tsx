import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, CalendarDays, Check, ChevronDown, CircleAlert, Leaf, Settings2, ShieldCheck, UserRound, X } from 'lucide-react';
import './nutrition-recommend.css';
import { nutritionMealTitle } from '../../api/nutritionTitles';
import { useMealImages } from '../../api/mealMedia';
import { Link, useOutletContext } from 'react-router';
import { api, session, type Bundle, type Summary } from '../../api/health';
import { ageAt, latest, today } from '../../api/profile';

type Flags = { healthy_adult_confirmed: boolean; pregnant_or_breastfeeding: boolean; eating_disorder_or_unexplained_weight_change: boolean };
type Prefs = { liked_items: string[]; excluded_items: string[] };
type Food = { food_id?: number; name: string; grams: number; weighing_note?: string };
type Meal = { meal_id: number; title: string; label: string; food: Food[]; drink: Food[] };
type Swap = { a: number; b: number; meal: Meal; feedback: boolean; reason_food_ids?: { A: number[]; B: number[] } | null };
type Validation = {
  totals?: Record<string, number>;
  display_vi?: { meals: Meal[] };
  meal_swaps?: Swap[];
};
type Result = {
  request_id: string; error_message?: string; validation_snapshot: Validation; plan: Summary | null;
};
function nutritionHealthReasons(flags: Flags | null, age: number): string[] {
  const reasons: string[] = [];
  if (age < 19) reasons.push('Hồ sơ chưa đủ 19 tuổi vào ngày áp dụng.');
  if (!flags) {
    reasons.push('Hồ sơ chưa lưu phần xác nhận sức khỏe.');
    return reasons;
  }
  if (!flags.healthy_adult_confirmed) reasons.push('Chưa xác nhận là người trưởng thành khỏe mạnh.');
  if (flags.pregnant_or_breastfeeding) reasons.push('Hồ sơ ghi đang mang thai hoặc cho con bú.');
  if (flags.eating_disorder_or_unexplained_weight_change) reasons.push('Hồ sơ ghi có rối loạn ăn uống hoặc thay đổi cân nặng bất thường.');
  return reasons;
}
const goalLabels: Record<string,string> = {maintain:'Duy trì',lose_weight:'Giảm cân',gain_muscle:'Tăng cơ'};
const format = (value: number) => value.toLocaleString('vi-VN',{maximumFractionDigits:1});

function Portions({items}:{items:Food[]}) {
  return <ul className="nr-portions">{items.map((item,i)=>
    <li key={i}><span>{item.name}{item.weighing_note&&<small>{item.weighing_note}</small>}</span>
      <strong>{format(item.grams)} g</strong></li>
  )}</ul>;
}

function displayTitle(meal: Meal) {
  return nutritionMealTitle(meal.meal_id,meal.title,meal.label,
    [...meal.food,...meal.drink].map(food=>({id:food.food_id,grams:food.grams})));
}

const defaultMealPhotos: Record<string, string> = {
  'bữa sáng': '/images/meal-oatmeal-mango.jpg',
  'bữa phụ sáng': '/images/meal-yogurt-banana.jpg',
  'bữa trưa': '/images/meal-tofu-noodles.jpg',
  'bữa phụ chiều': '/images/meal-avocado-toast.jpg',
  'bữa tối': '/images/meal-wildrice-mushroom-broccoli.jpg',
};

function MealPhoto({photo, fallback}:{photo?:string; fallback?:string}) {
  const sources = [...new Set([photo, fallback].filter(Boolean))];
  const [sourceIndex,setSourceIndex]=useState(0);
  const source=sources[sourceIndex];
  if(!source)return null;
  return <div className="nr-photo">
    <img key={source} src={source} alt="" loading="lazy" decoding="async" onError={()=>setSourceIndex(sourceIndex+1)}/>
    <small>Ảnh minh họa</small>
  </div>;
}

function MealContent({meal}:{meal:Meal}) {
  const fruit = meal.meal_id === 2134000023
    ? meal.food.filter(item => item.food_id === 49137 || item.food_id === 3974)
    : [];
  return <>
    <h3>{displayTitle(meal)}</h3>
    <Portions items={meal.food.filter(item => !fruit.includes(item))}/>
    {fruit.length > 0 && <>
      <h4>Trái cây ăn riêng</h4>
      <Portions items={fruit}/>
    </>}
    {meal.drink.length>0&&<><h4>Đồ uống</h4><Portions items={meal.drink}/></>}
  </>;
}

export function NutritionRecommend() {
  const {login}=useOutletContext<{login:()=>void}>();
  const token=session()?.token;
  const {images:mealPhotos}=useMealImages();
  const [bundle,setBundle]=useState<Bundle>();
  const [flags,setFlags]=useState<Flags|null>(null);
  const [prefs,setPrefs]=useState<Prefs>({liked_items:[],excluded_items:[]});
  const [catalog,setCatalog]=useState<{code:string;name:string}[]>([]);
  const [strength,setStrength]=useState<boolean | null>(null);
  const [goal,setGoal]=useState('');
  const [mode,setMode]=useState<'profile'|'trial'>('profile');
  const [rememberTrial,setRememberTrial]=useState(false);
  const [date,setDate]=useState(today());
  const [consent,setConsent]=useState(false);
  const [search,setSearch]=useState('');
  const [food,setFood]=useState('');
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const [response,setResponse]=useState<Result>();
  const [swapMeal,setSwapMeal]=useState<number>();
  const [swapIndex,setSwapIndex]=useState(0);
  const [reasonFoods,setReasonFoods]=useState<number[]>([]);
  const [saved,setSaved]=useState(false);
  const [notice,setNotice]=useState('');
  const resultRef=useRef<HTMLElement>(null);
  const shouldScroll=useRef(false);
  useEffect(()=>{
    if(!response?.plan||!shouldScroll.current)return;
    shouldScroll.current=false;
    resultRef.current?.focus({preventScroll:true});
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    resultRef.current?.scrollIntoView({behavior:reduced?'instant':'smooth',block:'start'});
  },[response]);

  useEffect(()=>{
    let live=true;
    setBundle(undefined);setResponse(undefined);setSwapMeal(undefined);setNotice('');setError('');
    if(token) Promise.all([api<Bundle>('/profile'),api<Flags|null>('/nutrition/profile','GET',undefined,true),
      api<Prefs>('/nutrition/preferences'),api<{code:string;name:string}[]>('/recommendations/nutrition/catalog')])
      .then(([b,f,p,c])=>{
        if(!live)return;
        setBundle(b);setFlags(f?{healthy_adult_confirmed:f.healthy_adult_confirmed,pregnant_or_breastfeeding:f.pregnant_or_breastfeeding,
          eating_disorder_or_unexplained_weight_change:f.eating_disorder_or_unexplained_weight_change}:null);
        setPrefs({liked_items:p.liked_items,excluded_items:p.excluded_items});setCatalog(c);setConsent(!!b.profile?.training_consent);
        const g=b.goals.find(x=>x.domain==='nutrition'&&x.status==='active')?.goal_type;
        setStrength(b.profile?.resistance_training ?? null);
        setGoal(g==='lose'?'lose_weight':g&&goalLabels[g]?g:'');
      }).catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false};
  },[token]);
  const label=(code:string)=>catalog.find(p=>p.code===code)?.name||code;
  function selectFood(kind:keyof Prefs){
    if(!food)return;
    const updated={liked_items:prefs.liked_items.filter(x=>x!==food),excluded_items:prefs.excluded_items.filter(x=>x!==food)};
    updated[kind].push(food);setPrefs(updated);
  }
  function checkSession(){if(session()?.token!==token)throw Error('Phiên làm việc đã thay đổi.');}
  const activeGoal=bundle?.goals.find(g=>g.domain==='nutrition'&&g.status==='active');
  const storedGoal=activeGoal?.goal_type==='lose'?'lose_weight':activeGoal?.goal_type;
  const trial=mode==='trial';
  const effectiveGoal=trial?goal:storedGoal;
  const effectiveStrength=trial?strength:bundle?.profile?.resistance_training;
  const age=bundle?.profile&&date?ageAt(bundle.profile.date_of_birth,date):0;
  const healthReasons=nutritionHealthReasons(flags,age);
  const setupIssue=!goalLabels[effectiveGoal??'']
    ? trial?'Chọn mục tiêu cho lượt này.':'Đặt mục tiêu dinh dưỡng trong Hồ sơ.'
    : effectiveStrength==null?'Chọn Có hoặc Không cho Tập kháng lực.':'';
  const canGenerate=!!date&&!setupIssue&&!healthReasons.length;

  async function generate(){
    if(pending||!bundle?.profile)return;
    if(!flags||!canGenerate)return;
    setPending(true);setError('');setNotice('');setResponse(undefined);setSwapMeal(undefined);setSaved(false);
    try{
      await api('/nutrition/preferences','PUT',prefs);checkSession();
      if(!trial&&!!bundle.profile.training_consent!==consent){
        await api('/profile/training-consent','PUT',{training_consent:consent});checkSession();
        setBundle(b=>b?.profile?{...b,profile:{...b.profile,training_consent:consent}}:b);
      }
      const result=await api<Result>('/recommendations/nutrition','POST',{
        ...flags,target_date:date,client_request_key:crypto.randomUUID(),
        use_learned:trial?!!bundle.profile.training_consent:consent,
        ...(trial?{temporary_goal:effectiveGoal,temporary_resistance_training:effectiveStrength,
          remember_trial_feedback:rememberTrial&&!!bundle.profile.training_consent}:{}),
      });
      checkSession();shouldScroll.current=true;setResponse(result);
      if(!result.plan)setError(result.error_message||'Chưa tìm được thực đơn phù hợp.');
    }catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  const options=response?.validation_snapshot.meal_swaps?.filter(x=>x.a===swapMeal)??[];
  const option=options[swapIndex];
  function toggleReason(foodId: number) {
    setReasonFoods(ids => ids.includes(foodId) ? ids.filter(id => id !== foodId) : [...ids, foodId]);
  }
  async function saveChoice(result: Result, selection: Swap, choice: 'A'|'B', foods?: number[]) {
    await api('/recommendations/nutrition/choice','POST',{
      request_id:result.request_id,a:selection.a,b:selection.b,choice,reason_food_ids:foods?.length ? foods : undefined
    });
    checkSession();
  }
  async function keepMeal(){
    if(!response||!option||pending||saved||!option.feedback)return;
    setPending(true);setError('');
    try{
      await saveChoice(response,option,'A');
      setSwapMeal(undefined);setReasonFoods([]);
      setNotice('Đã giữ bữa hiện tại và ghi nhớ lựa chọn.');
      // The pair has already been answered for this proposal.
      setResponse({...response,validation_snapshot:{...response.validation_snapshot,
        meal_swaps:response.validation_snapshot.meal_swaps?.filter(s=>s.a!==option.a||s.b!==option.b)}});
    }catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  async function confirmSwap(){
    if(!response?.plan||!option||pending||saved)return;
    setPending(true);setError('');
    try{
      const next=await api<Pick<Result,'plan'|'validation_snapshot'>>(
        '/recommendations/nutrition/'+response.plan.plan_id+'/swap','POST',
        {expected_row_version:response.plan.row_version,a:option.a,b:option.b});
      checkSession();
      shouldScroll.current=true;
      setResponse({...response,...next});
      setSwapMeal(undefined);
      setNotice('Đã đổi bữa trong thực đơn.');
      if(option.feedback){
        try{
          await saveChoice(response,option,'B',reasonFoods);
          setNotice('Đã đổi bữa và ghi nhớ lựa chọn.');
        }catch{
          if(session()?.token===token)setNotice('Đã đổi bữa. Chưa ghi được lựa chọn vào lịch sử sở thích.');
        }
      }
    }catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  async function apply(){
    if(!response?.plan||pending)return;
    setPending(true);setError('');
    try{
      await api('/plans/'+response.plan.plan_id+'/apply','POST',{expected_row_version:response.plan.row_version});
      checkSession();setSaved(true);
    }catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  const totals=response?.validation_snapshot.totals;
  const meals=response?.validation_snapshot.display_vi?.meals??[];
  const measurement=bundle&&latest(bundle);
  return <div className="container page-section nr-page">
    <header className="nr-intro">
      <div><span className="nr-kicker"><Leaf size={16}/> Dinh dưỡng</span>
        <h1>Thực đơn trong ngày</h1>
        <p>Chọn mục tiêu và món bạn thích. Sau khi xem thực đơn, bạn có thể đổi một bữa nếu có lựa chọn phù hợp.</p>
      </div>
      <Link to="/ho-so" className="nr-button nr-secondary">Hồ sơ và số đo</Link>
    </header>
    {!token ? (
      <div className="empty-filter-box">
        <Leaf size={36} className="admin-shield-icon" />
        <h2>Đăng nhập để tạo thực đơn cá nhân hóa</h2>
        <p>
          Thực đơn trong ngày được thiết kế theo hồ sơ thể trạng, mục tiêu năng lượng, sở thích món ăn và các điều kiện an toàn của riêng bạn.
        </p>
        <div className="cta-band-actions">
          <button type="button" className="btn-pill btn-forest" onClick={login}>
            Đăng nhập
          </button>
          <Link to="/dang-ky?redirect=/de-xuat/dinh-duong" className="btn-pill btn-outline">
            Tạo tài khoản
          </Link>
        </div>
      </div>
    ) : <>
      {bundle&&!bundle.profile&&<p>Hãy <Link to="/ho-so">bổ sung hồ sơ</Link> trước.</p>}
      {error&&!response?.plan&&<p className="nr-error" role="alert">{error}</p>}
      {bundle?.profile&&<form className="nr-panel nr-form" onSubmit={e=>{e.preventDefault();void generate();}}>
        <fieldset disabled={pending}>
          <div className="nr-section-head nr-setup-head"><h2>Thiết lập thực đơn</h2>
            <span className="nr-profile-summary"><UserRound size={16} aria-hidden="true"/> {age||'—'} tuổi · {measurement?.height||'—'} cm · {measurement?.weight||'—'} kg</span>
          </div>
          <div className="nr-mode-picker" role="group" aria-label="Thông tin dùng để đề xuất">
            <label><input type="radio" name="nutrition-mode" checked={!trial}
              onChange={()=>{setMode('profile');setConsent(!!bundle.profile?.training_consent);}}/>
              <UserRound size={18} aria-hidden="true"/><span>Dùng hồ sơ đã lưu</span>
            </label>
            <label><input type="radio" name="nutrition-mode" checked={trial}
              onChange={()=>{setMode('trial');setGoal(storedGoal??'');setStrength(bundle.profile?.resistance_training??null);setRememberTrial(false);setConsent(!!bundle.profile?.training_consent);}}/>
              <Settings2 size={18} aria-hidden="true"/><span>Tùy chỉnh cho lượt này</span>
            </label>
          </div>
          <div className="nr-fields nr-three nr-setup-fields">
            <label><span><CalendarDays size={16} aria-hidden="true"/> Ngày áp dụng</span>
              <input type="date" value={date} onChange={e=>setDate(e.target.value)} required/>
            </label>
            {trial
              ? <label>Mục tiêu<select value={goal} onChange={e=>setGoal(e.target.value)}>
                <option value="">Chọn mục tiêu</option>
                {Object.entries(goalLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
              </select></label>
              : <div className="nr-readout"><span>Mục tiêu đang dùng</span><strong>{goalLabels[storedGoal??'']||'Chưa chọn'}</strong>
                <Link to="/ho-so#muc-tieu">{goalLabels[storedGoal??'']?'Đổi mục tiêu':'Đặt mục tiêu'} <ArrowRight size={14} aria-hidden="true"/></Link>
              </div>}
            {trial
              ? <label>Tập kháng lực<select value={strength===null?'':strength?'yes':'no'} onChange={e=>setStrength(e.target.value===''?null:e.target.value==='yes')}>
                <option value="">Chọn Có hoặc Không</option><option value="yes">Có</option><option value="no">Không</option>
              </select></label>
              : <div className="nr-readout"><span>Tập kháng lực</span><strong>{effectiveStrength==null?'Chưa xác nhận':effectiveStrength?'Có':'Không'}</strong>
                {effectiveStrength==null&&<Link to="/ho-so#xac-nhan">Cập nhật hồ sơ <ArrowRight size={14} aria-hidden="true"/></Link>}
              </div>}
          </div>
          <div className={`nr-health ${healthReasons.length?'nr-health-blocked':''}`}>
            {healthReasons.length?<CircleAlert size={20} aria-hidden="true"/>:<ShieldCheck size={20} aria-hidden="true"/>}
            <div>
              <strong>{healthReasons.length?'Chưa thể tạo thực đơn tự động':'Đã xác nhận sức khỏe'}</strong>
              {healthReasons.length>0&&<ul>{healthReasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
            </div>
            <Link to="/ho-so#xac-nhan">Xem hồ sơ <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
          <details className="nr-preferences">
            <summary>Sở thích ăn uống <span>{prefs.liked_items.length} yêu thích · {prefs.excluded_items.length} muốn tránh <ChevronDown size={16}/></span></summary>
            <div className="nr-preferences-body">
              <div className="nr-fields">
                <label>Tìm món<input placeholder="Ví dụ cà rốt" value={search} onChange={e=>{setSearch(e.target.value);setFood('')}}/></label>
                <label>Chọn món<select value={food} onChange={e=>setFood(e.target.value)}><option value="">Chọn món</option>{catalog.filter(p=>p.name.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))).map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select></label>
              </div>
              <div className="nr-actions">
                <button className="nr-button nr-secondary" type="button" disabled={!food} onClick={()=>selectFood('liked_items')}>Thêm yêu thích</button>
                <button className="nr-button nr-secondary" type="button" disabled={!food} onClick={()=>selectFood('excluded_items')}>Thêm muốn tránh</button>
              </div>
              {(['liked_items','excluded_items'] as const).map(k=>prefs[k].length>0&&<div className="nr-tags" key={k}>
                <strong>{k==='liked_items'?'Yêu thích':'Muốn tránh'}</strong>
                {prefs[k].map(code=><button key={code} type="button" className="nr-chip" aria-label={'Bỏ '+label(code)} onClick={()=>setPrefs({...prefs,[k]:prefs[k].filter(x=>x!==code)})}>{label(code)} <X size={14}/></button>)}
              </div>)}
            </div>
          </details>
          {trial ? bundle.profile.training_consent&&<label className="nr-consent">
            <input type="checkbox" checked={rememberTrial} onChange={e=>setRememberTrial(e.target.checked)}/> Ghi nhớ phản hồi của lượt này
          </label> : <label className="nr-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Dùng phản hồi của tôi để cá nhân hóa thực đơn sau</label>}
          <div className="nr-generate">
            <button className="nr-button nr-primary" type="submit" disabled={!canGenerate}>{pending&&!response?'Đang tạo thực đơn…':'Tạo thực đơn'} <ArrowDown size={17}/></button>
            {setupIssue&&<span>{setupIssue}</span>}
          </div>
        </fieldset>
      </form>}
      {response?.plan&&totals&&<section ref={resultRef} tabIndex={-1} className="nr-result" aria-labelledby="nr-result-heading">
        <header className="nr-section-head"><div><h2 id="nr-result-heading">Thực đơn đề xuất</h2><p>{response.plan.period_start.split('-').reverse().join('/')}</p></div>
          <button className="nr-button nr-primary" disabled={pending||saved||!!option} onClick={apply}>{saved?<><Check size={17}/> Đã áp dụng</>:'Áp dụng thực đơn'}</button>
        </header>
        {notice&&<p className="nr-notice" role="status">{notice}</p>}
        {error&&<p className="nr-error" role="alert">{error}</p>}
        {!saved && (response.validation_snapshot.meal_swaps?.length ?? 0) === 0 && (
          <p className="nr-notice" role="status">
            Thực đơn hôm nay đã được cân chỉnh sát mục tiêu nên hiện chưa có lựa chọn đổi từng bữa. Bạn có thể cập nhật sở thích hoặc tạo lại để xem phương án khác.
          </p>
        )}
        <dl className="nr-totals">{([['Năng lượng','kcal','kcal'],['Chất đạm','protein_g','g'],['Bột đường','carbs_g','g'],['Chất béo','fat_g','g'],['Natri','sodium_mg','mg']] as const).map(([label,key,unit])=>
          typeof totals[key]==='number'&&<div key={key}><dt>{label}</dt><dd>{format(totals[key])} <small>{unit}</small></dd></div>)}</dl>
        <div className="nr-meals">{meals.map(meal=>{
          const canSwap=response.validation_snapshot.meal_swaps?.some(x=>x.a===meal.meal_id);
          const preview=meal.meal_id===swapMeal&&option;
          const visibleMeal=preview ? preview.meal : meal;
          const photo=mealPhotos?.[visibleMeal.meal_id];
          const fallback=defaultMealPhotos[visibleMeal.label.trim().toLocaleLowerCase('vi')];
          return <article className="nr-panel nr-meal" key={meal.meal_id}>
            <MealPhoto key={JSON.stringify([visibleMeal.meal_id,photo,fallback])} photo={photo} fallback={fallback}/>
            <div className="nr-meal-head"><h4>{meal.label}</h4>
              {canSwap&&!saved&&<button className="nr-button nr-secondary nr-small" disabled={pending} onClick={()=>{setSwapMeal(preview?undefined:meal.meal_id);setSwapIndex(0);setReasonFoods([]);}}>
                {preview?'Hủy xem':<><ArrowLeftRight size={15}/> Đổi bữa</>}
              </button>}
            </div>
            {preview?<div className="nr-swap">
              <label>Bữa thay thế<select value={swapIndex} disabled={pending} onChange={e=>{setSwapIndex(Number(e.target.value));setReasonFoods([]);}}>
                {options.map((swap,i)=><option value={i} key={swap.b}>{displayTitle(swap.meal)}</option>)}
              </select></label>
              <MealContent meal={option.meal}/>
              {option.feedback&&option.reason_food_ids&&
                (option.reason_food_ids.A.length>0||option.reason_food_ids.B.length>0)&&
                <details className="nr-reasons">
                  <summary>Lý do đổi bữa (không bắt buộc){reasonFoods.length > 0 && ` · Đã chọn ${reasonFoods.length}`}</summary>
                  <p>Có thể chọn nhiều món hoặc để trống.</p>
                  {[
                    { title: 'Không thích bữa hiện tại vì…', ids: option.reason_food_ids.A, meal },
                    { title: 'Thích bữa thay thế vì…', ids: option.reason_food_ids.B, meal: option.meal },
                  ].filter(group => group.ids.length > 0).map(group =>
                    <fieldset key={group.title} disabled={pending}>
                      <legend>{group.title}</legend>
                      {group.ids.map(id => <label key={id}>
                        <input type="checkbox" checked={reasonFoods.includes(id)} onChange={() => toggleReason(id)} />
                        <span>{[...group.meal.food, ...group.meal.drink].find(food => food.food_id === id)?.name ?? label('food:'+id)}</span>
                      </label>)}
                    </fieldset>
                  )}
                  {reasonFoods.length > 0 && <button type="button" className="nr-button nr-secondary nr-small"
                    disabled={pending} onClick={() => setReasonFoods([])}>Bỏ qua lý do</button>}
                </details>}
              <div className="nr-swap-actions">
                <button className="nr-button nr-primary" disabled={pending} onClick={confirmSwap}>{pending?'Đang xử lý…':'Xác nhận đổi bữa'}</button>
                {option.feedback&&<button className="nr-button nr-secondary" disabled={pending} onClick={keepMeal}>Giữ bữa hiện tại</button>}
              </div>
            </div>:<MealContent meal={meal}/>}
          </article>;
        })}</div>
      </section>}
    </>}
  </div>;
}
