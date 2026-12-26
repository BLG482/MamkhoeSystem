"""Prospective per-account choice test. Store predictions before accepting a vote."""
from datetime import datetime, timezone
from secrets import choice, randbelow
from . import adaptive


def prepare(store, account, result, shift=False, shift_at=None):
    learner = store.restore(account)
    previous = list(learner.events.values())
    if shift:
        shift_at=len(previous)
    meta = dict(version="swap-blind-1", learner=store.VERSION, catalog=store.binding[1],
                at=datetime.now(timezone.utc).isoformat(), prior_events=len(previous),
                shift_at=shift_at,marked_shift=shift)
    if not result["choices"]:
        return dict(meta, phase="no_pair")

    def seen(pair):
        return sum({a,b} == {pair["a"],pair["b"]} for a,b,_ in previous)

    # Avoid recycling the same pair while there are other offers.
    least = min(map(seen, result["choices"]))
    offered = choice([p for p in result["choices"] if seen(p)==least])
    a,b = offered["a"],offered["b"]
    slot = learner.items[a]["slot"]
    history = learner.history.get((account,slot),[])
    known = {m for pair in history for m in pair}
    repeated = any({a,b}==set(pair) for pair in history)
    phase = "first" if not history else "repeat" if repeated else "new_pair"

    def predict(model,method):
        delta = model.score(account,b,method)-model.score(account,a,method)
        return "TIE" if abs(delta)<1e-10 else "B" if delta>0 else "A"

    def shadow(model):
        state=adaptive.replay(model,account,slot)
        def score(mid):
            return state.scores(adaptive.encode(model,mid))["adaptive"]
        delta=score(b)-score(a)
        return "TIE" if abs(delta)<1e-10 else "B" if delta>0 else "A"

    # Compare ML to a recent-history rule and a frozen first-update model.
    reference = type(learner)(store.items,store.metadata)
    if history:
        reference.record(account,"first",*history[0],"A")
    frozen = predict(reference,"ml")
    reference.history[account,slot] = history[-3:]
    votes = dict(ml=predict(learner,"ml"), memory=predict(learner,"content_memory"),
                 group=predict(learner,"memory"), recent=predict(reference,"content_memory"),
                 frozen=frozen, keep="A", group3=predict(reference,"memory"), adaptive=shadow(learner))
    meta["shadow_version"]="adaptive-v1"
    if shift_at is not None:
        before=type(learner)(store.items,store.metadata)
        for i,(x,y,label) in enumerate(previous[:shift_at]):
            before.record(account,("before",i),x,y,label)
        past=len(before.history.get((account,slot),[]))
        meta.update(prior_slot_updates=past,updates_since_shift=len(history)-past)
        votes["before_shift"]=predict(before,"ml")
        votes["adaptive_before_shift"]=shadow(before)
    result["choices"] = [offered]
    return dict(meta,phase=phase,slot=slot,history=len(history),both_new=not known.intersection((a,b)),
                a=a,b=b,reverse=bool(randbelow(2)),votes=votes)


def grade(meta, answer):
    if answer not in ("A","B"):
        return {}
    return {k: .5 if v=="TIE" else int(v==answer) for k,v in meta["votes"].items()}


def report(db, accounts):
    """Read only expressly selected accounts, never export profiles or identifiers."""
    import json
    from collections import Counter, defaultdict
    from statistics import mean
    if not accounts:
        raise ValueError("Specify trial accounts")
    counts = Counter()
    scores = defaultdict(lambda: defaultdict(list))
    for account in set(accounts):
        rows = db.execute("""SELECT o.response,f.choice,f.a,f.b,
              (SELECT count(*) FROM meal_feedback p WHERE p.source='live'
               AND p.account=o.account AND p.seq<f.seq)
              FROM nutrition_offers o LEFT JOIN meal_feedback f
              ON f.source='live' AND f.account=o.account AND f.event=o.request
              WHERE o.account=? ORDER BY f.seq""",(account,))
        for raw,answer,a,b,n in rows:
            meta = json.loads(raw).get("_evaluation")
            if not meta or meta["version"]!="swap-blind-1":
                continue
            counts["requests"]+=1
            if meta["phase"]=="no_pair":
                counts["no_pair"]+=1
                continue
            if not answer:
                counts["unanswered"]+=1
                continue
            if (meta["a"],meta["b"])!=(a,b):
                raise ValueError("Mismatched recorded pair")
            counts[answer]+=1
            if n!=meta["prior_events"]:
                counts["stale"]+=1
                continue
            values=grade(meta,answer)
            if not values:
                continue
            phase=meta["phase"]
            scores[phase][account].append(values)
            if phase=="new_pair":
                if meta.get("shadow_version")=="adaptive-v1":
                    scores["paired_adaptive"][account].append(values)
                    if meta.get("prior_slot_updates",0):
                        scores["paired_adaptive_shift"][account].append(values)
                scores["history_1_3" if meta["history"]<=3 else "history_4_plus"][account].append(values)
                if meta.get("shift_at") is None:
                    scores["unmarked"][account].append(values)
                elif meta.get("prior_slot_updates",0):
                    step=meta["updates_since_shift"]
                    scores["shift_0" if step==0 else "shift_1_3" if step<=3 else "shift_4_plus"][account].append(values)
                else:
                    counts["no_pre_shift_history"]+=1
                if meta["both_new"]:
                    scores["both_unseen"][account].append(values)
    result={}
    for phase,users in scores.items():
        keys=sorted(set.intersection(*(set(row) for seq in users.values() for row in seq)))
        result[phase]=dict(accounts=len(users),votes=sum(map(len,users.values())),
            mean_per_account={k:mean(mean(row[k] for row in seq) for seq in users.values()) for k in keys})
    return dict(counts=dict(counts),scores=result)


if __name__=="__main__":
    import argparse,json,sqlite3
    from pathlib import Path
    from contextlib import closing
    cli=argparse.ArgumentParser()
    cli.add_argument("database",type=Path)
    cli.add_argument("accounts",nargs="+")
    args=cli.parse_args()
    with closing(sqlite3.connect(args.database.resolve().as_uri()+"?mode=ro",uri=True)) as db:
        print(json.dumps(report(db,args.accounts),indent=2))
