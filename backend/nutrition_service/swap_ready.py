"""Choose a verified day with more replaceable main meals, without changing V6 weights."""
from contextvars import ContextVar
from copy import deepcopy
from time import perf_counter

_collector = ContextVar("v6_candidates", default=None)


def install_capture():
    # The archive has two paths. Capture the primary completion only, before
    # refinement, with request-local state. Do not change sorting or inference.
    from nutrition_preferences_v6_trial import PreferenceEngine
    if getattr(PreferenceEngine, "_capture_installed", False):
        return
    original = PreferenceEngine.propose

    def propose(engine, target, predict=None):
        result = original(engine, target, predict)
        sink = _collector.get()
        if sink is not None:
            sink.extend((target, d) for d in engine.completion.days)
        return result

    PreferenceEngine.propose = propose
    PreferenceEngine._capture_installed = True


class SwapReady:
    def __init__(self, adapter):
        install_capture()
        self.adapter = adapter
        self.model = adapter.model
        self.inv = adapter.inventory
        default = self.model.engine.math.original
        best = default.best_for_core

        def capture(target, core):
            day, n = best(target, core)
            sink = _collector.get()
            if day is not None and sink is not None:
                sink.append((target, day))
            return day, n

        default.best_for_core = capture

    def describe(self, day, prefs):
        from nutrition_feedback_adapter import principle, food_ids, BROCCOLI_ABSENT
        foods = set().union(*(food_ids(self.inv[m]) for m in day["selected_ids"]))
        entries = self.model.preference_entries
        blocked = prefs.get("excluded_items", [])
        if any(foods & entries[k][1] for k in blocked):
            raise ValueError("Excluded food in candidate")
        if "ingredient:bong-cai-xanh" in blocked and not foods <= BROCCOLI_ABSENT:
            raise ValueError("Unverified broccoli exclusion")
        likes = [k for k in prefs.get("liked_items", []) if foods & entries[k][1]]
        ids = day["ordered_slot_IDs"]
        energy = [self.inv[m]["nutrients"]["kcal"] if m else 0 for m in ids]
        gap = max(0, max(energy[1::2]) - min(energy[::2]))
        trial = self.model.lunch_review.trial
        repeat = principle(trial, ids[2])[0] == principle(trial, ids[4])[0]
        return likes, gap, repeat

    def render(self, base, day, likes, gap):
        from nutrition_display_vi_v6 import display_view
        from target_method_v3 import check_daily_totals
        from snack_day_solver_v2 import scalar
        target = base["target"]
        checked = scalar(self.model.items, day["selected_ids"], target, self.model.config)
        totals = day["totals"]
        numeric = check_daily_totals(totals, target)
        if not checked["valid"] or checked != day or not numeric["passes_v3_day_checks"]:
            raise ValueError("Swap candidate failed daily verification")
        meals = self.model.format_meals(day)
        obs = dict(snack_count=day["snack_count"], snack_larger_than_some_main=bool(gap),
                   extra_energy_fraction=day["extra_kcal"]/totals["kcal"],
                   fiber_total_unknown=day["fiber_total_g"] is None,
                   untranslated_components=sum(p["display_name_vi"] is None for m in meals for p in m["components"]),
                   actual_energy_change_fraction=(totals["kcal"]-target["maintenance_kcal"])/target["maintenance_kcal"],
                   P=day["P"], repeated_food_pairs=day["repeated_food_pairs"])
        result = {k: base[k] for k in ("profile","target","binding","scope","status","sodium_limit_mg") if k in base}
        result.update(meal_plan=meals, totals=totals, fiber_total_g=day["fiber_total_g"],
                      observations=obs, numeric_v3_checks=numeric,
                      message="Đã chọn thực đơn có thêm phương án đổi bữa.")
        if base.get("preferences"):
            result["preferences"] = dict(base["preferences"], matched_liked_items=likes)
        result["display_vi"] = display_view(result, self.model.food_labels_vi)
        return result

    def slots(self, result):
        return {self.inv[o["a"]]["slot"] for o in result["choices"]}

    def recommend(self, account, args, audit=None):
        from rank56_day_engine_v1 import quality
        from snack_day_solver_v2 import scalar
        pool = []
        token = _collector.set(pool)
        started = perf_counter()
        try:
            original = self.adapter.recommend(account, **args)
        finally:
            _collector.reset(token)
        initial = perf_counter()
        best = original
        base = original["baseline"]
        tested = [original]
        if base.get("meal_plan") and base["status"] == "v3_verified_reference_day":
            prefs = base.get("preferences", {})
            ids = tuple(m["meal_id"] for m in base["meal_plan"])
            old = scalar(list(self.inv.values()), ids, base["target"], self.model.config)
            liked, gap, repeated = self.describe(old, prefs)
            seen = {ids}
            required = self.slots(original)
            for t, day in sorted(pool, key=lambda entry: quality(entry[1])):
                key = tuple(day["selected_ids"])
                if t != base["target"] or key in seen:
                    continue
                seen.add(key)
                likes, diff, rep = self.describe(day, prefs)
                if not set(likes) >= set(liked) or diff > gap or rep > repeated:
                    continue
                if any(day[k] > old[k] for k in ("P","repeated_food_pairs","snack_count")):
                    continue
                if day["max_solid_reference_g"] > max(900, old["max_solid_reference_g"]):
                    continue
                alternative = self.adapter._compare(account, self.render(base, day, likes, diff))
                tested.append(alternative)
                slots = self.slots(alternative)
                if slots >= required and (len(slots),len(alternative["choices"])) > (len(self.slots(best)),len(best["choices"])):
                    best = alternative
                if len(tested) == 8:
                    break
        if audit is not None:
            audit.update(original=original, tested=tested, pool=pool, initial_s=initial-started, extra_s=perf_counter()-initial)
        return best
