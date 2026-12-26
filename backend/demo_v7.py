"""Local V7 demo. One profile, one menu, no saved account."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from nutrition_service.main import Engine, Recommend

def run(payload):
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        engine=Engine(root,root/'demo.sqlite')
        req=Recommend.model_validate(payload)
        if req.context is not None:
            raise ValueError('Use the HTTP service for persistent feedback')
        return engine.recommend(req).model_dump()

def show(out):
    print(out['processor_version'])
    if out['execution_status']!='passed':
        print(out['error_message'] or out['result_code'])
        return
    info=out['validation_snapshot']
    print('Năng lượng cả ngày',round(info['total_kcal'],1),'kcal')
    print('Mã món yêu thích đã khớp',info['preferences'].get('matched_liked_items',[]))
    for meal in out['payload']['meals']:
        print('\n'+meal['meal_role']+' · '+meal['meal_name'])
        for item in meal['items']:
            print('  -',item['food_name'],item['quantity_g'],'g',item.get('weighing_note') or '')
    print('\nThực đơn tham khảo. Chưa kiểm đầy đủ dị ứng và thành phần ẩn.')

if __name__=='__main__':
    path=Path(sys.argv[1] if len(sys.argv)>1 else 'ho_so.json')
    out=run(json.loads(path.read_bytes()))
    show(out)
    Path('thuc_don_v7.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
