"""Exercise real V6, HTTP contract, consent, stored feedback and next comparison."""
import uuid
import pytest
from fastapi.testclient import TestClient
from nutrition_service.main import app

pytestmark = pytest.mark.usefixtures("legacy_nutrition")

def test_v6_http(monkeypatch,tmp_path):
    monkeypatch.setenv("NUTRITION_SWAP_READY","false")
    monkeypatch.setenv("NUTRITION_HISTORY_PATH",str(tmp_path/"history.sqlite"))
    body=dict(profile=dict(age=25,sex_for_equation="male",height_cm=174,weight_kg=60,
        activity_category="inactive",goal="maintain",resistance_training=False,
        healthy_adult_confirmed=True,pregnant_or_breastfeeding=False,
        eating_disorder_or_unexplained_weight_change=False),
        liked_items=["food:48788"],excluded_items=["food:48540"],
        context=dict(account_id="example", request_id=str(uuid.uuid4()),training_consent=True))
    with TestClient(app) as client:
        assert client.get("/health").json()["catalog_size"]==370
        catalog=client.get("/catalog").json()
        assert any(row["code"]=="food:48788" for row in catalog)
        r=client.post("/recommend",json=body)
        assert r.status_code==200,r.text
        out=r.json()
        assert out["execution_status"]=="passed"
        assert out["validation_snapshot"]["passes_v3_day_checks"]
        assert len(out["payload"]["meals"])==5
        items=[p for m in out["payload"]["meals"] for p in m["items"]]
        present={p["source_food_ref"] for p in items}
        assert "48788" in present and "48540" not in present
        assert all("energy_kcal" not in p for p in items)
        compare=out["validation_snapshot"]["feedback_trial"]
        assert compare["learned"]==compare["baseline"]
        c=compare["choices"][0]
        assert client.post("/recommend",json=body).json()==out
        feedback=dict(**body["context"],a=c["a"],b=c["b"],choice="B")
        assert client.post("/feedback",json={**feedback,"account_id":"other"}).status_code==404
        assert client.post("/feedback",json={**feedback,"training_consent":False}).status_code==403
        change=client.post("/feedback",json=feedback)
        assert change.status_code==200,change.text
        assert change.json()["learned"]!=compare["baseline"]
        assert change.json()["learned"]["checks"]["passes_v3_day_checks"]
        assert client.post("/feedback",json=feedback).json()["saved"] is False
        assert client.post("/feedback",json={**feedback,"choice":"A"}).status_code==409
        body["context"]["request_id"]=str(uuid.uuid4())
        body["context"]["use_learned"]=True
        again=client.post("/recommend",json=body).json()
        assert again["validation_snapshot"]["feedback_trial"]["learned"]==change.json()["learned"]
        assert again["payload"]["meals"][0]["source_meal_ref"]==str(c["b"])


def test_blind_swap(monkeypatch,tmp_path):
    import sqlite3,json
    db=tmp_path/"trial.sqlite"
    monkeypatch.setenv("NUTRITION_HISTORY_PATH",str(db))
    monkeypatch.setenv("NUTRITION_SWAP_READY","true")
    body=dict(profile=dict(age=25,sex_for_equation="male",height_cm=174,weight_kg=60,
        activity_category="inactive",goal="maintain",resistance_training=False,
        healthy_adult_confirmed=True,pregnant_or_breastfeeding=False,
        eating_disorder_or_unexplained_weight_change=False),
        liked_items=["food:48788"],excluded_items=["food:48540"],
        context=dict(account_id="test",request_id=str(uuid.uuid4()),training_consent=True,blind_evaluation=True))
    with TestClient(app) as client:
        assert client.post("/recommend",json={**body,"context":{**body["context"],"training_consent":False}}).status_code==422
        for i in range(2):
            body["context"]["preference_shift"]=i==1
            body["context"]["request_id"]=str(uuid.uuid4())
            response=client.post("/recommend",json=body).json()
            trial=response["validation_snapshot"]["feedback_trial"]
            assert trial["blind"] and trial["memory"] is trial["learned"] is None
            assert len(trial["choices"])==1 and "votes" not in trial
            assert client.post("/recommend",json=body).json()==response
            option=trial["choices"][0]
            with sqlite3.connect(db) as conn:
                meta=json.loads(conn.execute("SELECT response FROM nutrition_offers WHERE request=?",
                    (body["context"]["request_id"],)).fetchone()[0])["_evaluation"]
                assert meta["prior_events"]==i and meta["reverse"]==trial["reverse"]
                assert meta["shift_at"]==(1 if i else None)
                assert meta["shadow_version"]=="adaptive-v1"
                if not i:
                    assert meta["votes"]["adaptive"]=="TIE"
                if i:
                    assert meta["updates_since_shift"]==0
                    assert meta["votes"]["ml"]==meta["votes"]["before_shift"]
                    assert meta["votes"]["adaptive"]==meta["votes"]["adaptive_before_shift"]
            feedback=dict(account_id="test",request_id=body["context"]["request_id"],training_consent=True,
                          a=option["a"],b=option["b"],choice="B")
            answer=client.post("/feedback",json=feedback).json()
            assert answer["saved"] and answer["evaluation"]["scores"]["keep"]==0
            assert answer["evaluation"]["scores"]["ml"]=={"A":0,"B":1,"TIE":.5}[meta["votes"]["ml"]]
            assert answer["evaluation"]["scores"]["adaptive"]=={"A":0,"B":1,"TIE":.5}[meta["votes"]["adaptive"]]
            assert client.post("/feedback",json=feedback).json()["saved"] is False
        from nutrition_service.evaluation import report
        with sqlite3.connect(db) as conn:
            summary=report(conn,["test"])
            assert summary["counts"]=={"requests":2,"B":2}
            assert sum(summary["scores"].get(k,{}).get("votes",0) for k in ("new_pair","repeat","first"))==2
            assert not report(conn,["other"])["counts"]
