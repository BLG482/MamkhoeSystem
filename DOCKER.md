# Hướng dẫn chạy Mầm Khỏe bằng Docker

Docker Compose khởi động mặc định đầy đủ **5 dịch vụ** (gồm cả AI Dinh dưỡng V7 và AI Tập luyện V3 — không cần tải model riêng hay cài Python trên máy).

| Dịch vụ | Vai trò | Cổng trên máy host |
| --- | --- | --- |
| `db` | MySQL 8.0 (`utf8mb4`), tự động chạy các tệp khởi tạo từ `01_schema.sql` đến `08_nutrition_meal_media.sql` khi tạo volume mới | `3307` (tránh trùng MySQL 3306 có sẵn) |
| `backend` | FastAPI + Tier 1–2 Intelligence Engine (tự huấn luyện lại artifact `scikit-learn` ngay trong container Linux) | `8000` |
| `nutrition-ai` | Đề xuất thực đơn `offline514-r10` với trọng số `expanded56.txt` và kho 514 bữa | Chỉ mở cổng 8002 trong mạng Docker |
| `workout-ai` | Đề xuất lịch tập tuần, đổi bài (Swap) & Retrain LightGBM V3 (`v3.0-feedback`, 32 đặc trưng), tự giải nén từ `backend/workout_service/model_bundle.zip` vào volume `workout_data` | Chỉ mở cổng 8001 trong mạng Docker |
| `frontend` | React + Vite build tĩnh phục vụ bởi Nginx, reverse proxy `/api/` sang `backend:8000` | `8080` |

## 1. Khởi chạy nhanh

Mở **Docker Desktop**, vào thư mục `MamkhoeSystem` chứa `docker-compose.yml` và chạy lệnh sau:

```powershell
docker compose up -d --build --wait
```

Nếu đang dùng volume MySQL từ bản cũ, chạy các tệp nâng cấp cho danh mục bài tập, ảnh và nhật ký sau khi dịch vụ `db` đã sẵn sàng. Từ thư mục gốc repo, chạy trong PowerShell:

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -LiteralPath @(
    'backend/sql/05_exercises.sql',
    'backend/sql/06_exercise_media.sql',
    'backend/sql/07_exercise_media_sources.sql',
    'backend/sql/08_nutrition_meal_media.sql',
    'backend/sql/05_workout_log_active_unique.sql'
) | docker compose exec -T db sh -c 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --default-character-set=utf8mb4 -u "$MYSQL_USER" "$MYSQL_DATABASE"'
```

Nếu MySQL báo có nhật ký tập đang hoạt động bị trùng, đối chiếu các bản ghi mà migration liệt kê trước khi chạy lại.

Compose đã có sẵn cấu hình mặc định cho cả 2 dịch vụ AI (`NUTRITION_AI_URL=http://nutrition-ai:8002/recommend`, `WORKOUT_AI_URL=http://workout-ai:8001/recommend`). Nếu đã có file `.env` ở thư mục gốc repo, hãy đảm bảo 2 biến trên trỏ đúng tên service nội bộ (không dùng `127.0.0.1` bên trong container).

Backend sẽ tự chờ `db`, `nutrition-ai` và `workout-ai` khởi động xong và đạt trạng thái `healthy`. Để kiểm tra nhanh 2 dịch vụ AI từ bên trong `backend`:

```powershell
docker compose exec backend python -c "import httpx; print('nutrition:', httpx.get('http://nutrition-ai:8002/health').json()); print('workout:', httpx.get('http://workout-ai:8001/health').json())"
```

Kỳ vọng:
- `nutrition-ai` có `catalog_size` bằng `514` và `processor_version` là `offline514-r10`. Phản hồi 514 lưu theo tài khoản trong SQLite trên volume `nutrition_history`. Thực đơn vẫn được lưu và áp dụng qua MySQL.
- Đặt `NUTRITION_UNAVAILABLE_MEALS` thành danh sách JSON mã bữa để tạm ngừng đề xuất các bữa đó. Ví dụ `[2134000000]`. Đặt `NUTRITION_514=false` để chạy lại V7, gồm cả các bài kiểm đánh giá mù trước đây. Hai phiên bản có nhật ký phản hồi riêng trong cùng volume.
- Quản trị viên có thể tạm ngừng hoặc cho phép đề xuất lại trong **AI & phản hồi → Danh mục bữa ăn**. Trạng thái lưu trong volume `nutrition_history`. Các mã chặn từ cấu hình vẫn chịu điều khiển của `NUTRITION_UNAVAILABLE_MEALS`. Khi triển khai ngoài máy cá nhân, đặt `NUTRITION_CATALOG_TOKEN` riêng trong `.env` gốc để Compose cấp cùng một giá trị cho backend và Nutrition AI.
- **Thêm bữa ăn** dùng các mã nguyên liệu có số liệu dinh dưỡng đã đối chiếu theo 100 g trong kho PROTEIN NAP. Admin nhập gram theo trạng thái của nguyên liệu đã chọn. Bữa lưu vào cùng volume và được đưa vào kho lựa chọn của R10, với bộ kiểm thực đơn hiện hành.
- Trong **Danh mục bữa ăn**, mục **Ảnh 0/1** nhận một ảnh minh họa cho từng mã bữa. Tải ảnh dùng chung cấu hình Cloudinary với ảnh bài tập trong `backend/.env`. Bảng liên kết ảnh nằm trong MySQL. Trên trang đề xuất, ảnh theo mã bữa đang xem.
- `workout-ai` có `model_version: "v3.0-feedback"`, `feature_count: 32`, `catalog_size: 277` (các bản model `v3_live_*` sau khi Admin bấm **Retrain từ MySQL** và `active_model.json` được lưu bền vững trong volume `workout_data`).

Sau khi các container ở trạng thái `healthy`:
- **Giao diện web**: http://localhost:8080
- **Swagger API**: http://localhost:8000/docs
- **Health check qua Nginx**: http://localhost:8080/api/health
- **MySQL** (kết nối từ MySQL Workbench): `127.0.0.1:3307`, database `mam_khoe`, user `mamkhoe` / mật khẩu `mamkhoe_pw` (hoặc `root` / `mamkhoe_root_pw`)

### Khôi phục mật khẩu

Để bật chức năng này, điền `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD` và thông tin người gửi trong `.env` ở thư mục gốc, sau đó chạy `docker compose up -d --no-deps backend`. Nếu chưa cấu hình SMTP, máy chủ trả HTTP 503 cho yêu cầu khôi phục và đặt lại mật khẩu. Mã thử nghiệm khi đăng ký chỉ dùng để xác minh đăng ký.

### Tài khoản mẫu (tạo tự động bởi `02_seed.sql`)
- **Quản trị viên**: `admin@mamkhoe.vn` / `Admin@123` (vào `/quan-tri` → tab **AI V3 & 3 Tiêu chí** để xem báo cáo 3 tiêu chí, tải lại danh mục zero-shot hoặc Retrain model từ MySQL)
- **Người dùng**: `giabao@ptit.edu.vn` / `User@123`

## 2. Cập nhật lại gói model Workout AI V3 (khi train bản mới bên `workout-AI`)

Chỉ cần khi bạn muốn đóng gói lại `backend/workout_service/model_bundle.zip` từ thư mục `workout-AI` gốc:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m workout_service.build_bundle "E:/workout-AI"
```

Cập nhật `BUNDLE_HASH` trong `backend/workout_service/main.py` theo mã SHA-256 in ra, rồi build lại image `workout-ai`.

## 3. Các lệnh thường dùng

```powershell
# Xem trạng thái container
docker compose ps

# Xem log trực tiếp
docker compose logs -f

# Xem log riêng 1 dịch vụ (vd: workout-ai, nutrition-ai, backend hoặc db)
docker compose logs -f workout-ai

# Dừng hệ thống, giữ nguyên MySQL, lịch sử dinh dưỡng và model workout đã retrain
docker compose down

# Cảnh báo! Lệnh sau xóa cả MySQL, lịch sử dinh dưỡng và volume workout_data
docker compose down -v
```
