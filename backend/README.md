# Mầm Khỏe — Backend API (FastAPI + MySQL 17 bảng)

Backend điều phối nghiệp vụ theo đúng kiến trúc 3 tầng trong Chương 3 báo cáo giữa kỳ:
- **Routers** (`app/routers/`): Xác thực Bearer session, phân quyền (`user`/`admin`), kiểm tra schema Pydantic v2.
- **Services** (`app/services/`): Quản lý ACID transaction (`db_transaction`), `row_version` (chống ghi đè đồng thời), `client_request_key` (chống gửi lặp), giữ nguyên `NULL` (không gán `0`), và tách bạch *Bản xem trước → Kế hoạch Snapshot → Nhật ký thực tế*.
- **Repositories** (`app/repositories/`): Truy vấn tham số hóa (`PyMySQL`) trên lược đồ MySQL **17 bảng** (`sql/01_schema.sql`).
- **Processors** (`app/processors/`): Khung kết nối 2 hệ thống đề xuất AI (Dinh dưỡng & Tập luyện).

## 1. Khởi tạo cơ sở dữ liệu MySQL (17 bảng)

Mở **MySQL Workbench** (hoặc `mysql` CLI) kết nối tới MySQL Server và chạy lần lượt 2 file SQL:
1. `sql/01_schema.sql` — Tạo database `mam_khoe` và 17 bảng InnoDB (`accounts`, `sessions`, `user_profiles`, `body_measurements`, `user_goals`, `recommendation_requests`, `plans`, `planned_meals`, `planned_meal_items`, `planned_sessions`, `planned_exercises`, `food_logs`, `food_log_items`, `workout_logs`, `workout_exercises`, `workout_sets`, `plan_feedback`).
2. `sql/02_seed.sql` — Tạo sẵn tài khoản demo:
   - **Admin**: `admin@mamkhoe.vn` / `Admin@123`
   - **User**: `giabao@ptit.edu.vn` / `User@123`

## 2. Cấu hình & Chạy Backend

```powershell
cd "d:\Hệ thống thông minh\backend"
copy .env.example .env
# Sửa MYSQL_PASSWORD trong .env cho khớp MySQL trên máy bạn

.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```

Mở Swagger UI để xem và test toàn bộ API:
- http://127.0.0.1:8000/docs
- http://127.0.0.1:8000/api/health

## 3. Cách gắn 2 model AI của đồng đội vào khung

Có 2 cách gắn mà **không phải sửa** Router, Service hay Database:

- **Cách 1 — Chạy qua HTTP JSON riêng**: Chạy 2 service Python của đồng đội ở 2 port riêng, rồi điền `NUTRITION_AI_URL` và `WORKOUT_AI_URL` vào file `.env`. Backend sẽ tự gọi qua `httpx` với timeout `AI_TIMEOUT_SECONDS`.
- **Cách 2 — Nhúng trực tiếp trong Python**: Thay phần `_run_scaffold_stub` trong:
  - `app/processors/nutrition_processor.py` (tìm `# TODO: PLUG IN TEAMMATE'S LIGHTGBM NUTRITION MODEL HERE`)
  - `app/processors/workout_processor.py` (tìm `# TODO: PLUG IN TEAMMATE'S BOOSTCAMP LIGHTGBM RANKER`)
  và trả về đúng cấu trúc `ProcessorOutput`.
