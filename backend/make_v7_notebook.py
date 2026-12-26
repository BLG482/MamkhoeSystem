"""Build the paired Colab notebook after package_v7.py."""
from pathlib import Path
import hashlib,json
dest=Path(__file__).resolve().parents[2]/'DINH-DUONG-V7'
digest=hashlib.sha256((dest/'MamKhoe-DinhDuong-V7.zip').read_bytes()).hexdigest()
cells=[]
def cell(text,kind='code'):
    c=dict(cell_type=kind,metadata={},source=text.strip().splitlines(True))
    if kind=='code':c.update(execution_count=None,outputs=[])
    cells.append(c)
cell("""# Mầm Khỏe · Thử thực đơn V7
Dùng phiên Colab mới, Python 3.12 trở lên, CPU. Chạy ô 1, chọn đúng **MamKhoe-DinhDuong-V7.zip**. Ô 2 có hồ sơ giả lập mẫu. Chỉnh thông tin và chọn món trước khi chạy ô 3. Đổi hồ sơ chỉ cần sửa ô 2 rồi chạy lại ô 3. Ô 4 tải kết quả, có chứa thông tin hồ sơ. Không tải dữ liệu cá nhân của người khác.

Phiên này thử chọn thực đơn, không lưu lịch sử học. Hai món thích và hai món tránh mẫu lấy từ ca kiểm thử. Chọn mục trống để bỏ từng món. Món tránh lọc theo mã, chưa kiểm dị ứng hay thành phần ẩn.""","markdown")
cell('''#@title Ô 1 — Nạp gói V7
import sys, subprocess, tempfile, zipfile, hashlib, io, json
from pathlib import Path
from google.colab import files
if sys.version_info < (3,12): raise RuntimeError("Cần môi trường Python 3.12 trở lên.")
uploaded = files.upload()
if len(uploaded)!=1: raise ValueError("Chọn đúng một tệp ZIP V7.")
blob = next(iter(uploaded.values()))
if hashlib.sha256(blob).hexdigest() != "HASH": raise ValueError("ZIP khác phiên bản. Chọn gói đi cùng notebook này.")
root = Path(tempfile.mkdtemp())
with zipfile.ZipFile(io.BytesIO(blob)) as z: z.extractall(root)
subprocess.check_call([sys.executable,"-m","pip","install","-q","lightgbm==4.6.0","pydantic-settings>=2.5,<3","fastapi>=0.115,<1","ipywidgets"])
sys.path.insert(0,str(root))
from demo_v7 import Engine,Recommend,show
import ipywidgets as w
from IPython.display import display
engine=Engine(root/"runtime",root/"trial.sqlite")
if not engine.v7: raise RuntimeError("Chưa bật V7")
print("Đã nạp V7 ·",len(engine.model.items),"bữa")'''.replace('HASH',digest))
cell('''#@title Ô 2 — Hồ sơ và sở thích
def menu(pairs,key,title):
    return w.Dropdown(options=pairs,value=key,description=title,style={'description_width':'125px'},layout=w.Layout(width='98%'))
def number(title,n):
    return w.FloatText(description=title,value=n,style={'description_width':'125px'})
age=w.IntText(description='Tuổi',value=40)
sex=menu([('Nam','male'),('Nữ','female')],'female','Nhóm hệ số')
height=number('Chiều cao (cm)',168)
weight=number('Cân nặng (kg)',80.9)
goal=menu([('Duy trì','maintain'),('Giảm cân','lose_weight'),('Tăng cơ','gain_muscle')],'gain_muscle','Mục tiêu')
activity=menu([('Sinh hoạt thường ngày','inactive'),('Vận động nhẹ','low_active'),('Hoạt động nhiều','active'),('Hoạt động rất nhiều','very_active')],'inactive','Hoạt động')
def tick(title,value=False):
    return w.Checkbox(description=title,value=value,indent=False,layout=w.Layout(width='98%'))
strength=tick('Có tập kháng lực',True)
health=tick('Hồ sơ người trưởng thành khỏe mạnh (mẫu giả lập)',True)
preg=tick('Đang mang thai hoặc cho con bú')
other=tick('Có rối loạn ăn uống hoặc thay đổi cân bất thường')
target=number('Cân đích (kg)',0)
confirmed=tick('Đã kiểm tra đơn vị và số đo khi được yêu cầu')
options=[('— Bỏ trống —','')]+sorted((f"{v[0]} [{k}]",k) for k,v in engine.model.preference_entries.items() if k.startswith(('food:','dish:')))
picks=[menu(options,k,t) for k,t in zip(['food:208184','food:3316','food:48704','food:49829'],['Thích 1','Thích 2','Muốn tránh 1','Muốn tránh 2'])]
display(w.VBox([age,sex,height,weight,goal,activity,strength,health,preg,other,w.Label('Cân đích bằng 0 nghĩa là không nhập.'),target,confirmed,*picks]))''')
cell('''#@title Ô 3 — Xem một thực đơn
document=None
profile=dict(age=age.value,sex_for_equation=sex.value,height_cm=height.value,weight_kg=weight.value,goal=goal.value,activity_category=activity.value,resistance_training=strength.value,healthy_adult_confirmed=health.value,pregnant_or_breastfeeding=preg.value,eating_disorder_or_unexplained_weight_change=other.value)
if target.value: profile['goal_weight_kg']=target.value
if confirmed.value: profile['measurements_confirmed']=True
req=dict(profile=profile,liked_items=[p.value for p in picks[:2] if p.value],excluded_items=[p.value for p in picks[2:] if p.value])
out=engine.recommend(Recommend.model_validate(req)).model_dump()
show(out)
document=dict(request=req,result=out)''')
cell('''#@title Ô 4 — Tải JSON của lần chạy gần nhất (tùy chọn)
if document is None: raise ValueError("Chạy lại ô 3 trước.")
path=root/"thuc_don_v7.json"
path.write_text(json.dumps(document,ensure_ascii=False,indent=2),encoding="utf8")
files.download(str(path))''')
nb=dict(nbformat=4,nbformat_minor=4,metadata=dict(kernelspec=dict(name='python3',language='python',display_name='Python 3')),cells=cells)
(dest/'THU-TAY-V7.ipynb').write_text(json.dumps(nb,ensure_ascii=False,indent=1),encoding='utf8')
