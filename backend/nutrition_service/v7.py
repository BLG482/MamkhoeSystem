"""Nutrition V7. Request-local secondary search over the same verified V6 inventory."""
from copy import copy
from . import adaptive, preference_search

VERSION = "nutrition-v7-hybrid-4"


class AnonymousStore:
    """Anonymous queries never open the feedback database."""
    def __init__(self, store):
        self.items, self.metadata = store.items, store.metadata

    def restore(self, account):
        from meal_online_feedback import MealLearner
        return MealLearner(self.items, self.metadata)


def describe(selector, response):
    from snack_day_solver_v2 import scalar
    from target_method_v3 import check_daily_totals
    base = response["baseline"]
    if not base.get("meal_plan"):
        return None
    ids = [m["meal_id"] for m in base["meal_plan"]]
    day = scalar(list(selector.inv.values()), ids, base["target"], selector.model.config)
    if (not day["valid"] or day["totals"] != base["totals"] or
            not check_daily_totals(day["totals"], base["target"])["passes_v3_day_checks"]):
        raise ValueError("V7 day validation failed")
    prefs = base.get("preferences", {})
    likes, gap, repeat = selector.describe(day, prefs)
    if set(likes) != set(prefs.get("matched_liked_items", [])):
        raise ValueError("V7 preferences mismatch")
    return dict(likes=likes, gap=gap, repeat=repeat, repeats=day["repeated_food_pairs"],
                mass=day["max_solid_reference_g"])


def prefer_second(first, second):
    if not second:
        return False
    if not first:
        return True
    left, right = set(first["likes"]), set(second["likes"])
    if len(right) != len(left):
        return len(right) > len(left)
    return (left == right and first["gap"] > 0 and not second["gap"]
            and second["repeat"] <= first["repeat"] and second["repeats"] <= first["repeats"]
            and second["mass"] <= max(900, first["mass"]))


def _ids(plan):
    return tuple(m["meal_id"] for m in plan["meal_plan"])


def repetition_score(selector, recent):
    """Compare recipes across slots, even if portion sizes or meal IDs differ."""
    from nutrition_feedback_adapter import food_ids, principle
    from snack_day_solver_v2 import CORE
    from functools import lru_cache

    @lru_cache(None)
    def signature(mid):
        meal = selector.inv[mid]
        foods = frozenset(food_ids(meal))
        main = meal["slot"] in CORE
        family = None
        if main:
            if mid in selector.model.muesli_breakfasts:
                family = "muesli"
            elif meal["slot"] in ("lunch", "dinner"):
                family = principle(selector.model.lunch_review.trial, mid)[0]
        return main, foods, family

    history = [[signature(m) for m in day if m in selector.inv] for day in recent]

    @lru_cache(None)
    def cost(mid):
        main, foods, family = signature(mid)
        last_main = total = 0
        for i, previous in enumerate(history):
            exact = any(foods == f for _, f, _ in previous)
            similar = any((family and family == g) or
                          len(foods & f) >= 0.65 * len(foods | f) for _, f, g in previous)
            if main and not i and exact:
                last_main = 1
            total += (4, 2, 1)[i] * (2 if main else 1) * (3 if exact else int(similar))
        return last_main, total

    def score(ids):
        return tuple(map(sum, zip(*(cost(mid) for mid in ids))))
    return score


def rotate(selector, account, result, recent, pool):
    from rank56_day_engine_v1 import quality
    from snack_day_solver_v2 import scalar
    from target_method_v3 import check_daily_totals
    base = result["baseline"]
    if not base.get("meal_plan"):
        return result
    target, prefs = base["target"], base.get("preferences", {})
    score = repetition_score(selector, recent)
    def checked(ids):
        return scalar(selector.model.items, ids, target, selector.model.config)
    old = checked(_ids(base))
    liked, gap, repeat = selector.describe(old, prefs)
    before = score(_ids(base))
    best = before, quality(old)
    winner = None
    seen = {_ids(base)}
    pool.extend((target, checked(_ids(c["plan"]))) for c in result["choices"])
    for t, day in pool:
        if t != target or not day["valid"]:
            continue
        ids = tuple(day["selected_ids"])
        if ids in seen:
            continue
        seen.add(ids)
        key = score(ids), quality(day)
        if key[0] >= before or key >= best:
            continue
        if any(day[k] > old[k] for k in ("P","repeated_food_pairs")):
            continue
        if day["max_solid_reference_g"] > max(900, old["max_solid_reference_g"]):
            continue
        likes, diff, rep = selector.describe(day, prefs)
        if not set(liked) <= set(likes) or diff > gap or rep > repeat:
            continue
        if not check_daily_totals(day["totals"], target)["passes_v3_day_checks"]:
            continue
        best, winner = key, (day, likes, diff)
    if winner:
        plan = selector.render(base, *winner)
        plan["message"] = "Đã ưu tiên đổi món so với thực đơn gần đây."
        result = selector.adapter._compare(account, plan)
    result["_v7"] = dict(recent_days=len(recent), rotated=winner is not None,
                         repeated_mains_before=before[0], repeated_mains_after=best[0][0])
    return result


def varied_learned(selector, result, recent):
    if result.get("learned") and result["learned"].get("meal_plan"):
        score = repetition_score(selector, recent)
        if score(_ids(result["learned"])) > score(_ids(result["baseline"])):
            return result["baseline"]
    return result.get("learned") or result["baseline"]


def recommend(selector, account, args, recent=()):
    # Keep SwapReady's installed capture hooks. Never mutate the shared predictor.
    local = copy(selector)
    local.adapter = copy(selector.adapter)
    local.model = local.adapter.model = copy(selector.model)
    if account is None:
        local.adapter.store = AnonymousStore(selector.adapter.store)
    audit = {} if recent else None
    result = local.recommend(account, args, audit)
    first = describe(local, result)
    if first is None:
        reason = "no_day" if result["baseline"]["status"].startswith("no_day") else None
    elif set(first["likes"]) != set(args["liked_items"]):
        reason = "missing_like"
    else:
        reason = "large_snack" if first["gap"] else None
    selected = "lightgbm"
    if reason:
        local.model.predict = None
        retry = {} if recent else None
        other = local.recommend(account, args, retry)
        if recent:
            audit["pool"].extend(retry["pool"])
        second = describe(local, other)
        if prefer_second(first, second):
            result = other
            selected = "rule"
    if recent:
        result = rotate(local, account, result, recent, audit["pool"])
    result["_v7"] = dict(result.get("_v7", {}), retry_reason=reason, selected=selected)
    if result["_v7"].get("rotated"):
        result["_v7"].update(initial_search=selected, selected="rotation")
    base = result["baseline"]
    if base.get("meal_plan"):
        score = repetition_score(local, recent) if recent else None
        improved = preference_search.repair(local, account, base, local.slots(result), score)
        if improved:
            improved["_v7"] = dict(result["_v7"], preference_repair=True)
            if score:
                improved["_v7"]["repeated_mains_after"] = score(_ids(improved["baseline"]))[0]
            result = improved
    return result


def apply_adaptive(store, account, response):
    """Optional: rank only the already-verified single-slot alternatives."""
    learner = store.restore(account)
    states = {}
    best = 0.0
    plan = response["baseline"]
    for option in response["choices"]:
        a, b = option["a"], option["b"]
        slot = learner.items[a]["slot"]
        if slot not in states:
            states[slot] = adaptive.replay(learner, account, slot)
        def score(mid):
            return states[slot].scores(adaptive.encode(learner, mid))["adaptive"]
        delta = score(b) - score(a)
        if delta > best:
            best, plan = delta, option["plan"]
    response["learned"] = plan
