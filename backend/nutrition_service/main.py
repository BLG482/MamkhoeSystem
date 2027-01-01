"""HTTP nutrition engine, separate from Workout AI's dependency versions."""
from contextlib import asynccontextmanager, closing
from hashlib import sha256
from hmac import compare_digest
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Annotated, Literal
from uuid import uuid4, UUID
import json
import sqlite3
import sys
from zipfile import ZipFile

from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import Field, StrictBool, StrictInt
from pydantic_settings import BaseSettings, SettingsConfigDict
from app.processors.base import ProcessorOutput
from app.schemas.health import Input
from app.schemas.nutrition_catalog import NewCatalogMeal
from .swap_ready import SwapReady
from . import v7
from .evaluation import prepare, grade

BUNDLE = Path(__file__).with_name("model_bundle.zip")
BUNDLE_HASH = "3728bc96755c705d667c809a51201fcbf7e71ed3760e6e488409d0dfefdcc6c7"
HISTORY_DAYS = 7

class Settings(BaseSettings):
    nutrition_514: bool = True
    nutrition_unavailable_meals: list[StrictInt] = Field(default_factory=list)
    nutrition_catalog_token: str = ""
    nutrition_swap_ready: bool = True
    nutrition_v7: bool = True
    nutrition_v7_adaptive: bool = False
    model_config = SettingsConfigDict(env_file=".env",extra="ignore")
    nutrition_history_path: Path = Path(".local/nutrition/history.sqlite")

class Context(Input):
    account_id: str = Field(min_length=1,max_length=128)
    request_id: UUID
    training_consent: StrictBool = False
    use_learned: StrictBool = False
    record_feedback: StrictBool = True
    blind_evaluation: StrictBool = False
    preference_shift: StrictBool = False

class NutritionContext(Context):
    rated_meals: dict[int, Annotated[float, Field(ge=-.2, le=.2)]] = Field(default_factory=dict, max_length=100)

class Recommend(Input):
    profile: dict
    recent_days: list[list[int]] = Field(default_factory=list, max_length=HISTORY_DAYS)
    liked_items: list[str] = Field(default_factory=list,max_length=500)
    excluded_items: list[str] = Field(default_factory=list,max_length=500)
    context: NutritionContext | None = None

class Feedback(Context):
    a: int
    b: int
    choice: Literal["A","B","TIE","NEITHER","SKIP"]
    reason_food_id: StrictInt | None = None
    reason_food_ids: list[StrictInt] | None = Field(default=None, max_length=100)

class MealAvailability(Input):
    active: StrictBool


class AdminMealPublication(NewCatalogMeal):
    admin_id: StrictInt = Field(gt=0)


def summarize(plan):
    if not plan or not plan.get("meal_plan"):
        return None
    return dict(totals=plan["totals"], meals=plan["display_vi"]["meals"], checks=plan["numeric_v3_checks"])

def format_payload(plan):
    meals=[]
    display={v["meal_id"]:v for v in plan["display_vi"]["meals"]}
    for m in plan["meal_plan"]:
        view=display[m["meal_id"]]
        parts=view["food"]+view["drink"]
        meals.append(dict(meal_key=str(uuid4()), meal_role=m["label"], meal_name=m["display_title"],
            source_meal_ref=str(m["meal_id"]), nutrition_snapshot={**m["nutrients"], "slot":m["slot"],
                "fiber_total_g":m["fiber_total_g"],"source_meal_ids":view["source_meal_ids"]},
            items=[dict(item_order=i,source_food_ref=str(p["food_id"]),food_name=p["name"],
                        quantity_g=p["grams"],source_name=p["original_name"],weighing_note=p["weighing_note"])
                   for i,p in enumerate(parts,1)]))
    return {"meals":meals}


def attach_swaps(output, current, result):
    """Expose only verified alternatives that change one meal in the displayed day."""
    if not current.get("meal_plan"):
        return
    current_ids = [meal["meal_id"] for meal in current["meal_plan"]]
    review = result["choices"] + [dict(plan=result["baseline"])]
    swaps = []
    seen = set()
    for option in review:
        day = option["plan"]
        ids = [meal["meal_id"] for meal in day["meal_plan"]]
        changes = [i for i, (a,b) in enumerate(zip(current_ids, ids)) if a != b]
        if len(ids) != len(current_ids) or len(changes) != 1:
            continue
        i = changes[0]
        a,b = current_ids[i],ids[i]
        if (a,b) in seen or current["meal_plan"][i]["slot"] != day["meal_plan"][i]["slot"]:
            continue
        current_likes = set(current.get("preferences",{}).get("matched_liked_items",[]))
        if not current_likes.issubset(day.get("preferences",{}).get("matched_liked_items",[])):
            continue
        seen.add((a,b))
        swaps.append(dict(a=a,b=b,meals=format_payload(day)["meals"],view=day["display_vi"],
            totals=day["totals"], checks=day["numeric_v3_checks"], preferences=day.get("preferences",{}),
            observations=day["observations"],feedback=option.get("a")==a and option.get("b")==b))
    output.payload["meal_swaps"] = swaps

class Engine:
    def __init__(self,root,history):
        if sha256(BUNDLE.read_bytes()).hexdigest()!=BUNDLE_HASH:
            raise RuntimeError("Nutrition archive mismatch")
        with ZipFile(BUNDLE) as z:
            assert all(Path(n).name==n for n in z.namelist())
            z.extractall(root)
        p=root/"v6"
        with ZipFile(root/"v6.zip") as z:
            assert all(Path(n).name==n for n in z.namelist())
            z.extractall(p)
        sys.path[:0]=[str(p),str(root)]
        from nutrition_feedback_adapter import FeedbackNutrition,NutritionPreferencesTrial
        from meal_feedback_store import MealFeedbackStore
        history=history.resolve()
        history.parent.mkdir(parents=True,exist_ok=True)
        self.store=MealFeedbackStore(history,root/"v6.zip",root/"food-groups.json",source="live")
        self.model=NutritionPreferencesTrial(p,retain_liked_candidates=True)
        self.adapter=FeedbackNutrition(self.model,self.store)
        settings=Settings()
        self.selector=SwapReady(self.adapter) if settings.nutrition_swap_ready else None
        self.v7=settings.nutrition_v7 and self.selector is not None
        self.adaptive=self.v7 and settings.nutrition_v7_adaptive
        self.history=history
        self.lock=Lock()
        with closing(sqlite3.connect(history)) as db,db:
            db.execute("""CREATE TABLE IF NOT EXISTS nutrition_offers(
              account TEXT NOT NULL, request TEXT NOT NULL, body TEXT NOT NULL,
              response TEXT NOT NULL, output TEXT NOT NULL,
              PRIMARY KEY(account,request))""")

    def output(self,result,comparison=None):
        has=bool(result.get("meal_plan"))
        status=result["status"]
        target=result.get("target",{})
        bands=target.get("bands",{})
        targets=dict(target)
        for key,prefix in (("kcal","kcal"),("protein_g","protein"),("carbs_g","carbs"),("fat_g","fat")):
            if key in bands:
                targets[prefix+"_min"],targets[prefix+"_max"]=bands[key]
        validation={}
        if has:
            validation=dict(result["numeric_v3_checks"],totals=result["totals"],
                total_kcal=result["totals"]["kcal"],observations=result["observations"],
                preferences=result.get("preferences",{}),display_vi=result["display_vi"])
            if self.v7:
                validation["unmatched_likes"] = v7.preference_search.missing_reasons(
                    self.selector, validation["preferences"])
        if comparison is not None:
            validation["feedback_trial"]=comparison
        execution=("passed" if has else "infeasible" if status.startswith("no_") else
                   "invalid_input" if status.startswith("invalid") else "out_of_scope")
        return ProcessorOutput(execution_status=execution,result_code=status,
            error_message=None if has else result.get("message"),
            processor_version="nutrition-v6-feedback-pilot",model_version="lightgbm-417-v6",
            data_version="protein-nap-1.1-v6-370",target_snapshot=targets,
            validation_snapshot=validation,payload=format_payload(result) if has else {})

    def recommend(self,body):
        body = body.model_copy(update={"recent_days": body.recent_days[:3]})
        args=body.model_dump(exclude={"context","recent_days"})
        ctx=body.context
        if ctx and not ctx.record_feedback:
            raise HTTPException(422, "Cần R10 để dùng lượt tùy chỉnh mà không lưu phản hồi.")
        if ctx and ctx.preference_shift and not ctx.blind_evaluation:
            raise HTTPException(422,"Cần bật đánh giá để ghi mốc thay đổi.")
        if ctx and ctx.blind_evaluation and (not ctx.training_consent or ctx.use_learned):
            raise HTTPException(422,"Đánh giá cần đồng ý học và tắt áp dụng ML trước khi chọn.")
        # No consent: never restore account history or persist offers.
        if ctx is None or not ctx.training_consent:
            if not self.v7:
                return self.output(self.model.recommend(**args))
            r=v7.recommend(self.selector,None,args,body.recent_days)
            out=self.output(r["baseline"])
            attach_swaps(out,r["baseline"],r)
            out.processor_version=v7.VERSION
            out.validation_snapshot["selection"]=r["_v7"]
            return out
        account,request=ctx.account_id,str(ctx.request_id)
        params={"input":args,"use_learned":ctx.use_learned}
        if body.recent_days:params["recent_days"]=body.recent_days
        if ctx.blind_evaluation:params["blind_evaluation"]=True
        if ctx.preference_shift:params["preference_shift"]=True
        raw=json.dumps(params,sort_keys=True,ensure_ascii=False)
        with closing(sqlite3.connect(self.history)) as db:
            row=db.execute("SELECT body,output FROM nutrition_offers WHERE account=? AND request=?",(account,request)).fetchone()
        if row:
            if row[0]!=raw:raise HTTPException(409,"Request already used with other inputs")
            return ProcessorOutput.model_validate_json(row[1])
        if self.v7:
            r=v7.recommend(self.selector,account,args,body.recent_days)
            if self.adaptive and not ctx.blind_evaluation:
                v7.apply_adaptive(self.store,account,r)
                r["_v7"]["adaptive"]=True
        else:
            r=self.selector.recommend(account,args) if self.selector else self.adapter.recommend(account,**args)
        if ctx.blind_evaluation:
            with closing(sqlite3.connect(self.history)) as db:
                previous=db.execute("""SELECT json_extract(response,'$._evaluation.shift_at')
                    FROM nutrition_offers WHERE account=? AND json_extract(response,'$._evaluation.shift_at') IS NOT NULL
                    ORDER BY rowid DESC LIMIT 1""",(account,)).fetchone()
            r["_evaluation"]=prepare(self.store,account,r,ctx.preference_shift,previous[0] if previous else None)
        comparison=dict(baseline=summarize(r["baseline"]),memory=summarize(r["memory"]),
                        learned=summarize(r["learned"]),
                        choices=[dict(a=c["a"],b=c["b"],plan=summarize(c["plan"])) for c in r["choices"]])
        if ctx.blind_evaluation:
            comparison.update(memory=None,learned=None,blind=True,reverse=r["_evaluation"].get("reverse",False))
        current = (r["learned"] or r["baseline"]) if ctx.use_learned else r["baseline"]
        if self.v7 and ctx.use_learned and body.recent_days:
            current = v7.varied_learned(self.selector,r,body.recent_days)
        out=self.output(current,comparison)
        if not ctx.blind_evaluation:
            attach_swaps(out,current,r)
        if self.v7:
            out.processor_version=v7.VERSION
            out.validation_snapshot["selection"]=r["_v7"]
        elif self.selector:
            out.processor_version="nutrition-v6-swap-ready-1"
        with closing(sqlite3.connect(self.history)) as db,db:
            db.execute("INSERT INTO nutrition_offers VALUES(?,?,?,?,?)",(account,request,raw,
                        json.dumps(r,ensure_ascii=False,allow_nan=False),out.model_dump_json()))
        return out

    def feedback(self,body):
        if not body.training_consent:raise HTTPException(403,"Cần đồng ý dùng phản hồi.")
        account,request=body.account_id,str(body.request_id)
        with closing(sqlite3.connect(self.history)) as db:
            row=db.execute("SELECT response FROM nutrition_offers WHERE account=? AND request=?",(account,request)).fetchone()
        if not row:raise HTTPException(404,"Không tìm thấy lượt đề xuất.")
        r=json.loads(row[0])
        try:
            saved=self.adapter.answer(account,request,r,body.a,body.b,body.choice)
        except ValueError as exc:
            raise HTTPException(409,str(exc)) from exc
        after=self.adapter._compare(account,r["baseline"])
        if r.get("_v7",{}).get("adaptive"):
            v7.apply_adaptive(self.store,account,after)
        response=dict(saved=saved,baseline=summarize(after["baseline"]),memory=summarize(after["memory"]),
                      learned=summarize(after["learned"]))
        if "_evaluation" in r:
            meta=r["_evaluation"]
            response["evaluation"]=dict(phase=meta["phase"],scores=grade(meta,body.choice))
        return response

@asynccontextmanager
async def lifespan(app):
    with TemporaryDirectory(prefix="mamkhoe-nutrition-") as temp:
        settings = Settings()
        app.state.catalog_token = settings.nutrition_catalog_token
        if settings.nutrition_514:
            from .engine514 import Engine514
            app.state.engine = Engine514(Path(temp),settings.nutrition_history_path,settings.nutrition_unavailable_meals)
        else:
            app.state.engine = Engine(Path(temp),settings.nutrition_history_path)
        yield

app=FastAPI(title="Mầm Khỏe | Nutrition AI",lifespan=lifespan)

@app.get("/health")
def health(request: Request):
    engine=request.app.state.engine
    if hasattr(engine, "health"):
        return engine.health()
    return {"model_version":"lightgbm-417-v6","catalog_size":len(engine.model.items),
            "processor_version":v7.VERSION if engine.v7 else "v6","adaptive":engine.adaptive}

@app.get("/catalog")
def catalog(request: Request):
    model=request.app.state.engine.model
    return [{"code":code,"name":value[0]} for code,value in model.preference_entries.items()
            if code.startswith(("food:","dish:"))]

@app.get("/meal-catalog")
def meal_catalog(request: Request):
    engine = _catalog_engine(request)
    with engine.lock:
        return engine.catalog_meals()


@app.get("/meal-catalog/ingredients")
def meal_catalog_ingredients(request: Request):
    _catalog_engine(request)
    from .offline514.core.admin_meals import ingredient_catalog
    return ingredient_catalog()


@app.post("/meal-catalog", status_code=201)
def add_catalog_meal(body: AdminMealPublication, request: Request,
                     x_nutrition_catalog_token: str = Header("")):
    _require_catalog_token(request, x_nutrition_catalog_token)
    engine = _catalog_engine(request)
    with engine.lock:
        return engine.add_catalog_meal(body, body.admin_id)


@app.get("/meal-catalog/availability")
def meal_catalog_availability(request: Request):
    engine = _catalog_engine(request)
    return engine.catalog_availability()


@app.get("/meal-catalog/{meal_id}")
def meal_catalog_detail(meal_id: int, request: Request):
    engine = _catalog_engine(request)
    with engine.lock:
        return engine.catalog_meals(meal_id)


@app.put("/meal-catalog/{meal_id}/availability")
def update_meal_availability(meal_id: int, body: MealAvailability, request: Request,
                             x_nutrition_catalog_token: str = Header("")):
    _require_catalog_token(request, x_nutrition_catalog_token)
    engine = _catalog_engine(request)
    with engine.lock:
        return engine.set_meal_active(meal_id, body.active)


def _require_catalog_token(request, supplied):
    token = request.app.state.catalog_token
    if not token or not compare_digest(token.encode(), supplied.encode()):
        raise HTTPException(403, "Không có quyền cập nhật danh mục dinh dưỡng.")


def _catalog_engine(request: Request):
    engine = request.app.state.engine
    if not hasattr(engine, "catalog_meals"):
        raise HTTPException(503, "Chưa bật kho dinh dưỡng 514 bữa.")
    return engine


@app.post("/recommend",response_model=ProcessorOutput)
def recommend(body: Recommend,request: Request):
    engine=request.app.state.engine
    with engine.lock:
        return engine.recommend(body)

@app.post("/feedback")
def feedback(body: Feedback,request: Request):
    engine=request.app.state.engine
    with engine.lock:
        return engine.feedback(body)
