"""Expose the verified 514-meal processor through the existing HTTP contract."""
from contextlib import closing
import json
import sqlite3
from threading import Lock

from fastapi import HTTPException

from .main import HISTORY_DAYS, format_payload
from .offline514.core.admin_meals import build_meal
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
        self.config_unavailable = set(unavailable)
        self.lock = Lock()
        with closing(sqlite3.connect(history)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS nutrition514_admin_meals(
                meal_id INTEGER PRIMARY KEY, request_key TEXT NOT NULL UNIQUE,
                body TEXT NOT NULL, record TEXT NOT NULL, admin_id INTEGER NOT NULL)""")
            for (record,) in db.execute('SELECT record FROM nutrition514_admin_meals ORDER BY meal_id'):
                self.planner = self.planner.with_admin_meal(json.loads(record))
            db.execute('CREATE TABLE IF NOT EXISTS nutrition514_paused_meals (meal_id INTEGER PRIMARY KEY)')
            db.execute("""CREATE TABLE IF NOT EXISTS nutrition514_requests(
                account TEXT NOT NULL, request TEXT NOT NULL, body TEXT NOT NULL,
                tokens TEXT NOT NULL, output TEXT NOT NULL, PRIMARY KEY(account,request))""")
        self._use_planner(self.planner)
        if not self.config_unavailable <= self.model.byid.keys():
            raise ValueError('Unknown unavailable meal ID')

    def _use_planner(self, planner):
        self.planner = self.processor._planner = planner
        self.model = planner.s.model

    def add_catalog_meal(self, body, admin_id):
        raw = body.model_dump_json(exclude={'request_key'})
        key = str(body.request_key)
        with closing(sqlite3.connect(self.history)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            existing = db.execute(
                'SELECT meal_id, body, admin_id FROM nutrition514_admin_meals WHERE request_key=?', (key,),
            ).fetchone()
            if existing:
                meal_id, prior, creator = existing
                if prior != raw or creator != admin_id:
                    raise HTTPException(409, 'Yêu cầu lưu đã được dùng cho dữ liệu khác.')
                return dict(meal_id=meal_id, title=self.planner.extra[meal_id]['title'])
            meal_id = db.execute(
                'SELECT COALESCE(MAX(meal_id), 2139999999) + 1 FROM nutrition514_admin_meals',
            ).fetchone()[0]
            record = build_meal(meal_id, body, self.model)
            planner = self.planner.with_admin_meal(record)
            db.execute('INSERT INTO nutrition514_admin_meals VALUES (?,?,?,?,?)',
                       (meal_id, key, raw, json.dumps(record, ensure_ascii=False, allow_nan=False), admin_id))
        self._use_planner(planner)
        return dict(meal_id=meal_id, title=body.title)

    def health(self):
        return dict(model_version='expanded56.txt', model_sha256=MODEL_SHA,
                    catalog_size=len(self.model.items), processor_version=VERSION, adaptive=True)

    def paused_meals(self):
        with closing(sqlite3.connect(self.history)) as db:
            return {meal_id for (meal_id,) in db.execute('SELECT meal_id FROM nutrition514_paused_meals')}

    def unavailable_meals(self):
        return self.planner.blocked_meals(self.config_unavailable | self.paused_meals())

    def set_meal_active(self, meal_id, active):
        if meal_id not in self.model.byid:
            raise HTTPException(404, 'Không tìm thấy bữa ăn trong danh mục.')
        if meal_id in self.config_unavailable:
            raise HTTPException(409, 'Bữa này đang bị tạm ngừng trong cấu hình máy chủ.')
        with closing(sqlite3.connect(self.history)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            if active:
                db.execute('DELETE FROM nutrition514_paused_meals WHERE meal_id=?', (meal_id,))
            else:
                db.execute('INSERT OR IGNORE INTO nutrition514_paused_meals VALUES (?)', (meal_id,))
                paused = {mid for (mid,) in db.execute('SELECT meal_id FROM nutrition514_paused_meals')}
                blocked = self.planner.blocked_meals(self.config_unavailable | paused)
                slots = {meal['slot'] for mid, meal in self.model.byid.items() if mid not in blocked}
                if not {'breakfast', 'lunch', 'dinner'} <= slots:
                    raise HTTPException(409, 'Cần giữ ít nhất một lựa chọn cho mỗi bữa chính.')
        return self.catalog_availability()

    def catalog_availability(self):
        paused = self.paused_meals()
        blocked = self.planner.blocked_meals(self.config_unavailable | paused)
        return {mid: ('configuration' if mid in self.config_unavailable else
                      'paused' if mid in paused else 'dependency') for mid in blocked}

    def _display_meals(self, meals):
        from nutrition_display_vi_v6 import display_view
        view = display_view({'meal_plan':meals}, self.model.food_labels_vi)
        for meal, item in zip(meals,view['meals']):
            item['title'] = meal.get('title_vi') or item['title']
            liquids = {part['id'] for part in meal.get('liquids', [])}
            drinks = [part for part in item['food'] if part['food_id'] in liquids]
            item['food'] = [part for part in item['food'] if part['food_id'] not in liquids]
            item['drink'].extend(drinks)
        return view

    def catalog_meals(self, meal_id=None):
        if meal_id is not None and meal_id not in self.model.byid:
            raise HTTPException(404, 'Không tìm thấy bữa ăn trong danh mục.')
        ids = [meal_id] if meal_id is not None else list(self.model.byid)
        total_kcal = sum(self.model.byid[mid]['nutrients']['kcal'] for mid in ids)
        meals = self.model.format_meals({'selected_ids':ids, 'totals':{'kcal':total_kcal or 1}})
        for meal in meals:
            extra = self.planner.extra.get(meal['meal_id'])
            if extra:
                meal.update(title_vi=extra['title'], liquids=extra['liquids'])
        views = self._display_meals(meals)['meals']
        if meal_id is not None:
            return dict(views[0], nutrients=meals[0]['nutrients'], fiber_total_g=meals[0]['fiber_total_g'])
        availability = self.catalog_availability()
        return {
            'processor_version': VERSION,
            'items': [
                dict(meal_id=meal['meal_id'], title=view['title'], slot=meal['slot'], label=meal['label'],
                     kcal=meal['nutrients']['kcal'], active=meal['meal_id'] not in availability,
                     unavailable_reason=availability.get(meal['meal_id']))
                for meal, view in zip(meals, views)
            ],
        }

    def _day(self, result, day):
        from target_method_v3 import check_daily_totals
        meals = [{**m,'display_title':m['title_vi']} for m in day['meals']]
        view = self._display_meals(meals)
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
        record_feedback = bool(consent and context.record_feedback)
        context_exclusions = {'record_feedback'} if record_feedback else set()
        if not context or not context.rated_meals:
            context_exclusions.add('rated_meals')
        raw = body.model_dump_json(exclude={'context': context_exclusions})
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
                                         record_feedback=record_feedback,
                                         rated_meals=context.rated_meals if consent else None,
                                         unavailable=self.config_unavailable | self.paused_meals())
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
                                 model_version='lightgbm-expanded56',data_version=f'protein-nap-plus-{len(self.model.items)}',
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
