# Hướng dẫn chạy Mầm Khỏe bằng Docker

Docker Compose khởi động 4 dịch vụ mặc định. AI tập luyện là dịch vụ tùy chọn.

| Dịch vụ | Vai trò | Cổng trên máy host |
| --- | --- | --- |
| `db` | MySQL 8.0 (`utf8mb4`), tự động chạy `01_schema.sql` → `04_exercise_outcome.sql` (23 bảng + dữ liệu mẫu) | `3307` (tránh trùng MySQL 3306 có sẵn) |
| `backend` | FastAPI + Tier 1–2 Intelligence Engine (tự huấn luyện lại artifact `scikit-learn` ngay trong container Linux) | `8000` |
| `nutrition-ai` | Đề xuất thực đơn V7, nạp model và 370 bữa từ `backend/nutrition_service/model_bundle.zip` | Chỉ mở cổng 8002 trong mạng Docker |
| `frontend` | React + Vite build tĩnh phục vụ bởi Nginx, reverse proxy `/api/` sang `backend:8000` | `8080` |
| `workout-ai` *(tùy chọn)* | Dịch vụ LightGBM Workout AI V3 (`--profile workout-ai`) | `8001` |

## 1. Khởi chạy nhanh

Mở **Docker Desktop**, vào thư mục `MamkhoeSystem` chứa `docker-compose.yml` và chạy lệnh sau.

```powershell
docker compose up -d --build --wait
```

Compose đã có giá trị mặc định. Nếu đã có `.env` ở thư mục gốc, hãy để trống `NUTRITION_AI_URL` hoặc đặt thành `http://nutrition-ai:8002/recommend`. Địa chỉ `127.0.0.1` bên trong backend chỉ trỏ về chính container đó. Thời gian chờ AI mặc định là 90 giây.

Không cần tải model hay cài Python trên máy. Backend đợi dịch vụ dinh dưỡng nạp model thành công. Để kiểm tra từ bên trong backend, chạy lệnh sau.

```powershell
docker compose exec backend python -c "import httpx; print(httpx.get('http://nutrition-ai:8002/health').json())"
```

Kết quả có `catalog_size` bằng 370. Đăng nhập, hoàn thành hồ sơ rồi vào **Đề xuất → Dinh dưỡng** để tạo thực đơn. Lịch sử phản hồi nằm trong volume `nutrition_history`. Compose không tự nhập lịch sử SQLite từ máy chạy Python trước đây.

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

# Dừng hệ thống, giữ MySQL và lịch sử phản hồi
docker compose down

# Cảnh báo! Lệnh sau xóa cả MySQL và lịch sử phản hồi dinh dưỡng
docker compose down -v
```
