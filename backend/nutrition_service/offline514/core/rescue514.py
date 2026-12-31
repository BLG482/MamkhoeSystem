"""Bounded mixed-integer recovery only after both recommendation searches fail."""
from pathlib import Path
from runpy import run_path
from functools import lru_cache

@lru_cache(maxsize=1)
def builder():
    # The model archive also contains a scalar module with this name.
    return run_path(str(Path(__file__).resolve().parent.parent/'recovery_solver.py'))['build_model']

def rescue(planner,prefs,target,history):
    from nutrition_service.preference_search import eligible_meals
    from snack_day_solver_v2 import scalar,CORE,OPTIONAL
    from target_method_v3 import check_daily_totals
    s=planner.s
    m=s.model
    allowed=list(eligible_meals(s,prefs))
    items=[item for item,_ in allowed]
    index={item['meal_id']:i for i,item in enumerate(items)}
    if not set(CORE)<={item['slot'] for item in items}:return None,[]
    attempts=[]
    candidates=[]
    prior=set(history[-1]) if history else set()
    for count in (0,1,2):
        lp,objectives=builder()(items,target,m.config,count)
        for mid,entry in planner.sets.items():
            for other in entry['components']:
                if mid in index and other in index:lp.add({index[mid]:1,index[other]:1},hi=1)
        cost={index[mid]:1 for mid in prior if mid in index}
        for key in prefs['liked_items']:
            hit=lp.var(hi=1,integer=True)
            values={i:-1 for i,(_,foods) in enumerate(allowed) if foods&m.preference_entries[key][1]}
            values[hit]=1
            lp.add(values,hi=0)
            cost[hit]=-10
        gap=lp.var()
        for snack in OPTIONAL:
            for main in CORE:
                coeff={i:x['nutrients']['kcal']*(1 if x['slot']==snack else -1)
                       for i,x in enumerate(items) if x['slot'] in (snack,main)}
                coeff[gap]=-1
                lp.add(coeff,hi=0)
        cost[gap]=.05
        for _,weights in objectives[:3]:
            for j,w in weights.items():cost[j]=cost.get(j,0)+w
        sol=lp.solve(cost,3)
        attempts.append(dict(snacks=count,status=int(sol.status)))
        if sol.x is None:continue
        selected=[mid for mid,i in index.items() if sol.x[i]>.5]
        d=scalar(m.items,selected,target,m.config)
        if not d['valid'] or not check_daily_totals(d['totals'],target)['passes_v3_day_checks']:continue
        likes,excess,repeat=s.describe(d,prefs)
        rank=(bool(excess),-len(likes),repeat,len(prior.intersection(selected)),d['quality_key'])
        candidates.append((rank,d['selected_ids']))
    return (min(candidates)[1] if candidates else None),attempts
