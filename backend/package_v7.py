from pathlib import Path
import json,zipfile
base=Path(__file__).resolve().parent
dest=base.parents[1]/'DINH-DUONG-V7'
dest.mkdir(exist_ok=True)
with zipfile.ZipFile(dest/'MamKhoe-DinhDuong-V7.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name in ('app/__init__.py','app/schemas/__init__.py','app/processors/__init__.py','tests/__init__.py'):
        z.writestr(name,'')
    for name in ('app/schemas/health.py','app/processors/base.py','demo_v7.py','tests/test_nutrition_service.py','tests/test_nutrition_v7.py','nutrition_service/model_bundle.zip'):
        z.write(base/name,name)
    for pattern in ('nutrition_service/*.py','tests/v7_examples/*.json'):
        for f in base.glob(pattern):z.write(f,f.relative_to(base))
    z.writestr('ho_so.json',json.dumps(json.loads((base/'tests/v7_examples/likes.json').read_bytes())['request'],indent=2))
    z.writestr('requirements.txt','''fastapi>=0.115,<1
uvicorn>=0.30,<1
pydantic>=2.9,<3
pydantic-settings>=2.5,<3
lightgbm==4.6.0
numpy>=2.2,<3
scipy>=1.14
httpx>=0.27,<1
pytest>=8
''')
    z.write(base/'V7.md','README.md')
    z.write(dest/'doi-chieu.json','doi-chieu.json')
print(dest)
