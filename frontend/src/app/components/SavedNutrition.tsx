import { nutritionMealTitle } from '../../api/nutritionTitles';
import { useEffect, useState } from 'react';
import { api, session, type Summary } from '../../api/health';

type Saved = Summary & { meals: { planned_meal_id: number; meal_name: string; meal_role: string; source_meal_ref?: string | null; items: { food_name: string; source_food_ref?: string | null; quantity_g: number }[] }[] };
export function SavedNutrition({tab}:{tab:'applied'|'preview'|'history'}) {
  const token=session()?.token;
  const [rows,setRows]=useState<Saved[]>([]);
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let live=true;
    setRows([]);setError('');
    if(token) api<Summary[]>('/plans?domain=nutrition')
      .then(list=>Promise.all(list.filter(p=>tab==='history'?['stopped','replaced'].includes(p.status):p.status===tab).map(p=>api<Saved>('/plans/'+p.plan_id))))
      .then(plans=>{if(live)setRows(plans)})
      .catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false};
  },[token,tab,reload]);
  async function action(plan:Saved,what:'apply'|'stop'){
    setPending(true);setError('');
    try{
      await api('/plans/'+plan.plan_id+'/'+what,'POST',{expected_row_version:plan.row_version});
      if(session()?.token===token)setReload(x=>x+1);
    }catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  if(!token)return null;
  return <section className="stack-col">
    {error&&<p role="alert" className="status-alert-card error">{error}</p>}
    {rows.map(p=><article className="panel-card" key={p.plan_id}>
      <h2>Thực đơn ngày {p.period_start.split('-').reverse().join('/')} · Phiên bản {p.revision}</h2>
      {p.meals.map(m=><details key={m.planned_meal_id}><summary>{m.meal_role} · {nutritionMealTitle(m.source_meal_ref,m.meal_name,m.meal_role,
        m.items.map(item=>({id:item.source_food_ref,grams:Number(item.quantity_g)})))}</summary><ul>{m.items.map((item,i)=><li key={i}>{item.food_name} · {Number(item.quantity_g).toLocaleString('vi-VN')} g</li>)}</ul></details>)}
      {p.status==='preview'&&<button className="btn-pill btn-coral" disabled={pending} onClick={()=>action(p,'apply')}>Áp dụng</button>}
      {p.status==='applied'&&<button className="btn-pill btn-outline" disabled={pending} onClick={()=>action(p,'stop')}>Dừng thực đơn</button>}
    </article>)}
  </section>;
}
