"""Prefer clear and varied protein sources in the verified main meals."""
from collections import defaultdict
from heapq import nsmallest
from itertools import combinations

from .variety514 import history_score, replacements


# Imported Vietnamese ingredient IDs reviewed against the 514 catalog labels.
# Ambiguous processed foods and sauces stay unclassified.
VI_GROUPS = {
    'pork': (-3400001, -3300012, -3200045, -3200064, -3200072, -3200017,
             -3200015, -3000060, -3000058, -3000054, -3000047, -3000036,
             -3000035, -3000034, -3000031, -3000014, -3200000),
    'poultry': (-3300025, -3200070, -3200027, -3100009, -3100008,
                -3100004, -3000049, -3000010),
    'beef_veal': (-3200005, -3000059, -3000002),
    'fish': (-3300003, -3300002, -3300001, -3000023),
    'shellfish': (-3300032, -3300031, -3300028, -3300014, -3300013,
                  -3200074, -3200073, -3200068, -3200054, -3200053,
                  -3200028, -3100003, -3000043, -3000038),
    'tofu': (-3300008, -3300007, -3200021),
    'egg': (-3200076, -3000061, -3000040, -3000039),
    'legume': (-3000046,),
    'frog': (-3300026,),
}
VI_CATEGORY = {str(food): group for group, foods in VI_GROUPS.items() for food in foods}

# Portion floors for identifying a visible source in a meal. These are
# editorial heuristics, not intake targets or gram-to-protein conversions.
SOURCE_PORTION = {
    'pork': 40, 'poultry': 40, 'beef_veal': 40, 'fish': 40,
    'shellfish': 40, 'tofu': 45, 'egg': 40, 'legume': 75,
    'other_red_meat': 40, 'frog': 40, 'processed_meat': 40, 'cheese': 40,
    'dairy_yogurt': 100, 'soy_yogurt': 100, 'milk': 120,
}
FAMILY = {'milk': 'dairy', 'cheese': 'dairy', 'dairy_yogurt': 'dairy',
          'soy_yogurt': 'soy', 'tofu': 'soy'}


class MainMealQuality:
    def __init__(self, selector, rotation):
        self.rotation = rotation
        metadata = selector.adapter.store.metadata
        self.sources = {}
        self.sweet_snacks = set()
        self.complex_sides = set()
        self.energy = {}
        for mid, meal in selector.inv.items():
            amounts = defaultdict(float)
            self.energy[mid] = meal['nutrients']['kcal']
            for food, grams in meal['complete_recipe_signature']:
                key = str(food)
                group = VI_CATEGORY.get(key) or metadata.get(key, {}).get('category')
                amounts[group] += grams
                if food == 49019 or (food in (-3200026, -3000048) and grams >= 20):
                    self.sweet_snacks.add(mid)
            if amounts['dessert'] or amounts['sweet_spread'] >= 20:
                self.sweet_snacks.add(mid)
            # Prefer simpler savory mains when both dried and fresh fruit
            # accompany several other ingredients. Avocado is a savory side.
            if (len(meal['complete_recipe_signature']) >= 6 and amounts['dried_fruit']
                    and any(metadata.get(str(food), {}).get('category') == 'fruit'
                            and food not in (3766, 47958) for food, _ in meal['complete_recipe_signature'])):
                self.complex_sides.add(mid)
            verified = [(grams, group) for group, grams in amounts.items()
                        if group in SOURCE_PORTION and grams >= SOURCE_PORTION[group]]
            group = max(verified, default=(0, None))[1]
            self.sources[mid] = FAMILY.get(group, group)

    def score(self, ids):
        mains = self.rotation.mains(ids)
        breakfast, lunch, dinner = (self.sources[i] for i in mains)
        snacks = [mid for mid in ids if mid not in mains]
        largest = max((self.energy[mid] for mid in snacks), default=0)
        return (int(lunch is None) + int(dinner is None),
                int(lunch is not None and lunch == dinner == breakfast),
                int(lunch is not None and lunch == dinner),
                int(largest > min(self.energy[mid] for mid in mains)),
                len(self.sweet_snacks.intersection(snacks)),
                len(self.complex_sides.intersection(mains[1:])))

    def improves(self, ids, before):
        after = self.score(ids)
        return after != before and all(a <= b for a, b in zip(after, before))


def improve_main_meals(planner, prefs, target, day, recent, following):
    """Prefer local changes, with a bounded rejoin for unresolved main meals."""
    from snack_day_solver_v2 import scalar
    from target_method_v3 import check_daily_totals

    ids = day['selected_ids']
    quality = planner.main_quality
    before = quality.score(ids)
    if not any(before):
        return day
    selector = planner.s
    rotation = planner.rot
    history = [frozenset(row) for row in recent]
    latest = history[-1:] + [frozenset(row) for row in following[:1]]
    initial_ids = frozenset(ids)
    history_limit = history_score(initial_ids, history)
    overlap_limits = [len(initial_ids & row) for row in latest]
    main_ids = rotation.mains(ids)
    breakfast_source = quality.sources[main_ids[0]]
    original_similarity = rotation.similar(*main_ids[1:])
    pairs = ((a,b) for a,b in combinations(range(len(ids)),2)
             if before[3] or before[4] or ids[a] in main_ids or ids[b] in main_ids)
    liked, gap, repeat = selector.describe(day, prefs)

    def allowed(row):
        mains = rotation.mains(row)
        if breakfast_source and not quality.sources[mains[0]]:
            return False
        if rotation.similar(*mains[1:]) and not original_similarity:
            return False
        picked = frozenset(row)
        historical = history_score(picked, history)
        if historical[0] or historical > history_limit:
            return False
        if any(len(picked & other)>cap for other, cap in zip(latest, overlap_limits)):
            return False
        return not any(picked.intersection(planner.sets[i]['components']) for i in row if i in planner.sets)

    def eligible():
        seen = set()
        for row, distance in replacements(planner, prefs, target, ids, pairs):
            key = tuple(row)
            if key in seen or not quality.improves(row, before):
                continue
            seen.add(key)
            if allowed(row):
                picked = frozenset(row)
                yield quality.score(row), history_score(picked, history), len(initial_ids - picked), distance, key

    def acceptable(candidate):
        if any(candidate[k] > day[k] for k in ('P','repeated_food_pairs','snack_count')):
            return False
        if candidate['max_solid_reference_g'] > max(900, day['max_solid_reference_g']):
            return False
        hits, new_gap, new_repeat = selector.describe(candidate, prefs)
        return set(liked) <= set(hits) and new_gap <= gap and new_repeat <= repeat

    model = selector.model
    winner = day
    for *_, row in nsmallest(80, eligible()):
        candidate = scalar(model.items, row, target, model.config)
        if candidate['valid'] and check_daily_totals(candidate['totals'], target)['passes_v3_day_checks'] and acceptable(candidate):
            winner = candidate
            break
    remaining = quality.score(winner['selected_ids'])
    if remaining[1] or remaining[5]:
        from .bounded_search import menus

        # Rejoin the slots when a local swap cannot free enough macros.
        blocked = set(quality.complex_sides)
        if remaining[1]:
            blocked.update(mid for mid in rotation.slot
                           if rotation.slot[mid] == 'dinner' and quality.sources[mid] in (None, breakfast_source))
        elif recent:
            blocked.update(rotation.mains(recent[-1]))
        if not history_limit[1]:
            blocked.update(set().union(*history))
        for other, limit in zip(latest, overlap_limits):
            if not limit:
                blocked.update(other)
        view = planner.available_view(blocked)
        budget = dict(anchors=12,grids=12,checks=1800)
        for candidate in menus(view.s,target,prefs,liked,quality_limit=day,budget=budget):
            row = candidate['selected_ids']
            score = quality.score(row)
            if score >= remaining or not quality.improves(row, before):
                continue
            if allowed(row) and acceptable(candidate):
                winner, remaining = candidate, score
                if not any(score):
                    break
    return winner
