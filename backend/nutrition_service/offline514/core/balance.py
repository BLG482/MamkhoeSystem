"""Final selection among verified days when snacks dominate or the main meals repeat."""
from collections import defaultdict
from .bounded_search import menus


def small_fruit_repeat(inventory, ids):
    # Reviewed dried apricots and two raisin codes. Apply only to a single
    # duplicated ingredient in two portions of at most 30 g each.
    amounts = defaultdict(list)
    for mid in ids:
        meal = inventory[mid]
        for food, grams in meal["complete_recipe_signature"]:
            if food in meal["repeat_food_ids"]:
                amounts[food].append(grams)
    duplicates = [(k, v) for k, v in amounts.items() if len(v) > 1]
    if len(duplicates) != 1:
        return False
    food, weights = duplicates[0]
    return food in {3974, 47931, 50216} and len(weights) == 2 and max(weights) <= 30


class Balance:
    def __init__(self, planner, args, target):
        self.selector = planner.s
        self.rotation = planner.rot
        self.args = args
        self.target = target
        self.pools = {}

    def candidates(self, required):
        if required not in self.pools:
            budget = dict(anchors=96, grids=96 if len(required)>1 else 24, checks=6000)
            pool = []
            for day in menus(self.selector, self.target, self.args, required, budget=budget):
                ids = day["selected_ids"]
                if any(set(self.rotation.sets[i]["components"]).intersection(ids)
                       for i in ids if i in self.rotation.sets):
                    continue
                likes, gap, repeat = self.selector.describe(day, self.args)
                if not gap and set(required).issubset(likes):
                    pool.append((day, len(likes), repeat))
            self.pools[required] = pool
        return self.pools[required]

    def select(self, ids, history):
        from snack_day_solver_v2 import scalar
        model = self.selector.model
        ref = scalar(model.items, ids, self.target, model.config)
        likes, gap, repeat = self.selector.describe(ref, self.args)
        core = self.rotation.mains(ids)
        recent = [self.rotation.mains(day) for day in history[-2:]]
        requested=tuple(sorted(self.args['liked_items']))
        missing=len(requested)>1 and len(likes)<len(requested)
        if not missing and not gap and core not in recent:
            return ids
        best = None
        winner = ids
        from itertools import chain
        full=self.candidates(requested) if missing else ()
        normal=self.candidates(tuple(sorted(likes))) if gap or core in recent else ()
        for day, hits, repeated_main in chain(full,normal):
            candidate = day["selected_ids"]
            mains = self.rotation.mains(candidate)
            if mains in recent or repeated_main > repeat:
                continue
            if missing and hits>len(likes) and history:
                common=len(set(candidate).intersection(history[-1]))
                if common>len(set(ids).intersection(history[-1])):
                    continue
            if self.rotation.similar(*mains[1:]) and not self.rotation.similar(*core[1:]):
                continue
            if day["P"] > ref["P"] or day["snack_count"] > ref["snack_count"]:
                continue
            if day["max_solid_reference_g"] > max(900, ref["max_solid_reference_g"]):
                continue
            extra_pair = day["repeated_food_pairs"] > ref["repeated_food_pairs"]
            if extra_pair and not (core in recent and day["repeated_food_pairs"] == 1
                                   and small_fruit_repeat(self.selector.inv, candidate)):
                continue
            energy = {i: self.selector.inv[i]["nutrients"]["kcal"] for i in candidate}
            ratio = max((energy[i] for i in candidate if i not in mains), default=0) / min(energy[i] for i in mains)
            overlap = tuple(len(set(mains).intersection(old)) for old in reversed(recent))
            score = (extra_pair, -hits, overlap, ratio, tuple(candidate))
            if best is None or score < best:
                best, winner = score, list(candidate)
        return winner
