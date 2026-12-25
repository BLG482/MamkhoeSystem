# Mầm Khỏe — Backend API (FastAPI + MySQL)

[Đặc tả sức khỏe và hai AI](docs/health-ai.md) gồm sơ đồ 23 bảng, API hiện có và API dự kiến. Sau khi tạo 17 bảng nền, chạy [03_health_ai.sql](sql/03_health_ai.sql) một lần trên MySQL 8.0.16+ để thêm 6 bảng. Với DB đã có, sao lưu và thử trên bản sao trước. Sau 03, chạy [04_exercise_outcome.sql](sql/04_exercise_outcome.sql) để lưu kết quả từng bài. Xem các endpoint tại /docs khi chạy FastAPI.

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

## 2. Chạy backend và Workout AI trên Windows

Từ thư mục gốc MamKhoeSystem, chuẩn bị môi trường lần đầu. Bản có model đã kiểm thử với Python 3.13.

```powershell
Set-Location backend
if (!(Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r requirements-workout.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Trong backend/.env, kiểm tra MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE và WORKOUT_USER_SECRET. Đặt `WORKOUT_AI_ROOT=E:/workout-AI`, `WORKOUT_MODEL_DIR=models/v3_feedback` và `WORKOUT_DECAY_RATE=0.5`. Dịch vụ nạp mô hình LightGBM **V3 Feedback (`v3.0-feedback`, 32 đặc trưng)** từ thư mục đó khi khởi động. `WORKOUT_AI_URL` mặc định trong `.env.example` là `http://127.0.0.1:8001/recommend`.

Mở hai cửa sổ PowerShell tại backend và chạy mỗi lệnh trong một cửa sổ. Giữ dịch vụ AI trên loopback vì xác thực người dùng nằm ở cổng 8000.

```powershell
.\.venv\Scripts\python.exe -m uvicorn workout_service.main:app --host 127.0.0.1 --port 8001
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- [Kiểm tra model V3](http://127.0.0.1:8001/health) trả phiên bản model (`v3.0-feedback` hoặc bản live sau retrain), số đặc trưng (`32`), cờ học lịch sử phản hồi và trạng thái zero-shot catalog. [Báo cáo 3 tiêu chí](http://127.0.0.1:8001/metrics) trả toàn bộ chỉ số AI vs Rule, 4 kịch bản Drift, Feedback Loop và lịch sử retrain trực tiếp.
- [Swagger backend](http://127.0.0.1:8000/docs) dùng phiên đăng nhập. Khi người dùng đã đánh giá bài tập (`exercise_feedback`), backend tự động nạp lịch sử đó (ẩn danh bằng HMAC, kèm Time-Decay) truyền sang `workout_service` để buổi tập mới thích nghi ngay.
- Tài khoản Quản trị viên (`admin@mamkhoe.vn` / `Admin@123`) có thể mở `/quan-tri` → tab **AI V3 & 3 Tiêu chí** để xem số liệu 3 tiêu chí, tải lại catalog zero-shot (`POST /api/admin/ai/reload`), hoặc kích hoạt **Retrain từ phản hồi thật trong MySQL** (`POST /api/admin/ai/retrain`, chỉ lấy user bật `training_consent = 1`, tự kiểm chứng Cold-start Retention trước khi nạp nóng) và khôi phục về `v3.0-feedback` (`POST /api/admin/ai/rollback`).
- Chạy `.\.venv\Scripts\python.exe -m pytest -q tests/test_weekly.py` để kiểm thử HTTP thật gồm cả vòng lặp thích nghi phản hồi và retrain. Bộ test này sẽ bỏ qua nếu chưa có file model V3.

## 3. Kiểm tra đầu vào AI

Chạy từ backend bằng `python -m pytest -q`. Đọc [hợp đồng và ví dụ](docs/health-ai.md) trước khi chuyển frontend sang body mới. Cần chạy migration 03 trước khi dùng API với MySQL.

Điền URL POST đầy đủ của dịch vụ trả ProcessorOutput trong NUTRITION_AI_URL và WORKOUT_AI_URL. Đặt WORKOUT_USER_SECRET trong .env bằng một chuỗi ngẫu nhiên riêng của máy chủ, giữ ổn định giữa các lần chạy. Có thể tạo bằng `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Thay khóa sẽ thay mã giả danh dùng cho lịch sử tập.

Thiếu khóa cho Workout trả 503. Thiếu URL trả AI_NOT_CONFIGURED và không tạo kế hoạch. Sau khi cấu hình lại, tạo yêu cầu với UUID mới. Mẫu phẳng cũ chỉ dành cho kiểm thử processor riêng lẻ.

## 4. Giao diện lịch tập

Sau khi khởi động hai dịch vụ trên và MySQL, mở PowerShell ở thư mục gốc của dự án.

```powershell
Set-Location frontend
npm ci
npm run dev
```

Mở [Lịch tập](http://localhost:5173/de-xuat/tap-luyen). Vite chuyển tiếp /api tới 127.0.0.1:8000. Khi triển khai bản build, cấu hình reverse proxy tương tự hoặc đặt VITE_HEALTH_API trước khi build, gồm cả hậu tố /api. Với frontend khác origin, thêm origin vào CORS_ORIGINS.

Đăng nhập bằng tài khoản trong MySQL. Tài khoản mẫu chỉ có nếu đã chạy 02_seed.sql. Chế độ đăng ký hiện hiển thị mã xác minh thử nghiệm ngay trên giao diện. Cần thay bằng quy trình gửi mã thật trước khi mở đăng ký công khai.

Khi đăng nhập, trang Hồ sơ và trang Lịch tập dùng chung ngày sinh, giới tính, mức hoạt động và số đo trên máy chủ. Chọn **Tạo lịch mới** để dùng lại hồ sơ hoặc **Sửa hồ sơ** để cập nhật rồi quay lại tạo lịch. Khi thiếu dữ liệu, chọn **Bổ sung hồ sơ**. Lịch mới không tạo thêm bản đo nếu số đo không đổi.

Trang Kế hoạch đọc lịch, phiên bản và đánh giá từ API. Nhật ký tập đọc buổi từ lịch đã áp dụng nhưng vẫn lưu kết quả từng hiệp trên trình duyệt theo tài khoản. Các tùy chọn riêng cho dinh dưỡng vẫn sử dụng dữ liệu cục bộ.

## Phản hồi từng bài

Chạy [04_exercise_outcome.sql](sql/04_exercise_outcome.sql) đúng một lần sau 03, trước khi khởi động phiên bản mới. Bảng cũ giữ nguyên điểm và để trống kết quả tập nếu người dùng chưa khai.

Trong lịch đang áp dụng, chọn ngày tập rồi nhấn **Đánh giá** cạnh bài. Mở **Tùy chọn lịch tuần** để thay đổi quyền dùng dữ liệu. [Truy vấn kiểm tra](sql/workout_feedback_review.sql) chỉ lấy phản hồi tạo sau thời điểm đồng ý, không lấy bình luận tự do. Dùng session_key để nhóm bài. reviewed_at là thời gian cập nhật đánh giá, không phải thời điểm tập thực tế. Chưa đưa thẳng các dòng này vào trình huấn luyện. Cần xử lý thiếu điểm, lý do bỏ bài và thứ tự buổi tập trước khi tạo nhãn.

Ảnh thử nghiệm trên Chrome ở chiều rộng 390 px gồm [lịch tuần](docs/week-mobile.png) và [đánh giá từng bài](docs/rating-mobile.png).
