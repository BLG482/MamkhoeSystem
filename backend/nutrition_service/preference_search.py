"""Repair a verified menu by placing a missing favorite and adjusting up to two slots."""
from itertools import combinations, product

import numpy as np


def eligible_meals(selector, prefs):
    from nutrition_feedback_adapter import BROCCOLI_ABSENT, food_ids

    entries = selector.model.preference_entries
    blocked = prefs.get("excluded_items", [])
    excluded = set().union(*(entries[key][1] for key in blocked))
    for meal in selector.model.items:
        foods = food_ids(meal)
        if foods & excluded:
            continue
        if "ingredient:bong-cai-xanh" in blocked and not foods <= BROCCOLI_ABSENT:
            continue
        yield meal, foods


def pair_conflict(candidates, retained, limit):
    """Check the fixed catalog only. Both codes may occur in a single meal."""
    for other, options in retained.items():
        if not options or any(m in options for m in candidates):
            continue
        if len({m["slot"] for m in candidates + options}) == 1:
            return f"Trong kho bữa có sẵn, món này và {other} cần hai lựa chọn khác nhau cho cùng một buổi."
        if all(a["nutrients"]["sodium_mg"] + b["nutrients"]["sodium_mg"] >= limit
               for a, b in product(candidates, options) if a["slot"] != b["slot"]):
            return (f"Ghép cùng {other} trong kho bữa có sẵn sẽ đạt hoặc vượt "
                    f"ngưỡng {limit:g} mg natri của cả ngày.")
    return None


def missing_reasons(selector, prefs):
    matched = set(prefs.get("matched_liked_items", []))
    missing = set(prefs.get("liked_items", [])) - matched
    if not missing:
        return {}
    meals = list(eligible_meals(selector, prefs))
    limit = selector.model.config["sodium_strict_upper_mg"]
    reasons = {}
    entries = selector.model.preference_entries
    options = {key: [m for m, foods in meals if foods & entries[key][1]]
               for key in sorted(missing | matched)}
    retained = {entries[k][0]: [m for m in choices if m["nutrients"]["sodium_mg"] < limit]
                for k, choices in options.items() if k in matched}
    for key in sorted(missing):
        sodium = [m["nutrients"]["sodium_mg"] for m in options[key]]
        if not sodium:
            reasons[key] = "Không có bữa chứa món này sau khi lọc các món muốn tránh."
        elif min(sodium) >= limit:
            reasons[key] = (f"Bữa chứa món này có ít nhất {min(sodium):g} mg natri, "
                            f"trong khi cả ngày cần dưới {limit:g} mg theo bộ kiểm.")
        else:
            candidates = [m for m in options[key] if m["nutrients"]["sodium_mg"] < limit]
            reasons[key] = pair_conflict(candidates, retained, limit) or (
                "Chưa tìm được cách ghép món này với các điều kiện của thực đơn.")
    return reasons


def improve(selector, old, target, prefs, history_score=None):
    from snack_day_solver_v2 import ORDER, MACROS, scalar
    from target_method_v3 import check_daily_totals

    liked, gap, repeat = selector.describe(old, prefs)
    missing = set(prefs.get("liked_items", [])) - set(liked)
    if not missing and not gap:
        return []
    config = selector.model.config
    entries = selector.model.preference_entries
    original = old["ordered_slot_IDs"]
    inventory = list(selector.inv.values())
    max_mass = max(900, old["max_solid_reference_g"])
    sodium_limit = config["sodium_strict_upper_mg"]
    slots = [[0] if i in (1, 3) else [] for i in range(5)]
    anchors = []
    snacks = []
    smallest_main = min(selector.inv[mid]["nutrients"]["kcal"] for mid in original[::2])
    for meal, foods in eligible_meals(selector, prefs):
        if (meal["nutrients"]["sodium_mg"] >= sodium_limit or
                meal["solid_reference_g"] > max_mass or meal["P"] > old["P"]):
            continue
        slot = ORDER.index(meal["slot"])
        mid = meal["meal_id"]
        slots[slot].append(mid)
        hits = sum(bool(foods & entries[k][1]) for k in missing)
        if hits:
            anchors.append((-hits, slot, mid))
        if gap and slot in (1, 3) and original[slot]:
            kcal = meal["nutrients"]["kcal"]
            if kcal <= smallest_main < selector.inv[original[slot]]["nutrients"]["kcal"]:
                snacks.append((-kcal, slot, mid))
    search = sorted(anchors)[:24] + sorted(snacks)[:12]
    if not search:
        return []

    keys = (*MACROS, "sodium_mg", "fiber_lower_bound_g", "fruit_veg_lower_bound_g")
    values = {m["meal_id"]: np.array([m["nutrients"][k] for k in keys]) for m in inventory}
    values[0] = np.zeros(len(keys))
    tol = config["scalar_tolerance"]
    bounds = np.array([target["bands"][k] for k in MACROS])
    lower, upper = bounds[:, 0] - tol, bounds[:, 1] + tol
    center = np.array([target["centers"][k] for k in MACROS])
    previous = history_score(old["selected_ids"]) if history_score else None
    candidates = []
    seen = set()
    # Bound work even for broad ingredient groups. Each pair grid has at most
    # 96 x 106 cells in the bundled catalog. The final decision uses scalar.
    for _, position, anchor in search:
        for left, right in combinations([i for i in range(5) if i != position], 2):
            ids = list(original)
            ids[position] = anchor
            if not slots[left] or not slots[right]:
                continue
            fixed = sum(values[mid] for i, mid in enumerate(ids) if i not in (left, right))
            a = np.array([values[m] for m in slots[left]])
            b = np.array([values[m] for m in slots[right]])
            totals = fixed + a[:, None, :] + b[None, :, :]
            macros = totals[:, :, :4]
            mask = ((macros >= lower) & (macros <= upper)).all(axis=2)
            mask &= totals[:, :, 4] < sodium_limit
            mask &= totals[:, :, 5] >= config["fiber_lower_bound_min_g"] - tol
            mask &= totals[:, :, 6] >= config["verified_fruit_veg_min_g"] - tol
            rows, cols = np.nonzero(mask)
            distance = np.abs(macros[mask] / center - 1).sum(axis=1)
            for index in np.argsort(distance, kind="stable")[:32]:
                ids[left] = slots[left][rows[index]]
                ids[right] = slots[right][cols[index]]
                key = tuple(m for m in ids if m)
                if key in seen or (history_score and history_score(key) > previous):
                    continue
                seen.add(key)
                day = scalar(inventory, key, target, config)
                if not day["valid"] or any(day[k] > old[k] for k in ("P", "repeated_food_pairs")):
                    continue
                matches, new_gap, repeated = selector.describe(day, prefs)
                if not set(liked) <= set(matches) or new_gap > gap or repeated > repeat:
                    continue
                if len(matches) == len(liked) and not (gap and not new_gap):
                    continue
                if not check_daily_totals(day["totals"], target)["passes_v3_day_checks"]:
                    continue
                rank = (-len(matches), new_gap, repeated, day["repeated_food_pairs"],
                        sum(x != y for x, y in zip(original, ids)), distance[index], key)
                candidates.append((rank, day, matches, new_gap))
    return [entry[1:] for entry in sorted(candidates, key=lambda x: x[0])[:8]]


def wider_options(selector, old, target, prefs, history_score):
    from .catalog_search import menus

    liked, gap, repeat = selector.describe(old, prefs)
    missing = [k for k in prefs.get("liked_items", []) if k not in liked]
    if not missing:
        return
    previous = history_score(old["selected_ids"]) if history_score else None
    budget = dict(anchors=256, grids=32, checks=4000)
    for key in missing[:4]:
        for day in menus(selector, target, prefs, [*liked, key], quality_limit=old, budget=budget):
            if any(day[k] > old[k] for k in ("P", "repeated_food_pairs")):
                continue
            matches, diff, repeated = selector.describe(day, prefs)
            if diff > gap or repeated > repeat or not set(liked) < set(matches):
                continue
            if history_score and history_score(day["selected_ids"]) > previous:
                continue
            yield day, matches, diff


def repair(selector, account, base, required_slots, history_score=None):
    from itertools import chain, islice
    from snack_day_solver_v2 import scalar
    prefs = base.get("preferences", {})
    ids = [m["meal_id"] for m in base["meal_plan"]]
    old = scalar(list(selector.inv.values()), ids, base["target"], selector.model.config)
    near = improve(selector, old, base["target"], prefs, history_score)
    wide = wider_options(selector, old, base["target"], prefs, history_score)
    for day, matches, gap in chain(near, islice(wide, 12)):
        if any(mid not in selector.model.byid for mid in day["selected_ids"]):
            continue
        plan = selector.render(base, day, matches, gap)
        plan["message"] = "Đã cân lại thực đơn theo sở thích và lượng ăn."
        result = selector.adapter._compare(account, plan)
        if selector.slots(result) >= required_slots:
            return result
    return None
