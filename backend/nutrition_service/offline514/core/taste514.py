"""Optional account-scoped reranking of verified swaps in the offline planner."""
from contextlib import closing
from collections import defaultdict
from heapq import nsmallest
from itertools import combinations
from pathlib import Path
from uuid import uuid4
from hashlib import sha256
import json,sqlite3

# Calibrated on simulated day-three swaps. Score units, not a probability.
MIN_SWAP_MARGIN = .09

def feedback_order(pairs, slots, features, counts):
    """Offer underrepresented meal times first, then distinct options within each slot."""
    counts = dict(counts)
    pending = list(pairs)
    chosen = defaultdict(set)
    while pending:
        def priority(pair):
            a,b = pair
            slot = slots[a]
            changed = features[b].keys() ^ features[a].keys()
            return counts.get(slot,0), -len(changed - chosen[slot])

        pair = min(pending,key=priority)
        pending.remove(pair)
        a,b = pair
        slot = slots[a]
        chosen[slot].update(features[b].keys() ^ features[a].keys())
        counts[slot] = counts.get(slot,0) + 1
        yield pair

def best_swap(options,score,minimum=0.):
    """Keep the original on ties. An option is (current, replacement, payload)."""
    best,winner=max(1e-10,minimum),None
    for a,b,row in options:
        diff=score(b)-score(a)
        if diff>best:best,winner=diff,row
    return winner

def preference_score(states, learner, mid):
    """Share ingredient evidence within one account. Preparation remains slot-specific."""
    slot = learner.items[mid]['slot']
    total = 0.
    for key, value in learner.features[mid].items():
        if key[0] in ('food', 'group'):
            for source, state in states.items():
                weight = 1. if source == slot else .5
                total += weight * value * state.weights.get(key, 0.)
                if key[0]=='food' and state.reasons:
                    total += weight * value * state.reason_score(key[1])
        elif slot in states:
            total += .25 * value * states[slot].weights.get(key, 0.)
    return total

def choose_personal_swap(options, states, learner, rated_meals=None):
    """Respect the latest explicit choice on a previously compared pair."""
    def allowed():
        for a, b, row in options:
            state = states.get(learner.items[a]['slot'])
            if state:
                previous = state.previous.get(tuple(sorted((a, b))))
                if previous and previous[0] == a:
                    continue
            yield a, b, row

    ratings = rated_meals or {}
    return best_swap(
        allowed(), lambda mid: preference_score(states, learner, mid) + ratings.get(mid, 0.),
        MIN_SWAP_MARGIN,
    )


def rebalance_from_feedback(planner, out, ids, past, near, states, learner):
    """Start with two swaps, then rejoin the day around unresolved feedback."""
    from snack_day_solver_v2 import scalar
    from target_method_v3 import check_daily_totals
    from .variety514 import history_score, replacements

    reason_codes = set().union(*(state.reasons for state in states.values()))
    if not reason_codes:
        return None
    selector = planner.s
    rotation = planner.rot
    model = selector.model
    target = out['target']
    reference = scalar(model.items, ids, target, model.config)
    liked, gap, repeat = selector.describe(reference, out)
    quality = planner.main_quality.score(ids)
    previous = [frozenset(row) for row in past]
    original = frozenset(ids)
    history_limit = history_score(original, previous)
    overlap_limits = [len(original.intersection(row)) for row in near]
    main_slots = ('lunch', 'dinner')
    pairs = ((a, b) for a, b in combinations(range(len(ids)), 2)
             if any(rotation.slot[ids[i]] in main_slots for i in (a, b)))

    def reason_value(mid):
        slot = rotation.slot[mid]
        return sum((1 if source == slot else .5) * state.reason_score(food)
                   for food in reason_codes.intersection(rotation.foods[mid])
                   for source, state in states.items())

    reasons = {mid: reason_value(mid) for mid in learner.items}
    scores = {mid: preference_score(states, learner, mid) for mid in learner.items}
    original_reason = sum(reasons[mid] for mid in ids)
    original_score = sum(scores[mid] for mid in ids)

    def rank(row, *, require_main_change=True):
        by_slot = {rotation.slot[mid]: mid for mid in row}
        changes = [(mid, by_slot[rotation.slot[mid]]) for mid in ids
                   if rotation.slot[mid] in by_slot and by_slot[rotation.slot[mid]] != mid]
        if require_main_change and not any(
            rotation.slot[a] in main_slots and reasons[b] > reasons[a] for a, b in changes
        ):
            return None
        if sum(reasons[mid] for mid in row) <= original_reason:
            return None
        gain = sum(scores[mid] for mid in row) - original_score
        if gain <= MIN_SWAP_MARGIN:
            return None
        if any(states[rotation.slot[a]].previous.get(tuple(sorted((a, b))), (None,))[0] == a
               for a, b in changes if rotation.slot[a] in states):
            return None
        selected = frozenset(row)
        risk = history_score(selected, previous)
        if risk[0] or risk > history_limit:
            return None
        if any(len(selected.intersection(other)) > limit for other, limit in zip(near, overlap_limits)):
            return None
        if any(a > b for a, b in zip(planner.main_quality.score(row), quality)):
            return None
        if any(selected.intersection(planner.sets[i]['components']) for i in row if i in planner.sets):
            return None
        return -gain, risk

    def candidates():
        for row, distance in replacements(planner, out, target, ids, pairs):
            if sum(a != b for a, b in zip(ids, row)) != 2:
                continue
            key = rank(row)
            if key is not None:
                yield *key, distance, tuple(row)

    def acceptable(day, *, allow_extra_snack=False):
        if any(day[key] > reference[key] for key in ('P', 'repeated_food_pairs')):
            return False
        if day['snack_count'] > reference['snack_count']:
            if not allow_extra_snack or day['extra_kcal'] > .30 * day['totals']['kcal']:
                return False
        if day['max_solid_reference_g'] > max(900, reference['max_solid_reference_g']):
            return False
        hits, new_gap, new_repeat = selector.describe(day, out)
        return set(liked) <= set(hits) and new_gap <= gap and new_repeat <= repeat

    for *_, row in nsmallest(48, candidates()):
        day = scalar(model.items, row, target, model.config)
        if day['valid'] and check_daily_totals(day['totals'], target)['passes_v3_day_checks'] and acceptable(day):
            return list(row)

    # Rejoin around a disliked main or a positively rated food absent from the day.
    disliked = {rotation.slot[mid]: reasons[mid] for mid in ids
                if rotation.slot[mid] in main_slots and reasons[mid] < 0}
    present = set().union(*(rotation.foods[mid] for mid in ids))
    positive = {food: sum(state.reason_score(food) for state in states.values())
                for food in reason_codes - present}
    preferred_foods = nsmallest(3, (food for food, value in positive.items() if value > 0),
                               key=lambda food: (-positive[food], food))
    if disliked or preferred_foods:
        from .bounded_search import menus

        blocked = {mid for mid in model.byid if mid in reasons
                   and rotation.slot[mid] in disliked and reasons[mid] <= disliked[rotation.slot[mid]]}
        for other, limit in zip(near, overlap_limits):
            if not limit:
                blocked.update(other)
        view = planner.available_view(blocked)
        anchors = ([None] if disliked else []) + preferred_foods
        for food in anchors:
            # A rejected main may need more candidate days than a single-food
            # anchor. Bound both searches so a request cannot run indefinitely.
            budget = dict(anchors=12, grids=12, checks=7200 if food is None else 1800)
            for day in menus(view.s, target, out, liked, required_food=food,
                             quality_limit=reference, budget=budget):
                row = day['selected_ids']
                if rank(row, require_main_change=food is None) is not None and acceptable(day, allow_extra_snack=True):
                    return list(row)
    return None

def swaps(p,out,ids,neighbors=(),*,history=()):
    from nutrition_service.preference_search import eligible_meals
    from snack_day_solver_v2 import scalar
    from target_method_v3 import check_daily_totals
    from .breakfast import family
    s=p.s
    m=s.model
    t=out['target']
    ref=scalar(m.items,ids,t,m.config)
    likes,gap,repeat=s.describe(ref,out)
    core=p.rot.mains(ids)
    slots={p.rot.slot[mid]:mid for mid in ids}
    def group(mid):return family(m.presentation[str(mid)]['title'])
    def risk(row,near):
        mains=p.rot.mains(row)
        old=p.rot.mains(near)
        return (len(set(row)&set(near)),int(mains==old),int(group(mains[0])==group(old[0])),
                sum(any(p.rot.similar(i,j) for j in old[1:]) for i in mains[1:]))
    caps=[risk(ids,h) for h in neighbors]
    previous_menus={frozenset(plan) for plan in history}
    for meal,_ in eligible_meals(s,out):
        b=meal['meal_id']
        a=slots.get(meal['slot'])
        if a is None or a==b:continue
        if any(not lo-1e-6<=ref['totals'][k]-s.inv[a]['nutrients'][k]+meal['nutrients'][k]<=hi+1e-6
               for k,(lo,hi) in t['bands'].items()):continue
        row=[b if i==a else i for i in ids]
        if frozenset(row) in previous_menus:continue
        if any(set(p.sets[i]['components']).intersection(row) for i in row if i in p.sets):continue
        d=scalar(m.items,row,t,m.config)
        if not d['valid'] or not check_daily_totals(d['totals'],t)['passes_v3_day_checks']:continue
        if any(d[k]>ref[k] for k in ('P','repeated_food_pairs')):continue
        if d['max_solid_reference_g']>max(900,ref['max_solid_reference_g']):continue
        hit,g,r=s.describe(d,out)
        if not set(likes)<=set(hit) or g>gap or r>repeat:continue
        if p.rot.similar(*p.rot.mains(row)[1:]) and not p.rot.similar(*core[1:]):continue
        if any(any(x>y for x,y in zip(risk(row,h),cap)) for h,cap in zip(neighbors,caps)):continue
        yield a,b,row

def catalog_key(store):
    return sha256(json.dumps([store.items, store.metadata], sort_keys=True).encode()).hexdigest()


class Taste:
    """Local trusted caller supplies the authenticated account. Never store profile data."""
    def __init__(self,p,path,account,*,consent,source,base_catalog_key=None):
        if consent is not True:raise PermissionError('Consent required')
        if not isinstance(account,str) or not account.strip() or source not in ('simulation','live'):
            raise ValueError('Invalid identity or source')
        self.path=Path(path).resolve()
        self.account=account
        self.use_learned=True
        self.record_feedback=True
        self.rated_meals={}
        self.items=p.s.adapter.store.items
        self.meta=p.s.adapter.store.metadata
        if len(self.items)<514:raise ValueError('Requires full 514 base catalog')
        key=base_catalog_key or catalog_key(p.s.adapter.store)
        self.key=(source,account,key)
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS taste514(
            source TEXT, account TEXT, catalog TEXT, token TEXT PRIMARY KEY,
            a INTEGER, b INTEGER, choice TEXT, seq INTEGER UNIQUE)""")

            db.execute("""CREATE TABLE IF NOT EXISTS taste514_reason(
                token TEXT PRIMARY KEY REFERENCES taste514(token), food INTEGER NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS taste514_reason_food(
                token TEXT REFERENCES taste514(token), food INTEGER NOT NULL, PRIMARY KEY(token, food))""")

    def reason_options(self,a,b):
        foods_a = {i for i,_ in self.items[a]['complete_recipe_signature']}
        foods_b = {i for i,_ in self.items[b]['complete_recipe_signature']}
        return {'A':sorted(foods_a-foods_b),'B':sorted(foods_b-foods_a)}

    def answer(self,token,choice,*,reason_food_id=None,reason_food_ids=None):
        """Record one choice with any distinguishing foods selected as reasons."""
        if choice not in ('A','B','TIE','NEITHER','SKIP'):raise ValueError('Unknown answer')
        foods = list(reason_food_ids or ())
        if reason_food_id is not None:
            foods.append(reason_food_id)
        if any(type(food) is not int for food in foods):
            raise ValueError('Food IDs must be integers')
        reasons = set(foods)
        with closing(sqlite3.connect(self.path)) as db,db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute("""SELECT choice,a,b FROM taste514
                           WHERE source=? AND account=? AND catalog=? AND token=?""",
                           (*self.key,token)).fetchone()
            if not row:raise ValueError('Unknown offer')
            if reasons:
                codes=self.reason_options(row[1],row[2])
                if choice not in ('A','B') or not reasons.issubset(codes['A']+codes['B']):
                    raise ValueError('Choose foods unique to one of the two meals')
            if row[0] is not None:
                saved = {food for food, in db.execute("""
                    SELECT food FROM taste514_reason WHERE token=?
                    UNION SELECT food FROM taste514_reason_food WHERE token=?""", (token, token))}
                if row[0] == choice and saved == reasons:
                    return False
                raise ValueError('Already answered')
            db.execute('UPDATE taste514 SET choice=?,seq=(SELECT COALESCE(MAX(seq),0)+1 FROM taste514) WHERE token=?',
                       (choice,token))
            db.executemany('INSERT INTO taste514_reason_food(token,food) VALUES(?,?)',
                           [(token, food) for food in sorted(reasons)])
            return True

    def restore(self):
        from meal_online_feedback import MealLearner
        learner=MealLearner(self.items,self.meta)
        learner.reason_history=defaultdict(list)
        with closing(sqlite3.connect(self.path)) as db:
            for event,a,b,choice,foods in db.execute("""SELECT token,a,b,choice,group_concat(food) FROM taste514
                LEFT JOIN (SELECT token,food FROM taste514_reason
                    UNION SELECT token,food FROM taste514_reason_food) USING(token)
                WHERE source=? AND account=? AND catalog=? AND choice IN ('A','B')
                GROUP BY token ORDER BY seq""",self.key):
                learner.record(self.account,event,a,b,choice)
                learner.reason_history[self.account,self.items[a]['slot']].append(
                    tuple(map(int, foods.split(','))) if foods else ())
        return learner

    def apply(self,p,out,history):
        from .local_taste514 import RevisionTaste
        from snack_day_solver_v2 import scalar
        learner=self.restore()
        states={slot:RevisionTaste.replay(learner,self.account,slot) for _,slot in learner.history}
        days=out['days']
        for j,d in enumerate(days):
            past=history+[r['ids'] for r in days[:j]]
            near=past[-2:]+[r['ids'] for r in days[j+1:]]
            winner=None
            if (states or self.rated_meals) and self.use_learned:
                before=p.main_quality.score(d['ids'])
                options=(option for option in swaps(p,out,d['ids'],near,history=past)
                         if all(a<=b for a,b in zip(p.main_quality.score(option[2]),before)))
                winner=choose_personal_swap(options,states,learner,self.rated_meals)
                if winner is None and states:
                    winner=rebalance_from_feedback(p,out,d['ids'],past,near,states,learner)
            if winner is None:winner=d['ids']
            d['learned_swap']=winner!=d['ids']
            d['ids']=winner
        with closing(sqlite3.connect(self.path)) as db,db:
            for j,d in enumerate(days):
                past=history+[r['ids'] for r in days[:j]]
                near=past[-2:]+[r['ids'] for r in days[j+1:]]
                offers=[]
                pairs = [(a,b) for a,b,_ in swaps(p,out,d['ids'],near,history=past)]
                counts = {slot:state.step for slot,state in states.items()}
                for a,b in feedback_order(pairs,p.rot.slot,learner.features,counts):
                    if not self.record_feedback:
                        offers.append(dict(a=a,b=b))
                        continue
                    token=uuid4().hex
                    db.execute('INSERT INTO taste514 VALUES(?,?,?,?,?,?,NULL,NULL)',(*self.key,token,a,b))
                    offers.append(dict(token=token,a=a,b=b,slot=p.rot.slot[a],
                                       reason_food_ids=self.reason_options(a,b),
                                       title=p.s.model.presentation[str(b)]['title']))
                d['offers']=offers
                rested=d.get('rested_likes',[])
                if rested:
                    day=scalar(p.s.model.items,d['ids'],out['target'],p.s.model.config)
                    hits=p.s.describe(day,out)[0]
                    d['rested_likes']=[key for key in rested if key not in hits]
        return p.finish(out,history,variety=False)
