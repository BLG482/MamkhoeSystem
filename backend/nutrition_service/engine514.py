"""Expose the verified 514-meal processor through the existing HTTP contract."""
from contextlib import closing
import json
import sqlite3
from threading import Lock

from fastapi import HTTPException

from .main import HISTORY_DAYS, format_payload
from .offline514.core.processor514 import Processor514, MODEL_SHA, VERSION
from .offline514.core.taste514 import swaps, feedback_order
from . import v7
from app.processors.base import ProcessorOutput


class Engine514:
    def __init__(self, root, history, unavailable=()):
        history = history.resolve()
        history.parent.mkdir(parents=True, exist_ok=True)
        self.history = history
        self.processor = Processor514(root, history, 'live')
        self.planner = self.processor._planner
        self.model = self.planner.s.model
        self.unavailable = tuple(unavailable)
        if not set(self.unavailable) <= self.model.byid.keys():
            raise ValueError('Unknown unavailable meal ID')
        self.lock = Lock()
        with closing(sqlite3.connect(history)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS nutrition514_requests(
                account TEXT NOT NULL, request TEXT NOT NULL, body TEXT NOT NULL,
                tokens TEXT NOT NULL, output TEXT NOT NULL, PRIMARY KEY(account,request))""")

    def health(self):
        return dict(model_version='expanded56.txt', model_sha256=MODEL_SHA,
                    catalog_size=len(self.model.items), processor_version=VERSION, adaptive=True)

    def _day(self, result, day):
        from nutrition_display_vi_v6 import display_view
        from target_method_v3 import check_daily_totals
        meals = [{**m,'display_title':m['title_vi']} for m in day['meals']]
        view = display_view({'meal_plan':meals}, self.model.food_labels_vi)
        for meal, item in zip(meals,view['meals']):
            item['title'] = meal['title_vi']
            liquids = {part['id'] for part in meal.get('liquids', [])}
            drinks = [part for part in item['food'] if part['food_id'] in liquids]
            item['food'] = [part for part in item['food'] if part['food_id'] not in liquids]
            item['drink'].extend(drinks)
        return dict(meal_plan=meals, display_vi=view, totals=day['totals'],
                    numeric_v3_checks=check_daily_totals(day['totals'],result['target']),
                    preferences=dict(liked_items=result['liked_items'],excluded_items=result['excluded_items'],
                                     matched_liked_items=day['matched']),
                    observations=dict(large_snack=day['large_snack'],repeat=day['repeat'],
                                      learned_swap=day.get('learned_swap',False)))

    def recommend(self, body):
        if body.context and (body.context.blind_evaluation or body.context.preference_shift):
            raise HTTPException(422, 'Chế độ đánh giá thử chỉ có trong bộ V7 cũ.')
        args = body.model_dump(exclude={'context','recent_days'})
        # The main API sends applied menus newest first. Older plans may use a catalog we cannot compare.
        history = []
        for ids in body.recent_days:
            if (set(ids)<=self.model.byid.keys()
                    and [self.planner.rot.slot[i] for i in self.planner.rot.mains(ids)]==['breakfast','lunch','dinner']):
                history.append(ids)
        args['recent_days'] = list(reversed(history[:HISTORY_DAYS]))
        context = body.context
        consent = bool(context and context.training_consent)
        raw = body.model_dump_json()
        if consent:
            identity = (context.account_id,str(context.request_id))
            with closing(sqlite3.connect(self.history)) as db:
                cached = db.execute('SELECT body,output FROM nutrition514_requests WHERE account=? AND request=?',identity).fetchone()
            if cached:
                if raw != cached[0]:
                    raise HTTPException(409,'Lượt đề xuất đã được dùng với dữ liệu khác.')
                return ProcessorOutput.model_validate_json(cached[1])
        try:
            result = self.processor.plan(args, account=context.account_id if consent else None,
                                         consent=consent, use_learned=context.use_learned if consent else False,
                                         unavailable=self.unavailable)
        except ValueError as exc:
            raise HTTPException(422,str(exc)) from exc
        target = dict(result['target'])
        for key,prefix in (('kcal','kcal'),('protein_g','protein'),('carbs_g','carbs'),('fat_g','fat')):
            if key in target.get('bands',{}):
                target[prefix+'_min'],target[prefix+'_max'] = target['bands'][key]
        output = ProcessorOutput(execution_status='passed' if result['days'] else
                                 'infeasible' if result['status'].startswith('no_') else
                                 'invalid_input' if result['status'].startswith('invalid') else 'out_of_scope',
                                 result_code=result['status'], processor_version=VERSION,
                                 model_version='lightgbm-expanded56',data_version='protein-nap-plus-514',
                                 target_snapshot=target)
        tokens = {}
        if result['days']:
            day = result['days'][0]
            current = self._day(result,day)
            output.payload = format_payload(current)
            output.validation_snapshot = dict(current['numeric_v3_checks'],totals=day['totals'],
                total_kcal=day['totals']['kcal'],observations=current['observations'],preferences=current['preferences'],
                display_vi=current['display_vi'],selection={**result['search'],'recent_days':len(args['recent_days'])},
                unmatched_likes=v7.preference_search.missing_reasons(self.planner.s,current['preferences']))
            output.payload['meal_swaps'] = self._alternatives(result,day,args['recent_days'],tokens)
        if consent:
            with closing(sqlite3.connect(self.history)) as db,db:
                db.execute('INSERT INTO nutrition514_requests VALUES(?,?,?,?,?)',
                           (*identity,raw,json.dumps(tokens),output.model_dump_json()))
        return output

    def _alternatives(self, result, day, history, tokens):
        blocked = set(result.get('unavailable', ()))
        planner = self.planner.available_view(blocked) if blocked else self.planner
        variants = {(a,b):ids for a,b,ids in swaps(planner,result,day['ids'],history[-2:],history=history)}
        offers = day.get('offers')
        if offers is None:
            from meal_online_feedback import MealLearner
            store = self.planner.s.adapter.store
            learner = MealLearner(store.items,store.metadata)
            offers = [dict(a=a,b=b) for a,b in feedback_order(variants,self.planner.rot.slot,learner.features,{})]
        choices = []
        for offer in offers:
            a,b = offer['a'],offer['b']
            row = {**day,'ids':variants[a,b]}
            alternate = {**result,'days':[row]}
            self.planner.finish(alternate,history,variety=False)
            view = self._day(result,row)
            if 'token' in offer:
                tokens[f'{a}:{b}'] = offer['token']
            choices.append(dict(a=a,b=b,meals=format_payload(view)['meals'],view=view['display_vi'],
                totals=view['totals'],checks=view['numeric_v3_checks'],preferences=view['preferences'],
                observations=view['observations'],feedback='token' in offer,
                reason_food_ids=offer.get('reason_food_ids')))
        return choices

    def feedback(self, body):
        if not body.training_consent:
            raise HTTPException(403,'Cần đồng ý dùng dữ liệu phản hồi.')
        with closing(sqlite3.connect(self.history)) as db:
            row = db.execute('SELECT tokens FROM nutrition514_requests WHERE account=? AND request=?',
                             (body.account_id,str(body.request_id))).fetchone()
        token = json.loads(row[0]).get(f'{body.a}:{body.b}') if row else None
        if not token:
            raise HTTPException(404,'Không tìm thấy lựa chọn của lượt đề xuất này.')
        try:
            saved = self.processor.answer(token,body.choice,account=body.account_id,consent=True,
                                          reason_food_id=body.reason_food_id,
                                          reason_food_ids=body.reason_food_ids)
        except ValueError as exc:
            raise HTTPException(409,str(exc)) from exc
        return dict(saved=saved)
