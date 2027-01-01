"""Offline 487. Run in a dedicated Python process with backend dependencies."""
import argparse, json, sys
from copy import copy
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
from nutrition_service.main import Engine, BUNDLE_HASH, HISTORY_DAYS, Recommend
from nutrition_service import v7
from .breakfast import options_for

def reuse_completion_tables():
    """Reuse only the bundled solver's inventory tables across equivalent filters."""
    from contextual_quality_teacher_v1 import Teacher
    from target_v3_day_engine_v1 import V3CompletionMath
    from contextual_completion_v1 import digest

    if V3CompletionMath.__init__ is not Teacher.__init__:
        return
    last = None

    def initialize(self, items, config, schema):
        nonlocal last
        # Cache a plain Teacher only. PreferenceCompletion creates fresh
        # matches, likes and candidate days for each call after super().
        cached = last
        if (cached is None or cached.config is not config or cached.schema is not schema
                or cached.inventory_key != digest(items) or cached.config_key != digest(config)):
            cached = Teacher(items, config, schema)
            last = cached
        self.__dict__.update(vars(cached))

    V3CompletionMath.__init__ = initialize


def extend(s,energy=False):
    from nutrition_preferences_v6_trial import FilteredNutrition, NutritionPreferencesTrial
    class Expanded(NutritionPreferencesTrial):
        def recommend(self,profile,*,liked_items=None,excluded_items=None):
            if not liked_items and not excluded_items:
                # The original no-preferences engine was initialized on 370 meals.
                return FilteredNutrition(self,self.items,[]).recommend(profile)
            return super().recommend(profile,liked_items=liked_items,excluded_items=excluded_items)

    data=(HERE/'catalog.json').read_bytes()
    if sha256(data).hexdigest()!='2688812ff33c2fab18a9f93e40486b2b257e033c06e32ff11d31ba267baba08f':
        raise ValueError('Catalog mismatch')
    catalog=json.loads(data)
    if energy:
        raw=(HERE/'extended.json').read_bytes()
        if sha256(raw).hexdigest()!='b2567cb7cbb9269b0adcb07e2190702213a63cbde38db4e9b8626fedf69b85de':
            raise ValueError('Energy catalog mismatch')
        bank=json.loads(raw)
        if bank['base']!=sha256(data).hexdigest():raise ValueError('Energy base mismatch')
        catalog['extra'].extend(bank['extra'][:18] if energy==505 else bank['extra'])
    if catalog['bundle']!=BUNDLE_HASH: raise ValueError('Bundle mismatch')
    m=s.model
    m.__class__=Expanded
    labels=json.loads((HERE/'vi.json').read_bytes())
    names={i:labels[k] for i,k in catalog['keys'].items()}
    names['50641']='Cà chua sống'
    for i,name in names.items():
        m.names[i]=m.food_labels_vi[i]=name
        m.display[i]=dict(display_name_vi=name,translation_status='offline_key')
        m.preference_entries.setdefault('food:'+i,(name,{int(i)}))
    for i,desc in m.display.items():
        if not desc.get('display_name_vi') and m.food_labels_vi.get(str(i)):
            desc.update(display_name_vi=m.food_labels_vi[str(i)],translation_status='catalog_vi')
    m.items=list(m.items)
    extra={}
    for r in catalog['extra']:
        x=r['item']
        mid=x['meal_id']
        if mid in s.inv: raise ValueError('Duplicate meal')
        extra[mid]=r
        for l in r['liquids']:l['name']=labels[l['name']]
        m.items.append(x)
        m.byid[mid]=s.inv[mid]=s.adapter.inventory[mid]=x
        m.groups[mid]=set(r['groups'])
        m.presentation[str(mid)]=m.lunch_review.trial.presentation[str(mid)]=dict(title=r['title'],source_meal_ids=[],featured_id=None)
    m.expected_meal_count=len(m.items)
    store=s.adapter.store=v7.AnonymousStore(s.adapter.store)
    store.items={x['meal_id']:x for x in m.items}
    expected=505 if energy==505 else (514 if energy else 487)
    if len(store.items)!=expected:raise ValueError('Inventory mismatch')
    store.metadata=dict(store.metadata)
    for x in m.items:
        for i,g in x['complete_recipe_signature']:
            store.metadata.setdefault(str(i),dict(category='unclassified',preparation=[]))
    return extra

class Planner:
    def __init__(self,root,energy=False):
        self.s=Engine(root/'new',root/'new.sqlite').selector
        reuse_completion_tables()
        self.extra=extend(self.s,energy)
        self.prefer_new_core=bool(energy)
        self.refresh_catalog_indexes()

    def refresh_catalog_indexes(self):
        from ..rotate_main_487 import MainRotation
        from .main_quality import MainMealQuality
        self.sets={i:r for i,r in self.extra.items() if r['components']}
        self.rot=MainRotation(self.s,self.sets)
        self.main_quality=MainMealQuality(self.s,self.rot)

    def with_admin_meal(self, record):
        item = record['item']
        mid = item['meal_id']
        if mid in self.s.inv:
            raise ValueError('Duplicate meal ID')
        view = copy(self)
        view.extra = {**self.extra, mid: record}
        view.s = selector = copy(self.s)
        selector.adapter = adapter = copy(self.s.adapter)
        selector.inv = adapter.inventory = {**self.s.inv, mid: item}
        selector.model = adapter.model = model = copy(self.s.model)
        model.items = [*model.items, item]
        model.byid = {**model.byid, mid: item}
        model.expected_meal_count = len(model.items)
        model.groups = {**model.groups, mid: set(record['groups'])}
        presentation = dict(title=record['title'], source_meal_ids=[], featured_id=None)
        model.presentation = {**model.presentation, str(mid): presentation}
        model.lunch_review = copy(model.lunch_review)
        model.lunch_review.trial = copy(model.lunch_review.trial)
        trial = model.lunch_review.trial
        trial.presentation = {**trial.presentation, str(mid): presentation}
        adapter.store = v7.AnonymousStore(adapter.store)
        adapter.store.items = {**adapter.store.items, mid: item}
        view.refresh_catalog_indexes()
        return view

    def available_view(self,blocked):
        """Keep metadata for past meals but filter every live search inventory."""
        from nutrition_preferences_v6_trial import FilteredNutrition
        view=copy(self)
        def filtered(src):
            if not blocked.intersection(src.model.byid):
                return src
            sel=copy(src)
            sel.adapter=copy(src.adapter)
            m=sel.model=sel.adapter.model=copy(src.model)
            m.items=[x for x in src.model.items if x['meal_id'] not in blocked]
            m.expected_meal_count=len(m.items)
            sel.adapter.store=v7.AnonymousStore(src.adapter.store)
            sel.adapter.store.items={x['meal_id']:x for x in m.items}
            class Available(type(m)):
                def recommend(self,profile,*,liked_items=None,excluded_items=None):
                    if not liked_items and not excluded_items:
                        return FilteredNutrition(self,self.items,[]).recommend(profile)
                    return super().recommend(profile,liked_items=liked_items,excluded_items=excluded_items)
            m.__class__=Available
            return sel
        view.s=filtered(self.s)
        view.rot=copy(self.rot)
        view.rot.s=view.s
        return view

    def blocked_meals(self, unavailable):
        blocked = set(unavailable)
        blocked.update(i for i, item in self.sets.items() if blocked.intersection(item['components']))
        return blocked

    def plan(self,request,days=1,*,variety=True,spread_likes=True,unavailable=(),personal=None):
        blocked=self.blocked_meals(unavailable)
        if not blocked<=self.s.model.byid.keys():
            raise ValueError('Unknown unavailable meal ID')
        if blocked:
            view=self.available_view(blocked)
            result=view.plan(request,days,variety=variety,spread_likes=spread_likes,personal=personal)
            if any(blocked.intersection(d['ids']) for d in result['days']):
                raise ValueError('Unavailable meal returned')
            result['unavailable']=sorted(blocked)
            result['available_count']=len(view.s.model.items)
            return result
        from target_method_v3 import estimate_targets,check_daily_totals
        from snack_day_solver_v2 import scalar
        q=Recommend.model_validate(request)
        if q.context is not None or not 1<=days<=3:raise ValueError('Anonymous, 1–3 days only')
        a=q.model_dump(exclude={'context','recent_days'})
        s=self.s
        m=s.model
        history=q.recent_days
        for h in history:
            if any(i not in m.byid for i in h) or [self.rot.slot[i] for i in self.rot.mains(h)]!=['breakfast','lunch','dinner']:
                raise ValueError('Invalid recent_days')
        prefs=('liked_items','excluded_items')
        for k in prefs:
            a[k]=list(dict.fromkeys(a[k]))
            for code in a[k]:
                if code not in m.preference_entries:raise ValueError('Unknown code '+code)
        likes,avoid=[set().union(*(m.preference_entries[i][1] for i in a[k])) for k in prefs]
        if likes & avoid:raise ValueError('Overlapping preferences')
        t=estimate_targets(q.profile)
        out=dict(target=t,days=[],**a)
        if t['status']!='estimated_for_pilot':return dict(out,status=t['status'])
        def inspect(ids):
            d=scalar(m.items,ids,t,m.config)
            if not d['valid'] or not check_daily_totals(d['totals'],t)['passes_v3_day_checks']:
                raise ValueError('Invalid day')
            matched,gap,rep=s.describe(d,a)
            return dict(ids=ids,matched=sorted(matched),large_snack=bool(gap),repeat=bool(rep),totals=d['totals'])
        skipped=[]
        def search(sel):
            if not {'breakfast','lunch','dinner'}<={x['slot'] for x in sel.model.items}:
                return None
            args=dict(a)
            for k in prefs:args[k]=[i for i in a[k] if i in sel.model.preference_entries]
            res=v7.recommend(sel,None,args)
            plan=res['baseline'].get('meal_plan')
            if not plan:return None
            ids=[x['meal_id'] for x in plan]
            unknown=sorted(set(ids)-{x['meal_id'] for x in m.items})
            if unknown:
                skipped.append(dict(catalog=len(sel.model.items),unknown_ids=unknown))
                return None
            if any(set(self.sets[i]['components']).intersection(ids) for i in ids if i in self.sets):return None
            return dict(inspect(ids),search=res['_v7'])
        base=search(s)
        if skipped:out['skipped_references']=skipped
        if not base and self.prefer_new_core:
            from .rescue514 import rescue
            selected,attempts=rescue(self,a,t,history)
            out['recovery_attempts']=attempts
            if selected:
                base=dict(inspect(selected),search=dict(selected='milp',retry_reason='no_verified_day'))
        if not base:return dict(out,status='no_verified_day')
        ref=base['ids']
        out.update(status='ok',reference_catalog=len(m.items),search=base['search'])
        options=None
        if self.prefer_new_core:
            from .balance import Balance
            balance=Balance(self,a,t)
        initial_history=list(history)
        for _ in range(days):
            ids=ref
            if history:
                if options is None:groups,options=options_for(s,self.sets,a,ref,self.rot)
                recent=[groups[self.rot.mains(h)[0]] for h in history[-2:]]
                def penalty(x):
                    g=groups[x['ids'][0]]
                    return (g==recent[-1],g in recent)
                proposal=min(options,key=penalty)['ids']
                ids=self.rot.select(a,ref,proposal,history,flexible_snacks=True,groups=groups,
                                    prefer_new_core=self.prefer_new_core)
            if self.prefer_new_core:
                ids=balance.select(ids,history)
            row=inspect(ids)
            if not set(base['matched'])<=set(row['matched']):raise ValueError('Lost preference')
            row['repeated_day']=bool(history and ids==history[-1])
            row['added_snack']=len(ids)>len(ref)
            out['days'].append(row)
            history.append(ids)
        out=self.finish(out,initial_history,variety=variety and self.prefer_new_core,spread_likes=spread_likes)
        if personal is not None:
            return personal.apply(self,out,initial_history)
        return out

    def finish(self,out,history,*,variety,spread_likes=False):
        from snack_day_solver_v2 import scalar
        from .variety514 import rotate,repeat_likes,rotate_favorite_dinner
        from .main_quality import improve_main_meals
        s=self.s
        m=s.model
        t=out['target']
        sequence=[row['ids'] for row in out['days']]
        history=list(history)
        if variety:
            for index,ids in enumerate(sequence):
                prior=history+sequence[:index]
                sequence[index]=rotate(self,out,t,ids,prior,sequence[index+1:])
        for index,row in enumerate(out['days']):
            ids=sequence[index]
            flexible=set()
            if variety and spread_likes and history:
                flexible=repeat_likes(self,out,ids,history[-1])
                if flexible:
                    ids=rotate(self,out,t,ids,history,sequence[index+1:],flexible=flexible)
            d=scalar(m.items,ids,t,m.config)
            if variety:
                d=rotate_favorite_dinner(self,out,t,d,history,sequence[index+1:])
                d=improve_main_meals(self,out,t,d,history,sequence[index+1:])
                ids=d['selected_ids']
                if history:
                    alternate = rotate(self,out,t,ids,history,sequence[index+1:],exact_only=True)
                    if alternate != ids:
                        ids = alternate
                        d = scalar(m.items,ids,t,m.config)
            matched,gap,rep=s.describe(d,out)
            lost=set(row['matched'])-set(matched)
            assert d['valid'] and lost<=flexible and len(lost)<=1
            if variety and spread_likes:
                row['rested_likes']=sorted(lost)
            row.update(ids=ids,matched=sorted(matched),large_snack=bool(gap),
                       repeat=bool(rep),totals=d['totals'],repeated_day=bool(history and ids==history[-1]))
            row['meals']=m.format_meals(d)
            from nutrition_display_vi_v6 import display_view
            view=display_view(dict(meal_plan=row['meals']),m.food_labels_vi)
            for meal,vi in zip(row['meals'],view['meals']):
                r=self.extra.get(meal['meal_id'])
                meal['title_vi']=vi['title']
                if r:meal.update(liquids=r['liquids'],source_url=r['source'],title_vi=r['title'])
            history.append(ids)
        out['recent_days']=history[-HISTORY_DAYS:]
        return out

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('profile',type=Path)
    parser.add_argument('--days',type=int,default=1)
    parser.add_argument('--out',type=Path)
    parser.add_argument('--energy',action='store_true')
    args=parser.parse_args()
    with TemporaryDirectory() as folder:
        planner=Planner(Path(folder),energy=args.energy)
        result=planner.plan(json.loads(args.profile.read_bytes()),args.days)
        data=json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)
        if args.out:
            args.out.write_text(data,encoding='utf8')
            print(result['status'],[x['ids'] for x in result['days']])
        else:print(data)
