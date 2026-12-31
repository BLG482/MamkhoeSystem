"""Compare single-catalog planning to the saved offline514-r1 three-day audit."""
import argparse
import json
from pathlib import Path
from time import perf_counter
from nutrition_service.offline514.core.processor514 import open_processor, VERSION

CASES = (0, 3, 7, 9, 21, 26, 27, 32, 49, 90, 115, 119)


def check(source, output, lane):
    output.mkdir(parents=True, exist_ok=True)
    with open_processor(source='simulation') as service:
        from snack_day_solver_v2 import scalar
        from target_method_v3 import check_daily_totals
        model = service._planner.s.model
        assert not hasattr(service._planner, 'old')
        for index in CASES[lane::2]:
            path = output/f'{index:02}.json'
            if path.exists():
                continue
            old = json.loads((source/f'{index:02}.json').read_bytes())
            request = old['request']
            start = perf_counter()
            result = service.plan(request, days=3)
            elapsed = perf_counter()-start
            assert result['processor']['version']==VERSION
            if result['days']:
                assert result['reference_catalog']==514
            blocked = set().union(*(model.preference_entries[k][1] for k in request['excluded_items']))
            for day in result['days']:
                test = scalar(model.items,day['ids'],result['target'],model.config)
                assert test['valid'] and check_daily_totals(test['totals'],result['target'])['passes_v3_day_checks']
                foods = {f for i in day['ids'] for f,_ in model.byid[i]['complete_recipe_signature']}
                assert not foods & blocked
                assert [m['meal_id'] for m in day['meals']]==day['ids']
            row = dict(case=index, status=result['status'], seconds=elapsed,
                       old_seconds=old['seconds'], days=[d['ids'] for d in result['days']],
                       old_days=[d['ids'] for d in old['result']['days']],
                       likes=[d['matched'] for d in result['days']],
                       old_likes=[d['matched'] for d in old['result']['days']],
                       large=sum(d['large_snack'] for d in result['days']),
                       old_large=sum(d['large_snack'] for d in old['result']['days']))
            path.write_text(json.dumps(row,indent=2),encoding='utf8')
            print(index, result['status'],len(row['days']),round(elapsed,2),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('lane', type=int, choices=(0,1))
    a=parser.parse_args()
    check(a.source,a.output,a.lane)
