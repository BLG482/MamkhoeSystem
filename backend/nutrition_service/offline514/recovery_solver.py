"""V2: compact ordinal ID tie objectives, preserving V1 discrete day ordering.

The solver creates research witnesses, not trained AI predictions. SciPy is lazy
loaded so the scalar and exhaustive reference can run without that dependency.
"""
import itertools
import math
import time

CORE=('breakfast','lunch','dinner')
OPTIONAL=('morning_snack','afternoon_snack')
ORDER=('breakfast','morning_snack','lunch','afternoon_snack','dinner')
MACROS=('kcal','protein_g','carbs_g','fat_g')


def recipe_signature(item):
    return tuple(tuple(c) for c in item['complete_recipe_signature'])


def scalar(items, selected_ids, target, config):
    """Check the actual discrete day; never trusts auxiliary solver variables."""
    index={m['meal_id']:m for m in items};errors=[]
    if len(selected_ids)!=len(set(selected_ids)):
        return dict(valid=False,violations=['duplicate_meal_id'],quality_key=None)
    if any(mid not in index for mid in selected_ids):
        return dict(valid=False,violations=['unknown_meal_id'],quality_key=None)
    selected=[index[mid] for mid in selected_ids]
    slots={s:[m for m in selected if m['slot']==s] for s in ORDER}
    if any(m['slot'] not in ORDER for m in selected):errors.append('unknown_slot')
    if any(len(slots[s])!=1 for s in CORE):errors.append('main_slot_count')
    if any(len(slots[s])>1 for s in OPTIONAL):errors.append('snack_slot_count')
    if errors:return dict(valid=False,violations=errors,quality_key=None)
    # Input lists may arrive in solver-column order or checkpoint slot order.
    # Fix accumulation order so round-tripped floating sums/keys are identical.
    selected=[m for s in ORDER for m in slots[s]]
    ns=sum(len(slots[s]) for s in OPTIONAL)
    if len({slots[s][0]['main_recipe_group'] for s in CORE})!=3:errors.append('main_recipe_group_repeated')
    if len({recipe_signature(m) for m in selected})!=len(selected):errors.append('complete_recipe_repeated')
    keys=(*MACROS,'sodium_mg','fiber_lower_bound_g','fruit_veg_lower_bound_g')
    totals={k:sum(m['nutrients'][k] for m in selected) for k in keys}
    if any(not math.isfinite(v) or v<0 for v in totals.values()) or totals['kcal']<=0:
        return dict(valid=False,violations=['invalid_nutrient_totals'],quality_key=None)
    tol=config['scalar_tolerance'];E=totals['kcal']
    for k in MACROS:
        lo,hi=target['bands'][k]
        if not lo-tol<=totals[k]<=hi+tol:errors.append('target_band_'+k)
    for k,factor,limits in [('protein_g',4,config['AMDR']['protein']),('carbs_g',4,config['AMDR']['carbs']),('fat_g',9,config['AMDR']['fat'])]:
        lo,hi=limits
        if not lo-tol<=factor*totals[k]/E<=hi+tol:errors.append('AMDR_'+k)
    if not totals['sodium_mg']<config['sodium_strict_upper_mg']:errors.append('sodium_strict_upper')
    if totals['fiber_lower_bound_g']<config['fiber_lower_bound_min_g']-tol:errors.append('fiber_lower_bound')
    if totals['fruit_veg_lower_bound_g']<config['verified_fruit_veg_min_g']-tol:errors.append('fruit_veg_lower_bound')
    core=sum(slots[s][0]['nutrients']['kcal'] for s in CORE);extra=E-core
    if core<=0:return dict(valid=False,violations=['nonpositive_core_kcal'],quality_key=None)
    for s,(lo,hi) in zip(CORE,config['meal_share_limits']):
        if not lo-tol<=slots[s][0]['nutrients']['kcal']/core<=hi+tol:errors.append('core_energy_share_'+s)
    if extra>core+tol:errors.append('extra_energy_exceeds_core')
    mass=max(m['solid_reference_g'] for m in selected)
    P=sum(m['P'] for m in selected);M=max(0,mass-900)/900
    R=sum(len(set(a['repeat_food_ids'])&set(b['repeat_food_ids'])) for a,b in itertools.combinations(selected,2))
    ids=tuple(slots[s][0]['meal_id'] if slots[s] else 0 for s in ORDER)
    quality=(int(mass>900),P+M,R,mass,ns,ids)
    return dict(valid=not errors,violations=errors,selected_ids=[mid for mid in ids if mid],ordered_slot_IDs=list(ids),
        quality_key=quality,totals=totals,core_kcal=core,extra_kcal=extra,snack_count=ns,P=P,M=M,
        core_energy_shares={s:slots[s][0]['nutrients']['kcal']/core for s in CORE},
        all_meal_energy_shares={s:sum(m['nutrients']['kcal'] for m in slots[s])/E for s in ORDER},
        fiber_total_g=None if any(m['fiber_total_g'] is None for m in selected) else sum(m['fiber_total_g'] for m in selected),
        fiber_unknown_food_ids=sorted({fid for m in selected for fid in m['fiber_unknown_food_ids']}),
        max_solid_reference_g=mass,repeated_food_pairs=R)


def exhaustive(items,target,config,snack_count):
    """Only for small verification catalogs, never the full 28-billion product."""
    slots={s:[m['meal_id'] for m in items if m['slot']==s] for s in ORDER}
    if math.prod(len(slots[s]) for s in CORE)*(1+len(slots[OPTIONAL[0]]))*(1+len(slots[OPTIONAL[1]]))>200000:
        raise ValueError('Exhaustive reference restricted to small verification catalogs')
    slots[OPTIONAL[0]]=[0]+slots[OPTIONAL[0]];slots[OPTIONAL[1]]=[0]+slots[OPTIONAL[1]]
    best=None;valid=0;examined=0
    for ids in itertools.product(*(slots[s] for s in ORDER)):
        if sum(ids[i]!=0 for i in [1,3])!=snack_count:continue
        examined+=1;r=scalar(items,[mid for mid in ids if mid],target,config)
        if r['valid']:
            valid+=1
            if best is None or r['quality_key']<best['quality_key']:best=r
    return dict(selected=best,valid_days=valid,examined=examined)


class LinearModel:
    def __init__(self,n):
        self.lb=[0.0]*n;self.ub=[1.0]*n;self.integer=[1]*n;self.rows=[];self.lower=[];self.upper=[]
    def var(self,lo=0,hi=math.inf,integer=False):
        at=len(self.lb);self.lb.append(lo);self.ub.append(hi);self.integer.append(int(integer));return at
    def add(self,values,lo=-math.inf,hi=math.inf):
        self.rows.append({i:float(v) for i,v in values.items() if v});self.lower.append(lo);self.upper.append(hi)
    def solve(self,objective,seconds):
        import numpy as np
        from scipy.optimize import milp,Bounds,LinearConstraint
        from scipy.sparse import csc_matrix
        rr=[];cc=[];vv=[]
        for r,values in enumerate(self.rows):
            for c,v in values.items():rr.append(r);cc.append(c);vv.append(v)
        matrix=csc_matrix((vv,(rr,cc)),shape=(len(self.rows),len(self.lb)))
        costs=np.zeros(len(self.lb))
        for i,v in objective.items():costs[i]=v
        return milp(costs,integrality=np.array(self.integer),bounds=Bounds(self.lb,self.ub),
                    constraints=LinearConstraint(matrix,self.lower,self.upper),
                    options={'mip_rel_gap':0.0,'time_limit':max(.001,seconds),'presolve':True})


def build_model(items,target,config,snack_count):
    model=LinearModel(len(items));slots={s:[i for i,m in enumerate(items) if m['slot']==s] for s in ORDER}
    for s in CORE:model.add({i:1 for i in slots[s]},1,1)
    for s in OPTIONAL:model.add({i:1 for i in slots[s]},0,1)
    model.add({i:1 for s in OPTIONAL for i in slots[s]},snack_count,snack_count)
    groups={m['main_recipe_group'] for m in items if m['slot'] in CORE}
    for g in groups:model.add({i:1 for i,m in enumerate(items) if m['slot'] in CORE and m['main_recipe_group']==g},hi=1)
    recipes={recipe_signature(m) for m in items}
    for sig in recipes:
        indices=[i for i,m in enumerate(items) if recipe_signature(m)==sig]
        if len(indices)>1:model.add({i:1 for i in indices},hi=1)
    tol=config['scalar_tolerance']
    for k in MACROS:
        lo,hi=target['bands'][k];model.add({i:m['nutrients'][k] for i,m in enumerate(items)},lo-tol,hi+tol)
    for k,factor,limits in [('protein_g',4,config['AMDR']['protein']),('carbs_g',4,config['AMDR']['carbs']),('fat_g',9,config['AMDR']['fat'])]:
        lo,hi=limits
        model.add({i:factor*m['nutrients'][k]-(lo-tol)*m['nutrients']['kcal'] for i,m in enumerate(items)},lo=0)
        model.add({i:factor*m['nutrients'][k]-(hi+tol)*m['nutrients']['kcal'] for i,m in enumerate(items)},hi=0)
    model.add({i:m['nutrients']['sodium_mg'] for i,m in enumerate(items)},hi=math.nextafter(config['sodium_strict_upper_mg'],-math.inf))
    model.add({i:m['nutrients']['fiber_lower_bound_g'] for i,m in enumerate(items)},lo=config['fiber_lower_bound_min_g']-tol)
    model.add({i:m['nutrients']['fruit_veg_lower_bound_g'] for i,m in enumerate(items)},lo=config['verified_fruit_veg_min_g']-tol)
    for slot,(lo,hi) in zip(CORE,config['meal_share_limits']):
        core=[i for s in CORE for i in slots[s]]
        model.add({i:items[i]['nutrients']['kcal']*((1 if items[i]['slot']==slot else 0)-(lo-tol)) for i in core},lo=0)
        model.add({i:items[i]['nutrients']['kcal']*((1 if items[i]['slot']==slot else 0)-(hi+tol)) for i in core},hi=0)
    model.add({i:m['nutrients']['kcal']*(1 if m['slot'] in OPTIONAL else -1) for i,m in enumerate(items)},hi=tol)
    large=model.var(hi=1,integer=True);big=[i for i,m in enumerate(items) if m['solid_reference_g']>900]
    for i in big:model.add({large:1,i:-1},lo=0)
    model.add({large:1,**{i:-1 for i in big}},hi=0)
    mass=model.var(hi=max(m['solid_reference_g'] for m in items));excess=model.var(hi=max(0,max(m['solid_reference_g'] for m in items)-900))
    for i,m in enumerate(items):model.add({mass:1,i:-m['solid_reference_g']},lo=0)
    model.add({excess:1,mass:-1},lo=-900)
    repeat={}
    foods=sorted({fid for m in items for fid in m['repeat_food_ids']})
    for fid in foods:
        indices=[i for i,m in enumerate(items) if fid in m['repeat_food_ids']]
        max_count=len({items[i]['slot'] for i in indices})
        if max_count<2:continue
        cost=model.var(hi=max_count*(max_count-1)/2);repeat[cost]=1
        # For integer n, max_k(k*n-k*(k+1)/2)=n*(n-1)/2.
        for k in range(1,max_count):model.add({cost:1,**{i:-k for i in indices}},lo=-k*(k+1)/2)
    objectives=[('large',{large:1}),('penalty',{**{i:m['P'] for i,m in enumerate(items)},excess:1/900}),
                ('repeat',repeat),('mass',{mass:1})]
    for slot in ORDER:
        if snack_count==0 and slot in OPTIONAL:continue
        # A selected ID is just an ordering label, not a numerical quantity.
        # Center at the absent-slot sentinel 0, including negative IDs, so an
        # optional empty slot has exactly the same position as in the V1 key.
        ordered=sorted({0}|{items[i]['meal_id'] for i in slots[slot]})
        ranks={mid:j for j,mid in enumerate(ordered)}
        objectives.append(('ID_'+slot,{i:ranks[items[i]['meal_id']]-ranks[0] for i in slots[slot]}))
    return model,objectives


def solve(items,target,config,snack_count,fallback_ids=None):
    """Sequential lex optimization with explicit time/numeric status and no-good cuts."""
    started=time.perf_counter();model,objectives=build_model(items,target,config,snack_count)
    phase_logs=[];best=None;cuts=0;proved=False;failed_status=None
    if fallback_ids:
        candidate=scalar(items,fallback_ids,target,config)
        if candidate['valid'] and candidate['snack_count']==snack_count:best=candidate
    budget=config['cumulative_seconds_per_profile_branch']
    def output(status):
        return dict(status=status,selected=best,quality_proved=proved,seconds=time.perf_counter()-started,
                    scalar_no_good_cuts=cuts,phases=phase_logs)
    for phase,objective in objectives:
        if not objective:continue
        while True:
            left=budget-(time.perf_counter()-started)
            if left<=0:return output('feasible_quality_not_proved' if best else 'timeout_unknown')
            res=model.solve(objective,min(config['solver_options']['time_limit'],left))
            log=dict(phase=phase,status=int(res.status),message=str(res.message),
                     fun=None if res.fun is None else float(res.fun),
                     gap=None if getattr(res,'mip_gap',None) is None else float(res.mip_gap))
            phase_logs.append(log)
            candidate=None;indices=[]
            if res.x is not None:
                indices=[i for i in range(len(items)) if res.x[i]>.5]
                integral=all(abs(res.x[i]-round(res.x[i]))<1e-6 for i in range(len(items)))
                candidate=scalar(items,[items[i]['meal_id'] for i in indices],target,config) if integral else None
                if candidate is not None and candidate['valid'] and candidate['snack_count']==snack_count:
                    if best is None or candidate['quality_key']<best['quality_key']:best=candidate
                else:
                    log['scalar_violations']=candidate['violations'] if candidate else ['nonintegral_selection']
                    if not integral:return output('input_or_numeric_error')
                    cuts+=1
                    if cuts>config['max_scalar_no_good_cuts']:return output('input_or_numeric_error')
                    model.add({i:1 for i in indices},hi=len(indices)-1)
                    continue
            if res.status==2:
                # Infeasibility after earlier optimal locks contradicts a known
                # candidate; do not report this as an infeasible original day.
                if best is not None:return output('input_or_numeric_error')
                return output('solver_reported_infeasible')
            if res.status!=0 or candidate is None:
                failed_status='feasible_quality_not_proved' if best else 'timeout_unknown' if res.status==1 else 'input_or_numeric_error'
                return output(failed_status)
            # Lock the actual independently recomputed criterion, not auxiliary
            # values that could be inflated before their own objective phase.
            values={'large':candidate['quality_key'][0],'penalty':candidate['quality_key'][1],
                    'repeat':candidate['quality_key'][2],'mass':candidate['quality_key'][3]}
            value=values[phase] if phase in values else sum(objective.get(i,0) for i in indices)
            if phase.startswith('ID_'):
                log['selected_meal_id']=candidate['ordered_slot_IDs'][ORDER.index(phase[3:])]
                log['objective_encoding']='ordinal_centered_at_absent_zero'
            if abs(float(res.fun)-value)>1e-6:
                log['objective_scalar_difference']=float(res.fun)-value
                return output('input_or_numeric_error')
            model.add(objective,hi=value+1e-9)
            break
    proved=True
    return output('scalar_verified_feasible')
