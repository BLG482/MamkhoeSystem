# Hướng dẫn chạy Mầm Khỏe bằng Docker

Bộ cấu hình Docker đóng gói toàn bộ hệ thống thành 3 dịch vụ chính + 1 dịch vụ AI tập luyện tùy chọn:

| Dịch vụ | Vai trò | Cổng trên máy host |
| --- | --- | --- |
| `db` | MySQL 8.0 (`utf8mb4`), tự động chạy `01_schema.sql` → `04_exercise_outcome.sql` (23 bảng + dữ liệu mẫu) | `3307` (tránh trùng MySQL 3306 có sẵn) |
| `backend` | FastAPI + Tier 1–2 Intelligence Engine (tự huấn luyện lại artifact `scikit-learn` ngay trong container Linux) | `8000` |
| `frontend` | React + Vite build tĩnh phục vụ bởi Nginx, reverse proxy `/api/` sang `backend:8000` | `8080` |
| `workout-ai` *(tùy chọn)* | Dịch vụ LightGBM Workout AI V3 (`--profile workout-ai`) | `8001` |

## 1. Khởi chạy nhanh (mặc định: db + backend + frontend)

Yêu cầu đã mở **Docker Desktop**. Từ thư mục gốc dự án (`d:\Hệ thống thông minh`):

```powershell
docker compose up -d --build
```

> Không bắt buộc phải tạo `.env` trước — `docker-compose.yml` đã có sẵn giá trị mặc định. Nếu muốn tùy biến cổng/mật khẩu/AI URL, chạy `Copy-Item .env.example .env` rồi chỉnh sửa.

Sau khi các container ở trạng thái `healthy`:
- **Giao diện web**: http://localhost:8080
- **Swagger API**: http://localhost:8000/docs
- **Health check qua Nginx**: http://localhost:8080/api/health
- **MySQL** (kết nối từ MySQL Workbench): `127.0.0.1:3307`, database `mam_khoe`, user `mamkhoe` / mật khẩu `mamkhoe_pw` (hoặc `root` / `mamkhoe_root_pw`)

### Tài khoản mẫu (tạo tự động bởi `02_seed.sql`)
- **Quản trị viên**: `admin@mamkhoe.vn` / `Admin@123`
- **Người dùng**: `giabao@ptit.edu.vn` / `User@123`

## 2. Bật thêm dịch vụ Workout AI V3 (tùy chọn)

Chỉ dùng trên máy có thư mục model LightGBM V3 (ví dụ `E:/workout-AI`):

1. Tạo file `.env` từ `.env.example`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Sửa 2 dòng trong `.env`:
   ```env
   WORKOUT_AI_URL=http://workout-ai:8001/recommend
   WORKOUT_AI_HOST_DIR=E:/workout-AI
   ```
3. Khởi chạy kèm profile `workout-ai`:
   ```powershell
   docker compose --profile workout-ai up -d --build
   ```

Volume `/workout-ai` được mount đọc-ghi (RW) để tính năng **Retrain** trong trang quản trị có thể lưu phiên bản model mới.

## 3. Các lệnh thường dùng

```powershell
# Xem trạng thái container
docker compose ps

# Xem log trực tiếp
docker compose logs -f

# Xem log riêng 1 dịch vụ (vd: backend hoặc db)
docker compose logs -f backend

# Dừng hệ thống (giữ lại dữ liệu MySQL)
docker compose down

# Dừng và xóa sạch volume MySQL (chạy lại các file SQL khởi tạo từ đầu)
docker compose down -v
```
