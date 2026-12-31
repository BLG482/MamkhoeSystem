from collections import Counter
from types import SimpleNamespace
from .bounded_search import menus

def family(title):
    t=title.lower().replace('mỳ','mì')
    for group,patterns in [
        ('xôi',['xôi']),('muesli',['muesli','granola']),('bánh mì',['bánh mì','bagel']),
        ('ngũ cốc',['ngũ cốc','bánh ngũ cốc']),('trứng',['trứng']),('sữa chua',['sữa chua']),
        ('bún',['bún']),('phở',['phở']),('miến',['miến']),('bánh canh',['bánh canh'])]:
        if any(t.startswith(p) for p in patterns) or group=='bánh mì' and 'bagel' in t:return group
    return t

def options_for(s,sets,c,ref,rot):
    from nutrition_feedback_adapter import food_ids
    from contextual_quality_semantics_v1 import features56
    from prefix_energy_screen_v1 import EnergyScreen
    from target_method_v3 import estimate_targets,check_daily_totals
    from snack_day_solver_v2 import MACROS,scalar
    import numpy as np
    from rank56_day_engine_v1 import rule_score
    m=s.model
    screen=EnergyScreen(m.items,m.config)
    bfs=[x for x in m.items if x['slot']=='breakfast']
    others=[x for x in m.items if x['slot']!='breakfast']
    titles={i:m.presentation[str(i)]['title'] for i,x in m.byid.items() if x['slot']=='breakfast'}
    groups={i:family(t) for i,t in titles.items()}
    t=estimate_targets(c['profile'])
    avoid=set().union(*(m.preference_entries[k][1] for k in c['excluded_items']))
    ids=[];xx=[]
    for x in bfs:
        i=x['meal_id']
        if food_ids(x)&avoid or not screen.keep(t,[i]):continue
        if any(x['nutrients'][k]>t['bands'][k][1]+m.config['scalar_tolerance'] for k in MACROS):continue
        if x['nutrients']['sodium_mg']>=m.config['sodium_strict_upper_mg']:continue
        f=features56([x],t,[],i)
        xx.append([f[k] for k in m.schema]);ids.append(i)
    if not ids: return groups, [dict(ids=ref)]
    scores=([rule_score(m.items,t,[],i) for i in ids] if m.predict is None
            else m.predict(np.array(xx)))
    assert len(scores)==len(ids) and np.isfinite(scores).all()
    order=[i for i,v in sorted(zip(ids,scores),key=lambda z:(-z[1],z[0]))]
    lists={'eight':order[:8]}
    def inspect(selected):
        d=scalar(m.items,selected,t,m.config)
        assert d['valid'] and check_daily_totals(d['totals'],t)['passes_v3_day_checks']
        likes,gap,rep=s.describe(d,c)
        assert not any(food_ids(s.inv[i])&avoid for i in selected)
        error=sum(abs(d['totals'][k]/t['centers'][k]-1) for k in MACROS)/4
        return dict(ids=list(selected),likes=sorted(likes),gap=gap,repeat=bool(rep),pairs=d['repeated_food_pairs'],
                    snacks=d['snack_count'],p=d['P'],mass=d['max_solid_reference_g'],error=error)
    base=inspect(ref)
    original=base['ids'][0]
    offers={original:base}
    def candidates():
        yield from lists['eight']
        # First try a representative of each missing group, then higher-ranked variants.
        tail=order[8:]
        used=set()
        lists['extra']=[]
        for _ in range(12):
            available={groups[z] for z in offers}
            if len(available)>=3:break
            options=[z for z in tail if groups[z] not in available and z not in used]
            if not options:break
            seen=Counter(groups[z] for z in used)
            z=min(options,key=lambda k:seen[groups[k]])
            lists['extra'].append(z)
            used.add(z)
            yield z
    def quality(x):
        return (-len(x["likes"]),x["repeat"],x["gap"],x["pairs"],x["snacks"],x["p"],x["error"])
    for i in candidates():
        if i==original:continue
        # Each method gets identical completion effort per breakfast, independent of order.
        view=SimpleNamespace(model=SimpleNamespace(items=others+[s.inv[i]],config=m.config,preference_entries=m.preference_entries))
        options=[]
        for j,d in enumerate(menus(view,t,c,base['likes'],budget=dict(anchors=128,grids=32,checks=4000))):
            if j>=32:break
            selected=d['selected_ids']
            if any(set(sets[z]['components'])&set(selected) for z in selected if z in sets):continue
            if rot.similar(*rot.mains(selected)[1:]) and not rot.similar(*rot.mains(ref)[1:]):continue
            option=inspect(selected)
            assert set(base['likes'])<=set(option['likes'])
            if any(option[k]>base[k] for k in ['gap','repeat','pairs','p','snacks']):continue
            if option['mass']>max(900,base['mass']):continue
            options.append(option)
        if options:offers[i]=min(options,key=quality)
    return groups, sorted(offers.values(), key=quality)
