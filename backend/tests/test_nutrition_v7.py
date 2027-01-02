from pathlib import Path
import sqlite3
import uuid
import json
import pytest
from fastapi.testclient import TestClient
from nutrition_service.main import app

pytestmark = pytest.mark.usefixtures("legacy_nutrition")

SAMPLES = Path(__file__).parent / 'v7_examples'


def test_repair_and_unavailable_food(monkeypatch, tmp_path):
    monkeypatch.setenv("NUTRITION_HISTORY_PATH", str(tmp_path / "test.sqlite"))
    monkeypatch.setenv("NUTRITION_V7", "true")
    monkeypatch.setenv("NUTRITION_SWAP_READY", "true")
    req = json.loads((SAMPLES / "first.json").read_bytes())["request"]
    req["profile"].update(age=53, sex_for_equation="female", height_cm=161, weight_kg=59.3,
                          goal="lose_weight", activity_category="very_active", resistance_training=True)
    req.update(liked_items=["food:208680", "food:48571"], excluded_items=["food:49846", "food:914"])
    with TestClient(app) as client:
        out = client.post("/recommend", json=req).json()
        checks = out["validation_snapshot"]
        assert checks["selection"]["preference_repair"]
        assert checks["passes_v3_day_checks"] and not checks["unmatched_likes"]
        foods = {"food:" + item["source_food_ref"] for meal in out["payload"]["meals"] for item in meal["items"]}
        assert set(req["liked_items"]) <= foods and not foods.intersection(req["excluded_items"])
        req["profile"].update(age=21, sex_for_equation="male", height_cm=170, weight_kg=60,
                              goal="maintain", activity_category="low_active", resistance_training=False)
        req.update(liked_items=["food:356"], excluded_items=["food:732"])
        out = client.post("/recommend", json=req).json()
        checks = out["validation_snapshot"]
        assert checks["passes_v3_day_checks"]
        assert "2206.5 mg" in checks["unmatched_likes"]["food:356"]
        req["profile"].update(age=32, height_cm=179, weight_kg=82.8, goal="lose_weight",
                              activity_category="active", resistance_training=True)
        req.update(liked_items=["food:208152", "food:27318"], excluded_items=["food:678", "food:49009"])
        out = client.post("/recommend", json=req).json()
        checks = out["validation_snapshot"]
        assert checks["passes_v3_day_checks"] and checks["selection"]["preference_repair"]
        foods = {"food:" + item["source_food_ref"] for meal in out["payload"]["meals"] for item in meal["items"]}
        assert "food:208152" in foods and not foods.intersection(req["excluded_items"])


def test_rotation_without_training(monkeypatch,tmp_path):
    db = tmp_path / "rotation.sqlite"
    monkeypatch.setenv("NUTRITION_HISTORY_PATH",str(db))
    monkeypatch.setenv("NUTRITION_V7","true")
    monkeypatch.setenv("NUTRITION_SWAP_READY","true")
    req = json.loads((SAMPLES/"first.json").read_bytes())["request"]
    req["profile"].update(age=21,sex_for_equation="male",height_cm=170,weight_kg=60,
                          goal="maintain",activity_category="low_active",resistance_training=False)
    req.update(liked_items=[],excluded_items=[])
    with TestClient(app) as client:
        yesterday = client.post("/recommend",json=req).json()
        old = [int(m["source_meal_ref"]) for m in yesterday["payload"]["meals"]]
        req["recent_days"] = [old]
        today = client.post("/recommend",json=req).json()
        assert today["validation_snapshot"]["passes_v3_day_checks"]
        stats = today["validation_snapshot"]["selection"]
        assert stats["rotated"] and stats["repeated_mains_after"] < stats["repeated_mains_before"]
        ids = [int(m["source_meal_ref"]) for m in today["payload"]["meals"]]
        assert ids != old
        for swap in today["payload"]["meal_swaps"]:
            assert swap["checks"]["passes_v3_day_checks"]
            assert swap["a"] in ids and swap["b"] not in ids
        with sqlite3.connect(db) as conn:
            assert conn.execute("SELECT COUNT(*) FROM nutrition_offers").fetchone()==(0,)

def check(out, expected, request):
    assert out['execution_status']=='passed'
    assert out['validation_snapshot']['passes_v3_day_checks']
    meals=out['payload']['meals']
    assert [int(m['source_meal_ref']) for m in meals]==expected['ids']
    foods={'food:'+i['source_food_ref'] for m in meals for i in m['items']}
    assert not foods.intersection(request['excluded_items'])
    assert foods.intersection(request['liked_items'])==set(expected['likes'])
    assert out['validation_snapshot']['observations']['snack_larger_than_some_main']==bool(expected['gap'])

def test_live_v7(monkeypatch,tmp_path):
    db=tmp_path/'history.sqlite'
    monkeypatch.setenv('NUTRITION_HISTORY_PATH',str(db))
    for key in ('NUTRITION_SWAP_READY','NUTRITION_V7','NUTRITION_V7_ADAPTIVE'):
        monkeypatch.setenv(key,'true')
    with TestClient(app) as client:
        assert client.get('/health').json()['processor_version'].startswith('nutrition-v7')
        for name in ('snack','likes','first'):
            sample=json.loads((SAMPLES/(name+'.json')).read_bytes())
            req=sample['request']
            out=client.post('/recommend',json=req).json()
            check(out,sample['v7'],req)
            assert out['validation_snapshot']['selection']['selected']==('lightgbm' if name=='first' else 'rule')
            assert 'feedback_trial' not in out['validation_snapshot']
        with sqlite3.connect(db) as conn:
            assert conn.execute('select count(*) from nutrition_offers').fetchone()==(0,)
        ctx=dict(account_id='test-v7',request_id=str(uuid.uuid4()),training_consent=True,use_learned=True)
        body=dict(**req,context=ctx)
        out=client.post('/recommend',json=body).json()
        check(out,sample['v7'],req)
        pair=out['validation_snapshot']['feedback_trial']['choices'][0]
        response=client.post('/feedback',json=dict(**ctx,a=pair['a'],b=pair['b'],choice='B')).json()
        assert response['saved'] and response['learned']!=response['baseline']
        assert client.post('/recommend',json=body).json()==out
        ctx['request_id']=str(uuid.uuid4())
        updated=client.post('/recommend',json=body).json()
        assert updated['validation_snapshot']['feedback_trial']['learned']==response['learned']
        assert updated['validation_snapshot']['passes_v3_day_checks']
        assert updated['payload']['meals']!=out['payload']['meals']
        assert {m['source_meal_ref'] for m in updated['payload']['meals']}!={m['source_meal_ref'] for m in out['payload']['meals']}

def test_rollback(monkeypatch,tmp_path):
    monkeypatch.setenv('NUTRITION_HISTORY_PATH',str(tmp_path/'trial.sqlite'))
    monkeypatch.setenv('NUTRITION_V7','false')
    monkeypatch.setenv('NUTRITION_SWAP_READY','true')
    with TestClient(app) as client:
        for name in ('snack','likes'):
            sample=json.loads((SAMPLES/(name+'.json')).read_bytes())
            req=sample['request']
            ctx=dict(account_id='v6',request_id=str(uuid.uuid4()),training_consent=True)
            out=client.post('/recommend',json=dict(**req,context=ctx)).json()
            assert out['processor_version'].startswith('nutrition-v6')
            check(out,sample['v6'],req)
