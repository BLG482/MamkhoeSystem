# Mầm Khỏe — Backend API (FastAPI + MySQL)

## Danh mục bài tập cho quản trị viên

Chạy cùng phiên bản backend, frontend và Workout AI. Đặt cùng một giá trị riêng cho `WORKOUT_USER_SECRET` trong backend và Workout AI. Với Compose, đặt biến này trong `.env` ở thư mục gốc. Giữ nguyên khóa hiện có nếu hệ thống đã dùng khóa để định danh người dùng.

1. Với MySQL đã có dữ liệu, áp dụng [05_exercises.sql](sql/05_exercises.sql) sau bản 04 nếu tài khoản ứng dụng thiếu quyền tạo bảng. Nếu có quyền, backend tự tạo bảng khi cần. Không cần xóa volume.
2. Mở **Quản trị → AI & phản hồi → Danh mục bài tập**. Khi bảng trống, backend nhập một lần từ danh mục đang chạy của Workout AI (277 bài với bundle mặc định). Cần kết nối được Workout AI cho bước này.
3. Từ đó chỉnh sửa tại trang Admin. Mỗi lần lưu, backend ghi MySQL rồi gửi danh sách đang hoạt động cho Workout AI. Nếu lỗi, dùng **Đồng bộ từ MySQL** sau khi khắc phục. Thao tác này thay thế CSV đang chạy, bao gồm mọi thay đổi thủ công ngoài MySQL. Nút tải lại CSV trong trang giám sát chỉ đọc lại tệp hiện có.
4. Lịch đã lưu giữ bản chụp cũ. Tên gốc dùng để nhận diện động tác, tên tiếng Việt dùng để hiển thị. Bài mới chưa có điểm nguồn. Điểm 1–5 trên bảng là trung bình các lượt có sao từ `exercise_feedback`. Việc lưu danh mục không kích hoạt retrain.

API yêu cầu quyền Admin. `GET /api/admin/exercises?search=...` tìm theo tên hoặc mã. `POST /api/admin/exercises` tạo bài. `PUT /api/admin/exercises/{exercise_id}` cập nhật với `revision` hiện tại và `is_active` để ẩn hoặc hiện. `POST /api/admin/exercises/sync` gửi lại toàn bộ danh mục đang hoạt động. Khi `sync_warning` có nội dung, kiểm tra trạng thái đồng bộ trước khi thử lưu lần nữa.

### Ảnh minh họa bài tập

Ảnh nhập từ bên ngoài có thông tin nguồn trong [07_exercise_media_sources.sql](sql/07_exercise_media_sources.sql), liên kết theo `public_id`. Khi thay hoặc xóa ảnh, MySQL xóa dòng ghi nguồn của ảnh cũ. Gọi `GET /api/exercise-media?include_sources=true` để nhận `images` và `credits` theo URL. Ảnh Everkinetic qua wger được chuyển sang WebP và giữ giấy phép CC BY-SA 3.0. Giấy phép dữ liệu JSON của Free Exercise DB không xác nhận quyền sử dụng các ảnh đi kèm. Cần rà soát quyền ảnh trước khi phát hành công khai.

- Đặt `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` và `CLOUDINARY_API_SECRET` trong `backend/.env`. Compose đọc tệp này cho backend. Khi chạy FastAPI trực tiếp, cài thêm `python -m pip install -r requirements-media.txt`. Không đưa khóa lên frontend.
- Với MySQL đã có sẵn, chạy [06_exercise_media.sql](sql/06_exercise_media.sql) sau bản 05 hoặc để backend tạo bảng khi ghi ảnh lần đầu nếu có quyền. Khóa chính gồm mã bài và tư thế `start` hoặc `end`.
- Trong **Danh mục bài tập**, chọn **Ảnh 0/2** hoặc **Lưu và chọn ảnh**. Chọn từng ảnh, xem trước rồi xác nhận lưu. Ảnh tĩnh JPG, PNG hoặc WebP tối đa 5 MB và 16 triệu điểm ảnh được chuyển sang WebP, cạnh dài tối đa 1.600 px. Ảnh Cloudinary dùng URL công khai. Chỉ dùng ảnh được phép đăng công khai.
- `GET /api/exercise-media` trả các URL cho người đã đăng nhập. Admin gửi nội dung ảnh trực tiếp qua `PUT /api/admin/exercises/{exercise_id}/media/{slot}`. Khi thay hoặc xóa bằng `DELETE`, gửi URL hiện có trong `X-Current-Media` để tránh ghi đè thay đổi mới. Thay đổi ảnh áp dụng cho cả lịch đã lưu khi mở lại và không cần retrain.

## Dịch vụ AI dinh dưỡng V6 và học phản hồi

### Đổi bữa và đo dự đoán trước khi chọn

Từ phiên bản đánh giá `adaptive-v1`, một mô hình logistic cập nhật ở hai tốc độ cùng dự đoán cặp bữa đã được chọn để hỏi. Khi nhiều dự đoán dài hạn trái với lựa chọn gần đây, mô hình tăng trọng số ngắn hạn. Nó chỉ đọc các lượt A/B của cùng tài khoản và khung bữa, không sử dụng mốc người dùng khai thay đổi để dự đoán. Phần này chỉ chạy trong đánh giá. Đề xuất áp dụng thực tế vẫn dùng V6 và nhánh học cũ nếu được chọn. Sau khi trả lời, xem dự đoán thử nghiệm và đối chứng nhớ nhóm ba lượt gần nhất. Trong báo cáo dùng `paired_adaptive` để so trên các cặp mới có đủ hai dự đoán, `paired_adaptive_shift` để chỉ xét cặp mới sau mốc có lịch sử trước mốc. Không gán dự đoán mới hồi tố cho những phiên cũ.

Trong chế độ đánh giá, chỉ đánh dấu **Khẩu vị của tôi vừa thay đổi** ở lần tạo đầu tiên sau thay đổi thực sự. Nếu chưa thay đổi thì để trống. Cờ này đặt mốc cho toàn tài khoản khi tạo yêu cầu, kể cả khi không có cặp để hỏi. Nó không xóa lịch sử, không đổi trọng số và không cho mô hình biết thích món nào. Một mốc mới sẽ thay mốc so sánh cho các lần tạo tiếp theo. Máy chủ tái tạo mô hình trước mốc để chấm cùng cặp với bản tiếp tục học. Báo cáo chỉ phân nhóm thay đổi với cặp mới, có lịch sử ở khung bữa đó trước mốc. Các nhóm shift_0, shift_1_3, shift_4_plus đếm số lựa chọn dứt khoát ở cùng khung bữa kể từ mốc. Cột before_shift là dự đoán từ trọng số trước khi đổi khẩu vị. Không coi các nhóm có số người khác nhau là phép đo dọc ghép cặp.

Để kiểm trên MySQL demo, từ backend dùng `python -m tests.smoke_nutrition_live --shift` nếu tests là gói cục bộ, hoặc đặt thư mục backend vào PYTHONPATH rồi chạy `python tests/smoke_nutrition_live.py --shift`. Dịch vụ phải dùng tệp lịch sử mặc định. Kết quả thử lưu ở `.local/nutrition-shift-e2e.json`. Đây là tài khoản tự động, không dùng để chấm khả năng học thực tế.

Khi người dùng đồng ý học phản hồi, dịch vụ mặc định xét tối đa 8 ngày đã qua kiểm để tăng số khung bữa có thể đổi. Các khung bữa chính vốn có lựa chọn được giữ lại, món thay cụ thể có thể khác. Ngày dùng lượt nới đạm giữ cách chọn cũ. Đặt `NUTRITION_SWAP_READY=false` và khởi động lại dịch vụ dinh dưỡng để quay về bộ chọn gốc. Không đồng ý học thì giữ V6 cũ, không ghi phản hồi.

Để tự thử, dùng tài khoản riêng, bật đồng ý và **Đánh giá sở thích**, tạo thực đơn rồi chọn theo khẩu vị. Hai vị trí được đảo ngẫu nhiên. Dự đoán của ML và các quy tắc được lưu bên máy chủ trước khi trả lời. Mỗi lần tạo mới ưu tiên cặp ít được hỏi. Chọn một trong hai mới cập nhật trọng số. Hòa, không muốn cả hai và bỏ qua chỉ ghi nhận. Tạo tiếp ở cùng tài khoản để kiểm trên cặp khác. Tắt đánh giá và bật đề xuất học phản hồi khi muốn xem trước bản cá nhân hóa. Chọn một phương án trong bài đánh giá không tự áp dụng kế hoạch.

Chỉ tổng hợp các tài khoản đã đồng ý tham gia đánh giá, bỏ tài khoản kiểm tự động. Từ thư mục backend dùng `python -m nutrition_service.evaluation .local/nutrition/history.sqlite 12 15` với mã tài khoản đã chọn thay cho ví dụ 12 và 15. Lệnh đọc dữ liệu cục bộ, không xuất hồ sơ hoặc mã tài khoản. Báo cáo tách lần đầu theo khung bữa, cặp lặp, cặp mới, cả hai bữa chưa gặp và số lượt học trước đó. Lượt có thêm phản hồi giữa lúc đề xuất và chọn được ghi là stale và bỏ khỏi điểm. Điểm trung bình theo tài khoản, dự đoán hòa tính 0,5 cho lựa chọn dứt khoát. ML so với ghi nhớ cùng đặc trưng, nhớ nhóm, ba lượt gần nhất, ML đóng băng sau lượt đầu và giữ bữa gốc. Các nhóm chồng lấn, không cộng dồn. Chưa thể suy ra thay đổi khẩu vị từ số lượt sử dụng.

Môi trường demo MySQL cục bộ có cấu hình Compose riêng tại thư mục gốc repo. Từ gốc MamkhoeSystem chạy `docker compose --project-name mamkhoe-nutrition-dev --env-file backend/.env -f compose.nutrition-dev.yaml up -d --wait` với Docker Desktop đang chạy. Cấu hình cục bộ dùng cổng 3308, volume riêng, schema 01–04 chỉ tự chạy khi volume trống. Tệp `backend/.env` cần MYSQL_DATABASE=mam_khoe, MYSQL_USER=mamkhoe_app, MYSQL_PORT=3308, MYSQL_PASSWORD và MYSQL_ROOT_PASSWORD ngẫu nhiên. Không xóa volume để khởi động lại.

Kiểm thử xuyên suốt qua Vite proxy (chỉ dùng trên database demo): từ backend chạy `python tests/smoke_nutrition_live.py`. Script tạo tài khoản giả lập mới, lưu hồ sơ, phản hồi, kế hoạch và áp dụng, ghi kết quả vào .local/nutrition-e2e.json. Kết quả đã kiểm trên MySQL 8.4.13 cục bộ.

Gói model nằm trong `nutrition_service/model_bundle.zip`. Cài môi trường Python 3.13 riêng cho dịch vụ dinh dưỡng vì V6 dùng LightGBM 4.6.0 và Workout AI có phiên bản khác.

```powershell
# Tại backend
py -3.13 -m venv .venv-nutrition
.\.venv-nutrition\Scripts\python.exe -m pip install -r requirements-nutrition.txt
.\.venv-nutrition\Scripts\python.exe -m uvicorn nutrition_service.main:app --host 127.0.0.1 --port 8002
```

Trong `.env` của backend đặt `NUTRITION_AI_URL=http://127.0.0.1:8002/recommend` và `NUTRITION_AI_TIMEOUT_SECONDS=90`. Dịch vụ HTTP dinh dưỡng là nội bộ loopback, dùng một tiến trình. API đăng nhập và kiểm quyền tài khoản nằm ở backend cổng 8000. Lịch sử SQLite mặc định ở `backend/.local/nutrition/history.sqlite` (đường dẫn có thể cấu hình bằng `NUTRITION_HISTORY_PATH`). Sao lưu file cùng dữ liệu MySQL trước khi di chuyển máy. Không đưa lịch sử vào Git.

- `GET /api/recommendations/nutrition/catalog` trả mã và tên dùng để khai sở thích.
- `POST /api/recommendations/nutrition` nhận body như API hiện hành, thêm `use_learned` tùy chọn, mặc định false. Nếu người dùng đồng ý học từ phản hồi, kết quả có `validation_snapshot.feedback_trial` với V6, quy tắc ghi nhớ, ML và các cặp bữa đã kiểm. Khi bật use_learned, kế hoạch xem trước sử dụng nhánh ML trên tập phương án hợp lệ.
- `POST /api/recommendations/nutrition/choice` nhận `request_id`, `a`, `b`, `choice` (A, B, TIE, NEITHER hoặc SKIP). Backend gắn mã tài khoản xác thực và kiểm đồng ý. Dịch vụ kiểm cặp thuộc yêu cầu và ghi một phản hồi mỗi lượt. Kết quả trả so sánh sau học. Tạo đề xuất mới với use_learned để lưu bản xem trước đã cá nhân hóa. Áp dụng bản xem trước qua API plans hiện có.

V6 kiểm tổng từng bữa/ngày. Gói không cung cấp đủ dinh dưỡng từng nguyên liệu, nên các cột dinh dưỡng cấp nguyên liệu được để NULL. Tổng ngày nằm trong validation_snapshot, tổng từng bữa trong nutrition_snapshot. Không dùng tổng các trường NULL để tính lượng ăn. Trang đề xuất và danh sách kế hoạch đã gọi API; nhật ký ăn uống cục bộ còn cần nối với snapshot thật.

Kiểm tra: `.\.venv-nutrition\Scripts\python.exe -m pytest -q tests/test_nutrition_service.py tests/test_ai_inputs.py tests/test_backend_contracts.py`.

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
- Khi có dưới 5 người dùng có phản hồi đủ để so sánh các bài tập, hệ thống chỉ lưu model ứng viên. Điểm phản hồi khi đó được tính trên chính dữ liệu huấn luyện. Từ 5 người dùng, hệ thống tách 20% (làm tròn xuống) để đánh giá riêng. Nhóm này không tham gia huấn luyện hay chọn thời điểm dừng. Nếu Admin bật tự kích hoạt, model mới cần đạt NDCG@5 cold-start từ 0,88 và không giảm NDCG@5 trên cả tập cold-start lẫn nhóm đánh giá so với model hiện tại. Trường `activation_blockers` trong báo cáo liệt kê các điều kiện chưa đạt.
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
