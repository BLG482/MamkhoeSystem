"""Search fixed portions by joining partial menus on all four macro ranges."""
from itertools import product

import numpy as np
from scipy.spatial import cKDTree

def menus(selector, target, prefs, required, *, quality_limit=None, budget=None):
    from .preference_search import eligible_meals
    from snack_day_solver_v2 import ORDER, MACROS, scalar
    from target_method_v3 import check_daily_totals

    config = selector.model.config
    entries = selector.model.preference_entries
    items = list(eligible_meals(selector, prefs))
    slots = [[0] if i in (1, 3) else [] for i in range(5)]
    positions = {}
    hits = {key: [] for key in required}
    nutrients = {0: np.zeros(7)}
    keys = (*MACROS, "sodium_mg", "fiber_lower_bound_g", "fruit_veg_lower_bound_g")
    for meal, foods in items:
        if quality_limit and (meal["P"] > quality_limit["P"] or
                              meal["solid_reference_g"] > max(900, quality_limit["max_solid_reference_g"])):
            continue
        if meal["nutrients"]["sodium_mg"] >= config["sodium_strict_upper_mg"]:
            continue
        mid = meal["meal_id"]
        positions[mid] = ORDER.index(meal["slot"])
        slots[positions[mid]].append(mid)
        nutrients[mid] = np.array([meal["nutrients"][k] for k in keys])
        for key in required:
            if foods & entries[key][1]:
                hits[key].append(mid)

    bounds = np.array([target["bands"][k] for k in MACROS])
    center = bounds.mean(axis=1)
    # Slightly enlarge the index query for floating-point roundoff. Every
    # returned candidate still goes through both original day checks.
    eps = config["scalar_tolerance"] + 1e-7
    radius = (bounds[:, 1] - bounds[:, 0]) / 2 + eps
    seen = set()
    for anchors in product(*hits.values()):
        if budget is not None:
            if budget["anchors"] <= 0 or budget["grids"] <= 0:
                return
            budget["anchors"] -= 1
        fixed = {positions[mid]: mid for mid in anchors}
        if len(fixed) != len(set(anchors)):
            continue
        if budget is not None:
            budget["grids"] -= 1
        options = [[fixed[i]] if i in fixed else choices for i, choices in enumerate(slots)]
        if not all(options):
            continue
        order = sorted(range(5), key=lambda i: len(options[i]), reverse=True)
        left, right = [order[0], order[3]], [order[1], order[2], order[4]]

        def partial(indices):
            arrays = [np.array(options[i]) for i in indices]
            rows = np.indices(tuple(map(len, arrays))).reshape(len(indices), -1)
            ids = np.column_stack([arr[row] for arr, row in zip(arrays, rows)])
            sums = sum(np.array([nutrients[m] for m in arr])[row] for arr, row in zip(arrays, rows))
            return ids, sums

        a, x = partial(left)
        b, y = partial(right)
        tree = cKDTree(y[:, :4] / radius)
        matches = tree.query_ball_point((center - x[:, :4]) / radius, 1, p=np.inf)
        for i, indices in enumerate(matches):
            if not indices:
                continue
            totals = y[indices, 4:] + x[i, 4:]
            ok = ((totals[:, 0] < config["sodium_strict_upper_mg"] + eps)
                  & (totals[:, 1] >= config["fiber_lower_bound_min_g"] - eps)
                  & (totals[:, 2] >= config["verified_fruit_veg_min_g"] - eps))
            for j in np.asarray(indices)[ok]:
                ids = [0] * 5
                for slot, mid in zip(left + right, (*a[i], *b[j])):
                    ids[slot] = int(mid)
                selected = tuple(mid for mid in ids if mid)
                if selected in seen:
                    continue
                seen.add(selected)
                if budget is not None:
                    if budget["checks"] <= 0:
                        return
                    budget["checks"] -= 1
                day = scalar(selector.model.items, selected, target, config)
                if day["valid"] and check_daily_totals(day["totals"], target)["passes_v3_day_checks"]:
                    yield day
