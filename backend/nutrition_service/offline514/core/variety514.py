"""Reduce repetitions across the recent applied menus without changing meal slots."""
from itertools import combinations
import numpy as np

def history_score(meals, history):
    """Prefer a new menu, then fewer shared meals weighted toward recent days."""
    return (meals in history,
            sum(weight * len(meals & previous) for weight, previous in enumerate(history, 1)))


def repeat_likes(planner, prefs, ids, previous):
    repeated=set(ids).intersection(previous)
    return {key for key in prefs['liked_items']
            if any(planner.rot.foods[i] & planner.s.model.preference_entries[key][1]
                   for i in repeated)}

def rotate_favorite_dinner(planner, prefs, target, day, recent, following):
    """Try relocating a favorite when its dinner repeats in the recent week."""
    from .bounded_search import menus

    s = planner.s
    ids = day['selected_ids']
    dinner = planner.rot.mains(ids)[2]
    neighbors = list(recent[-2:]) + list(following[:1])
    past = [frozenset(row) for row in recent]
    previous_score = history_score(frozenset(ids), past)
    if not any(dinner in previous for previous in recent):
        return day
    liked, gap, repeat = s.describe(day, prefs)
    if not any(planner.rot.foods[dinner] & s.model.preference_entries[key][1] for key in liked):
        return day
    blocked = {mid for row in (*recent, *following[:1]) for mid in row
               if planner.rot.slot[mid] == 'dinner'}
    view = planner.available_view(blocked)
    limits = [len(set(ids)&set(row)) for row in neighbors]
    quality_limit = planner.main_quality.score(ids)
    best = None
    winner = day
    for candidate in menus(view.s,target,prefs,liked,quality_limit=day,
                           budget=dict(anchors=12,grids=12,checks=3600)):
        meals = candidate['selected_ids']
        history_risk = history_score(frozenset(meals), past)
        if history_risk >= previous_score:
            continue
        if any(current > limit for current, limit in zip(planner.main_quality.score(meals), quality_limit)):
            continue
        if any(set(planner.sets[i]['components']).intersection(meals) for i in meals if i in planner.sets):
            continue
        if any(candidate[k]>day[k] for k in ('P','repeated_food_pairs')):
            continue
        if candidate['snack_count'] > day['snack_count'] and candidate['extra_kcal'] > .30 * candidate['totals']['kcal']:
            continue
        overlaps = [len(set(meals)&set(row)) for row in neighbors]
        if any(size>limit for size,limit in zip(overlaps,limits)):
            continue
        hits, new_gap, new_repeat = s.describe(candidate,prefs)
        if not set(liked)<=set(hits) or new_gap>gap or new_repeat>repeat:
            continue
        if new_gap==gap==0:
            score = (history_risk, sum(overlaps),len(set(ids)-set(meals)),tuple(meals))
            if best is None or score<best:
                winner,best = candidate,score
    return winner


def replacements(planner, prefs, target, ids, eligible_pairs):
    """Yield numerically plausible replacements in two of the existing slots."""
    from nutrition_service.preference_search import eligible_meals
    from snack_day_solver_v2 import MACROS
    s, r = planner.s, planner.rot
    cfg = s.model.config
    keys = (*MACROS,'sodium_mg','fiber_lower_bound_g','fruit_veg_lower_bound_g')
    nutrients = {i:np.array([v['nutrients'][k] for k in keys]) for i,v in s.inv.items()}
    choices = {r.slot[i]:[i] for i in ids}
    for meal,_ in eligible_meals(s,prefs):
        i = meal['meal_id']
        if r.slot[i] in choices and i not in ids:
            choices[r.slot[i]].append(i)
    bounds = np.array([target['bands'][k] for k in MACROS])
    center = np.array([target['centers'][k] for k in MACROS])
    for a,b in eligible_pairs:
        left,right = choices[r.slot[ids[a]]],choices[r.slot[ids[b]]]
        fixed = sum(nutrients[i] for j,i in enumerate(ids) if j not in (a,b))
        totals = fixed + np.array([nutrients[i] for i in left])[:,None,:] + np.array([nutrients[i] for i in right])
        valid = ((totals[:,:,:4]>=bounds[:,0]) & (totals[:,:,:4]<=bounds[:,1])).all(axis=2)
        valid &= totals[:,:,4]<cfg['sodium_strict_upper_mg']
        valid &= totals[:,:,5]>=cfg['fiber_lower_bound_min_g']
        valid &= totals[:,:,6]>=cfg['verified_fruit_veg_min_g']
        x,y = np.nonzero(valid)
        distances = np.abs(totals[x,y,:4]/center-1).mean(axis=1)
        for k in np.argsort(distances,kind='stable'):
            row = list(ids)
            row[a],row[b] = left[x[k]],right[y[k]]
            yield row, float(distances[k])


def rotate(planner, prefs, target, ids, recent, following=(), *, flexible=(), exact_only=False):
    from snack_day_solver_v2 import scalar
    from target_method_v3 import check_daily_totals
    from .breakfast import family
    if not recent:
        return ids
    past = [frozenset(row) for row in recent]
    old = past[:-2]
    recently_used = set().union(*past)
    if not recently_used.intersection(ids):
        return ids
    s=planner.s
    m=s.model
    r=planner.rot
    near=[recent[-1]]+([following[0]] if following else [])
    far=list(recent[-2:-1])+list(following[1:2])
    inv=s.inv
    day=scalar(m.items,ids,target,m.config)
    liked,gap,rep=s.describe(day,prefs)
    core=r.mains(ids)
    def kcal(i):return inv[i]['nutrients']['kcal']
    def ratio(row):
        main=r.mains(row)
        return max((kcal(i) for i in row if i not in main),default=0)/min(map(kcal,main))
    def group(i):return family(m.presentation[str(i)]['title'])
    def overlap(row,neighbor):
        a,b=r.mains(row),r.mains(neighbor)
        return (len(set(row)&set(neighbor)),len(set(a)&set(b)),
                int(group(a[0])==group(b[0])),
                sum(any(r.similar(i,j) for j in b[1:]) for i in a[1:]),
                int(a==b))
    limits=[overlap(ids,h) for h in near+far]
    original = frozenset(ids)
    old_risk = history_score(original, old)
    quality_limit = planner.main_quality.score(ids) if exact_only else ()
    repeated_count = len(original & recently_used)
    limit_ratio=max(.9,ratio(ids))
    cfg=m.config
    best=None
    winner=ids
    pairs=((a,b) for a,b in combinations(range(len(ids)),2)
           if ids[a] in recently_used or ids[b] in recently_used)
    for row,distance in replacements(planner,prefs,target,ids,pairs):
        membership = frozenset(row)
        if membership == original or membership in past:
            continue
        prior_risk = history_score(membership, old)
        if any(set(planner.sets[i]['components']).intersection(row) for i in row if i in planner.sets):continue
        main=r.mains(row)
        if r.similar(*main[1:]) and not r.similar(*core[1:]):continue
        if ratio(row)>limit_ratio:continue
        risk=[overlap(row,h) for h in near+far]
        if exact_only:
            if any(values[0] > cap[0] for values, cap in zip(risk, limits)):
                continue
            if len(membership & recently_used) >= repeated_count:
                continue
            if any(a > b for a, b in zip(planner.main_quality.score(row), quality_limit)):
                continue
        elif any(v>bound for values,cap in zip(risk,limits) for v,bound in zip(values,cap)):continue
        if prior_risk >= old_risk and not any(values[0]<cap[0] for values,cap in zip(risk,limits)):continue
        if prior_risk > old_risk:
            continue
        d=scalar(m.items,row,target,cfg)
        if not d['valid'] or not check_daily_totals(d['totals'],target)['passes_v3_day_checks']:continue
        if any(d[z]>day[z] for z in ('P','repeated_food_pairs')):continue
        if d['max_solid_reference_g']>max(900,day['max_solid_reference_g']):continue
        hits,g,repeat=s.describe(d,prefs)
        lost=set(liked)-set(hits)
        if not lost.issubset(flexible) or g>gap or repeat>rep:continue
        if len(lost)>1:continue
        score=(len(lost),prior_risk,sum(z[0] for z in risk),risk[0][0],sum(z[1] for z in risk),-len(hits),
               sum(i!=j for i,j in zip(row,ids)),distance,tuple(row))
        if best is None or score<best:
            winner,best=row,score
    return winner
