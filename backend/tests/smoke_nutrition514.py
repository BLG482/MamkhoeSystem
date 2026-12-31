"""End-to-end smoke check against a local Mầm Khỏe API and a test database."""
from datetime import date,timedelta
from uuid import uuid4
import os
import secrets
import httpx


def check(client):
    def call(method,path,body=None):
        result=client.request(method,path,json=body)
        if result.is_error:
            raise AssertionError(f'{method} {path} {result.status_code}: {result.text[:500]}')
        return result.json()

    email=f'nutrition-514-{uuid4().hex[:10]}@example.invalid'
    password=secrets.token_urlsafe(20)
    registration=call('POST','/auth/register',dict(display_name='Kiểm thử thực đơn',email=email,password=password))
    call('POST','/auth/verify-email',dict(email=email,code=registration['verification_demo_code']))
    login=call('POST','/auth/login',dict(email=email,password=password))
    client.headers['Authorization']='Bearer '+login['token']
    today=date.today()
    birth=today.replace(year=today.year-23,day=min(28,today.day))
    call('PUT','/profile',dict(date_of_birth=birth.isoformat(),sex_for_equation='female',
                             activity_level='inactive',resistance_training=True))
    call('POST','/measurements',dict(height_cm=155.3,weight_kg=59,measurements_confirmed=True))
    call('POST','/goals',dict(domain='nutrition',goal_type='maintain'))
    flags=dict(healthy_adult_confirmed=True,pregnant_or_breastfeeding=False,eating_disorder_or_unexplained_weight_change=False)
    call('PUT','/nutrition/profile',flags)
    call('PUT','/nutrition/preferences',dict(liked_items=[],excluded_items=[]))
    call('PUT','/profile/training-consent',dict(training_consent=True))
    assert any(x['code'].startswith('food:-') for x in call('GET','/recommendations/nutrition/catalog'))

    def recommendation(day, learned=True):
        request=dict(**flags,target_date=day.isoformat(),client_request_key=str(uuid4()),use_learned=learned)
        return call('POST','/recommendations/nutrition',request)

    first=recommendation(today)
    assert first['execution_status']=='passed',first.get('error_message')
    view=first['validation_snapshot']
    assert view['passes_v3_day_checks']
    assert any(int(m['source_meal_ref'])>=2100000000 for m in first['plan']['meals'])
    swap=next(x for x in view['meal_swaps'] if x['feedback'] and x['reason_food_ids']['B']
              and x['meal']['label'].casefold()=='bữa sáng')
    plan=first['plan']
    path=f"/recommendations/nutrition/{plan['plan_id']}/swap"
    swapped=call('POST',path,dict(expected_row_version=plan['row_version'],a=swap['a'],b=swap['b']))
    revised=swapped['plan']
    assert swapped['validation_snapshot']['passes_v3_day_checks']
    assert str(swap['b']) in {m['source_meal_ref'] for m in revised['meals']}
    choice=dict(request_id=first['request_id'],a=swap['a'],b=swap['b'],choice='B',
                reason_food_id=swap['reason_food_ids']['B'][0])
    feedback='/recommendations/nutrition/choice'
    assert client.post(feedback,json={**choice,'reason_food_id':0}).status_code==409
    assert call('POST',feedback,choice)['saved']
    assert not call('POST',feedback,choice)['saved']
    learned=recommendation(today)
    assert learned['validation_snapshot']['observations']['learned_swap']
    assert str(swap['b']) in {m['source_meal_ref'] for m in learned['plan']['meals']}
    saved=call('POST',f"/plans/{revised['plan_id']}/apply",dict(expected_row_version=revised['row_version']))
    assert saved['status']=='applied'
    assert any(p['plan_id']==revised['plan_id'] for p in call('GET','/plans?domain=nutrition'))

    following=recommendation(today+timedelta(days=1))
    assert following['execution_status']=='passed',following.get('error_message')
    assert following['validation_snapshot']['selection']['recent_days']==1
    assert following['validation_snapshot']['passes_v3_day_checks']
    call('PUT','/profile/training-consent',dict(training_consent=False))
    assert client.post(feedback,json=choice).status_code==403
    print('PASS 514 catalog, verified swap, reason validation, replay, learned menu, MySQL apply and next day',flush=True)


if __name__=='__main__':
    url=os.environ.get('MAMKHOE_SMOKE_API','http://127.0.0.1:5173/api')
    with httpx.Client(base_url=url,timeout=120) as client:
        check(client)
