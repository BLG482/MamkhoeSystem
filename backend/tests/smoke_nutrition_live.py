"""Full local HTTP smoke test using a new synthetic account on demo MySQL."""
import json
import os
import secrets
import sys
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4
import httpx

base=os.getenv("MAMKHOE_SMOKE_API", "http://127.0.0.1:5173/api")
client=httpx.Client(base_url=base,timeout=120)
def call(method,path,body=None):
    resp=client.request(method,path,json=body)
    if resp.status_code>=400:
        raise RuntimeError(f"{method} {path}: {resp.status_code} {resp.text[:500]}")
    return resp.json()
email=f"nutrition-test-{uuid4().hex[:10]}@example.invalid"
password=secrets.token_urlsafe(20)
reg=call("POST","/auth/register",dict(display_name="Kiểm thử dinh dưỡng",email=email,password=password))
call("POST","/auth/verify-email",dict(email=email,code=reg["verification_demo_code"]))
login=call("POST","/auth/login",dict(email=email,password=password))
client.headers["Authorization"]="Bearer "+login["token"]
day=date.today()
if "--rotation" in sys.argv:
    call("PUT","/profile",dict(date_of_birth=day.replace(year=day.year-21, day=min(day.day,28)).isoformat(),
         sex_for_equation="male",activity_level="low_active",resistance_training=False))
    call("POST","/measurements",dict(height_cm=170,weight_kg=60,measurements_confirmed=True))
    call("POST","/goals",dict(domain="nutrition",goal_type="maintain"))
    flags=dict(healthy_adult_confirmed=True,pregnant_or_breastfeeding=False,eating_disorder_or_unexplained_weight_change=False)
    call("PUT","/nutrition/profile",flags)
    call("PUT","/nutrition/preferences",dict(liked_items=["food:356"],excluded_items=["food:732"]))
    call("PUT","/profile/training-consent",dict(training_consent=True))
    seen=set()
    for offset in range(3):
        request=dict(**flags,target_date=(day+timedelta(days=offset)).isoformat(),
                     client_request_key=str(uuid4()),use_learned=True)
        out=call("POST","/recommendations/nutrition",request)
        assert out["execution_status"]=="passed",out.get("error_message")
        validation=out["validation_snapshot"]
        assert validation["passes_v3_day_checks"]
        assert validation["selection"].get("recent_days",0)==offset
        plan=out["plan"]
        meals=plan["meals"]
        assert all(i["source_food_ref"]!="732" for m in meals for i in m["items"])
        def slot(m):
            info=m["nutrition_snapshot"]
            return (json.loads(info) if isinstance(info,str) else info)["slot"]
        mains={m["source_meal_ref"] for m in meals if slot(m) in ("breakfast","lunch","dinner")}
        assert len(mains)==3 and not seen.intersection(mains),mains
        seen.update(mains)
        saved=call("POST",f"/plans/{plan['plan_id']}/apply",dict(expected_row_version=plan["row_version"]))
        assert saved["status"]=="applied"
        print(request["target_date"],sorted(mains),validation["total_kcal"],flush=True)
    call("POST","/auth/logout")
    sys.exit(0)
birth=day.replace(year=day.year-25) if not (day.month==2 and day.day==29) else day.replace(year=day.year-25,day=28)
call("PUT","/profile",dict(date_of_birth=birth.isoformat(),sex_for_equation="male",activity_level="inactive",resistance_training=False))
call("POST","/measurements",dict(height_cm=174,weight_kg=60,measurements_confirmed=True))
call("POST","/goals",dict(domain="nutrition",goal_type="maintain"))
flags=dict(healthy_adult_confirmed=True,pregnant_or_breastfeeding=False,eating_disorder_or_unexplained_weight_change=False)
call("PUT","/nutrition/profile",flags)
call("PUT","/nutrition/preferences",dict(liked_items=["food:48788"],excluded_items=["food:48540"]))
call("PUT","/profile/training-consent",dict(training_consent=True))
catalog=call("GET","/recommendations/nutrition/catalog")
assert any(r["code"]=="food:48788" for r in catalog)
print("PASS registration, verification, login, profile, measurements, goal, preferences, consent",flush=True)
body=dict(**flags,target_date=day.isoformat(),client_request_key=str(uuid4()),use_learned=False)
r=call("POST","/recommendations/nutrition",body)
assert r["execution_status"]=="passed",r.get("error_message")
replay=call("POST","/recommendations/nutrition",body)
if replay!=r:
    def differences(a,b,path=""):
        if type(a)!=type(b):
            print(path,type(a).__name__,type(b).__name__,str(a)[:100],str(b)[:100])
        elif isinstance(a,dict):
            for k in a.keys()|b.keys():
                differences(a.get(k),b.get(k),path+"/"+k)
        elif isinstance(a,list):
            for i,(x,y) in enumerate(zip(a,b)):
                differences(x,y,path+"/"+str(i))
        elif a!=b:
            print(path,str(a)[:100],str(b)[:100])
    differences(r,replay)
    raise AssertionError("Request replay differs")
trial=r["validation_snapshot"]["feedback_trial"]
assert trial["choices"] and trial["learned"]==trial["baseline"]
choice=trial["choices"][0]
feedback=dict(request_id=r["request_id"],a=choice["a"],b=choice["b"],choice="B")
after=call("POST","/recommendations/nutrition/choice",feedback)
assert after["saved"] and after["learned"]!=trial["baseline"]
assert call("POST","/recommendations/nutrition/choice",feedback)["saved"] is False
print("PASS baseline, request retry, feedback, learned ranking",flush=True)
body.update(client_request_key=str(uuid4()),use_learned=True)
later=call("POST","/recommendations/nutrition",body)
assert later["execution_status"]=="passed",later.get("error_message")
plan=later["plan"]
assert any(m["source_meal_ref"]==str(choice["b"]) for m in plan["meals"])
foods={p["source_food_ref"] for m in plan["meals"] for p in m["items"]}
assert "48788" in foods and "48540" not in foods
applied=call("POST",f"/plans/{plan['plan_id']}/apply",dict(expected_row_version=plan["row_version"]))
assert applied["status"]=="applied"
assert any(p["plan_id"]==plan["plan_id"] and p["status"]=="applied" for p in call("GET","/plans?domain=nutrition"))
print("PASS learned plan saved in MySQL, applied, listed",flush=True)
report=dict(source="synthetic_local_smoke",account=login["account"]["account_id"],initial_plan_id=r["plan"]["plan_id"],
            learned_plan_id=plan["plan_id"],choice=feedback,original=trial["baseline"],after=after,applied=applied)
if "--shift" in sys.argv:
    import sqlite3
    from nutrition_service.evaluation import report as summarize
    account=str(report["account"])
    results=[]
    for i in range(5):
        body.update(client_request_key=str(uuid4()),use_learned=False,blind_evaluation=True,preference_shift=i==2)
        offer=call("POST","/recommendations/nutrition",body)
        assert call("POST","/recommendations/nutrition",body)==offer
        t=offer["validation_snapshot"]["feedback_trial"]
        assert t["blind"] and t["learned"] is None and t["memory"] is None and len(t["choices"])==1
        c=t["choices"][0]
        msg=dict(request_id=offer["request_id"],a=c["a"],b=c["b"],choice="A" if i<2 else "B")
        response=call("POST","/recommendations/nutrition/choice",msg)
        assert response["saved"] and response["learned"]["checks"]["passes_v3_day_checks"]
        assert call("POST","/recommendations/nutrition/choice",msg)["saved"] is False
        assert ("before_shift" in response["evaluation"]["scores"])==(i>=2)
        results.append(response["evaluation"])
        print("Blind",i+1,response["evaluation"]["phase"],flush=True)
    with sqlite3.connect(Path(".local/nutrition/history.sqlite").resolve().as_uri()+"?mode=ro",uri=True) as db:
        stats=summarize(db,[account])
        assert stats["counts"]==dict(requests=5,A=2,B=3)
    report.update(blind=results,stats=stats)
    print("PASS blind choices, change marker, report",account,flush=True)
path=".local/nutrition-shift-e2e.json" if "--shift" in sys.argv else ".local/nutrition-e2e.json"
Path(path).parent.mkdir(parents=True,exist_ok=True)
Path(path).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf8")
call("POST","/auth/logout")
