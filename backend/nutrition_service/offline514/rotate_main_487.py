"""Request-local rotation after breakfast selection. History is oldest first."""
from types import SimpleNamespace
from itertools import islice


class MainRotation:
    def __init__(self, selector, sets):
        from nutrition_feedback_adapter import food_ids
        self.s = selector
        self.sets = sets
        self.foods = {i: frozenset(food_ids(x)) for i,x in selector.inv.items()}
        self.slot = {i:x['slot'] for i,x in selector.inv.items()}

    def mains(self, ids):
        return tuple(i for i in ids if self.slot[i] in ('breakfast','lunch','dinner'))

    def similar(self, i, j):
        if i == j:
            return True
        a,b = self.foods[i],self.foods[j]
        return (self.s.inv[i]['main_recipe_group']==self.s.inv[j]['main_recipe_group']
                or len(a & b) >= .65 * len(a | b))

    def select(self, profile, reference, proposal, history, *, retry=True, flexible_snacks=False, groups=None, prefer_new_core=False):
        """Keep the proposed breakfast, protect reference likes and daily checks."""
        from target_method_v3 import estimate_targets,check_daily_totals
        from snack_day_solver_v2 import scalar,MACROS
        if flexible_snacks:
            from .core.bounded_search import menus
        else:
            from nutrition_service.catalog_search import menus
        m = self.s.model
        t = estimate_targets(profile['profile'])
        def describe(ids):
            d=scalar(m.items,ids,t,m.config)
            if not d['valid'] or not check_daily_totals(d['totals'],t)['passes_v3_day_checks']:
                raise ValueError('Invalid daily totals')
            likes,gap,repeat=self.s.describe(d,profile)
            return d, set(likes), (gap, int(repeat), d['repeated_food_pairs'],d['snack_count'],d['P'])
        base,required,limit=describe(reference)
        required.update(describe(proposal)[1])
        previous=[self.mains(day) for day in history[-2:]][::-1]
        breakfast=self.mains(proposal)[0]
        if self.slot[breakfast]!='breakfast':raise ValueError('Missing breakfast')
        def conflict(ids):
            return any(set(self.sets[i]['components']).intersection(ids) for i in ids if i in self.sets)
        def score(ids, *, flexible=False):
            if conflict(ids):return None
            d,likes,checks=describe(ids)
            if not required<=likes:return None
            if any(a>b for j,(a,b) in enumerate(zip(checks,limit)) if j!=3 or not flexible):return None
            if flexible:
                snacks=[self.s.inv[i]['nutrients']['kcal'] for i in ids if i not in self.mains(ids)]
                if checks[0] or sum(snacks)>.30*d['totals']['kcal']:return None
            if d['max_solid_reference_g']>max(900,base['max_solid_reference_g']):return None
            _,lunch,dinner=self.mains(ids)
            if self.similar(lunch,dinner) and not self.similar(*self.mains(reference)[1:]):return None
            def overlap(day):
                return sum(any(self.similar(i,j) for j in day[1:]) for i in (lunch,dinner))
            error=sum(abs(d['totals'][k]/t['centers'][k]-1) for k in MACROS)/4
            return (tuple(overlap(day) for day in previous),-len(likes),checks,error)
        best=score(proposal)
        if best is None:raise ValueError('Unsafe proposed day')
        winner=list(proposal)
        if not previous or (not any(best[0]) and winner not in history[-2:]):return winner
        # Prefer no repetitions across both days. Fall back to one changed main.
        pool=[x for x in m.items if x['slot']!='breakfast' or x['meal_id']==breakfast]
        attempts=[(depth,('lunch','dinner')) for depth in range(len(previous),0,-1)]
        for depth,slots in attempts+[(1,('lunch',)),(1,('dinner',))]:
            if depth==1 and best[0][0]==0:break
            if len(slots)==1 and best[0][0]==0:break
            recent={i for day in previous[:depth] for i in day[1:]}
            eligible=[x for x in pool if x['slot'] not in slots or
                      not any(self.similar(x['meal_id'],j) for j in recent)]
            view=SimpleNamespace(model=SimpleNamespace(items=eligible,config=m.config,preference_entries=m.preference_entries))
            budget=dict(anchors=64,grids=24,checks=2000)
            for d in islice(menus(view,t,profile,sorted(required),budget=budget),48):
                ids=d['selected_ids']
                candidate=score(ids)
                if candidate is not None and candidate<best:
                    best,winner=candidate,list(ids)
            if not any(best[0]):break
        # If the entire core still repeats, free breakfast as well. Keep
        # days with a changed lunch/dinner ahead of breakfast-only changes.
        if retry and previous and self.mains(winner)==previous[0]:
            recent=set(previous[0][1:])
            for slots in [('lunch','dinner'),('lunch',),('dinner',),()]:
                pool=[x for x in m.items if
                      (x['slot']!='breakfast' or not self.similar(x['meal_id'],breakfast)) and
                      (x['slot'] not in slots or not any(self.similar(x['meal_id'],j) for j in recent))]
                view=SimpleNamespace(model=SimpleNamespace(items=pool,config=m.config,preference_entries=m.preference_entries))
                budget=dict(anchors=64,grids=16,checks=4000)
                candidates=[]
                for d in islice(menus(view,t,profile,sorted(required),budget=budget),96):
                    ids=d['selected_ids']
                    q=score(ids)
                    if q is None:continue
                    core=self.mains(ids)
                    candidates.append(((q[0][0],core in previous,q),list(ids)))
                if candidates:
                    winner=min(candidates)[1]
                    break
        # A constrained favorite may pin lunch or dinner. Search within the
        # original snack count before accepting an identical day.
        core_retry=prefer_new_core and self.mains(winner) in previous
        if retry and flexible_snacks and (winner in history[-2:] or core_retry):
            from snack_day_solver_v2 import ORDER
            snacks=[ORDER[1],ORDER[3]]
            allowed=[snacks] if limit[3]>=2 else ([[k] for k in snacks] if limit[3] else [[]])
            alternatives=[]
            backup=winner
            for keep in allowed:
                pool=[x for x in m.items if x['slot'] not in snacks or x['slot'] in keep]
                view=SimpleNamespace(model=SimpleNamespace(items=pool,config=m.config,preference_entries=m.preference_entries))
                budget=dict(anchors=96,grids=24,checks=4000)
                for d in islice(menus(view,t,profile,sorted(required),quality_limit=base,budget=budget),256):
                    ids=list(d['selected_ids'])
                    if ids in history[-2:] or (core_retry and self.mains(ids) in previous):continue
                    q=score(ids)
                    if q is not None:
                        alternatives.append(((q[0][0],self.mains(ids)==previous[0],ids in history[-2:],q),ids))
            if alternatives:winner=min(alternatives)[1]
            elif limit[3]<2:
                budget=dict(anchors=96,grids=24,checks=8000)
                for d in islice(menus(self.s,t,profile,sorted(required),quality_limit=base,budget=budget),512):
                    ids=list(d['selected_ids'])
                    if ids in history[-2:] or self.mains(ids) in previous:continue
                    q=score(ids,flexible=True)
                    if q is None:continue
                    same_morning=sum(self.similar(ids[0],h[0]) or bool(groups and groups[ids[0]]==groups[h[0]]) for h in previous)
                    energy={i:self.s.inv[i]['nutrients']['kcal'] for i in ids}
                    main=self.mains(ids)
                    ratio=max((energy[i] for i in ids if i not in main),default=0)/min(energy[i] for i in main)
                    repeated=sum(len(set(ids)&set(h)) for h in history[-2:])
                    alternatives.append(((q[0],same_morning,q[1],repeated,ratio,q[2:]),ids))
                if alternatives:winner=min(alternatives)[1]
            if core_retry and winner==backup and winner in history[-2:]:
                # If three different cores are unavailable, still try to change snacks.
                return self.select(profile,reference,proposal,history,retry=retry,
                                   flexible_snacks=True,groups=groups,prefer_new_core=False)
        return winner
