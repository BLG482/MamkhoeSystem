# Mầm Khỏe | Hợp đồng backend sức khỏe v1

Phạm vi gồm hai bộ đề xuất, lịch sử sử dụng và dữ liệu phục vụ đánh giá lại model. FastAPI quản lý tài khoản và MySQL. Hai AI chỉ nhận dữ liệu cần thiết cho từng yêu cầu qua processor. Người dùng chỉ gọi FastAPI.

## 1. Triển khai dữ liệu

Dùng MySQL 8.0.16 trở lên để thực thi CHECK. Với DB mới chạy [01_schema.sql](../sql/01_schema.sql), rồi [03_health_ai.sql](../sql/03_health_ai.sql). File 02 chỉ dành cho demo. Với DB 17 bảng đã có, sao lưu và thử 03 trên bản sao trước. Chạy 03 đúng một lần. MySQL có thể commit từng lệnh DDL nên nếu lỗi giữa chừng phải đối chiếu phần đã chạy trước khi tiếp tục. Khôi phục bản sao nếu cần quay lại. Không ghi đè hồ sơ cũ bằng câu trả lời mặc định.

```sql
SELECT COUNT(*) FROM information_schema.tables
WHERE table_schema='mam_khoe' AND table_type='BASE TABLE';
```

Kỳ vọng 23 nếu chỉ cài phân hệ này. SQL là từ điển cột, kiểu dữ liệu, chỉ mục và khóa ngoại. Sơ đồ dưới đây thể hiện quan hệ chính, bỏ bớt liên kết tài khoản và khóa tham chiếu chéo để dễ đọc.

```mermaid
erDiagram
  accounts ||--o{ sessions : login
  accounts ||--o| user_profiles : profile
  accounts ||--o{ body_measurements : records
  accounts ||--o{ user_goals : sets
  accounts ||--o| nutrition_profiles : confirms
  accounts ||--o{ nutrition_preferences : selects
  accounts ||--o| workout_profiles : configures
  accounts ||--o{ recommendation_requests : requests
  recommendation_requests ||--o{ recommendation_events : tracks
  recommendation_requests ||--o{ plans : generates
  plans ||--o{ plan_feedback : receives
  plans ||--o{ planned_meals : contains
  planned_meals ||--o{ planned_meal_items : contains
  planned_meals ||--o| meal_feedback : rated
  plans ||--o{ planned_sessions : contains
  planned_sessions ||--o{ planned_exercises : contains
  planned_exercises ||--o| exercise_feedback : rated
  accounts ||--o{ food_logs : records
  food_logs ||--o{ food_log_items : contains
  accounts ||--o{ workout_logs : records
  workout_logs ||--o{ workout_exercises : contains
  workout_exercises ||--o{ workout_sets : contains
```

## 2. HTTP giữa frontend và backend

Tiền tố /api. Dùng Bearer session. Lấy account_id từ phiên cho mọi thao tác cá nhân. Router xác thực, service kiểm tra nghiệp vụ, repository dùng tham số SQL. Các API hồ sơ và phản hồi bên dưới đã có router. Hai API đề xuất đã chuẩn hóa đầu vào. Dịch vụ HTTP vẫn cần chuyển đầu ra model về ProcessorOutput.

| Đã có trong routers | Cách dùng |
|---|---|
| POST /auth/register, /auth/login, /auth/logout và GET /auth/me | Tài khoản và phiên |
| GET, PUT /profile | Thêm resistance_training do người dùng khai, không suy từ kế hoạch dự kiến |
| POST /measurements, DELETE /measurements/{id} | Thêm measurements_confirmed theo từng lần đo |
| POST /goals, PATCH /goals/{id} | Một mục tiêu đang hoạt động theo từng domain |
| POST /recommendations/nutrition, /recommendations/workout | Dùng body mới ở mục 3. Trường dư bị từ chối |
| GET /plans, /plans/{id} | Danh sách và chi tiết |
| POST /plans/{id}/apply, /plans/{id}/stop | Gửi expected_row_version, trả 409 nếu cũ |
| PUT /plans/{id}/feedback | Đánh giá chung 1–5 và comment tùy chọn |
| GET, POST /food-logs, /workout-logs và DELETE theo id | Ghi thực tế, giữ kế hoạch gốc |
| GET /progress | Dữ liệu tổng quan |

| API mở rộng | Body PUT hoặc POST |
|---|---|
| GET, PUT /nutrition/profile | Ba boolean xác nhận trong ví dụ V6. Server ghi confirmed_at |
| GET, PUT /nutrition/preferences | liked_items, excluded_items. PUT thay cả hai mảng trong một transaction |
| GET /nutrition/catalog (chưa triển khai) | Trả danh sách mã, tên và phiên bản danh mục từ AI |
| GET, PUT /workout/profile | experience_level, days_per_week, minutes_per_session và bốn mảng thiết bị, ưu tiên, nhóm cơ, chấn thương như mẫu |
| PUT /profile/training-consent | {"training_consent":true} hoặc false. Server ghi thời điểm UTC |
| PUT /feedback/meals/{planned_meal_id} | {"rating":4,"portion_rating":"enough","would_repeat":true} |
| PUT /feedback/exercises/{planned_exercise_id} | {"outcome":"completed","rating":3,"difficulty":4,"fatigue":3,"would_repeat":false} |
| POST /events | client_event_key và request_id dạng UUID, plan_id bắt buộc, event_type (displayed, rejected, regenerated), occurred_at ISO 8601 có múi giờ, event_data dạng {"position":1} |
| GET /admin/ai/status | Chỉ admin: trạng thái model V3 đang chạy, chỉ số 3 tiêu chí, số lượng phản hồi đã đồng ý huấn luyện từ MySQL và lịch sử retrain |
| POST /admin/ai/retrain, /reload, /rollback | Chỉ admin: huấn luyện lại model V3 (`v3.0-feedback`) từ phản hồi có đồng ý, tải lại danh mục bài tập zero-shot hoặc quay lại `models/v3_feedback` |

GET hồ sơ chưa tạo trả 404, danh sách rỗng trả 200. PUT trả 200 kèm bản đã lưu. POST sự kiện mới trả 201 và event_id. Trùng khóa cùng nội dung trả lại ID cũ, khác nội dung trả 409. Lỗi nghiệp vụ trả detail dạng chuỗi, lỗi validation trả danh sách theo FastAPI. Thiếu phiên trả 401, tài nguyên ngoài tài khoản trả 404, sai dữ liệu trả 422.

## 3. Từ hồ sơ đến đề xuất

Ví dụ POST /api/recommendations/nutrition sau khi lưu /nutrition/profile và /profile. Ba câu trả lời phải khớp hồ sơ đã lưu. Nếu thay đổi, cập nhật trước khi gửi lại.

```json
{"target_date":"2026-12-23","healthy_adult_confirmed":true,"pregnant_or_breastfeeding":false,"eating_disorder_or_unexplained_weight_change":false}
```

Ví dụ POST /api/recommendations/workout sau khi lưu /workout/profile và /profile (`fatigue` tùy chọn 1–5, mặc định 3).

```json
{"period_start":"2026-12-23","week_index":1,"fatigue":3}
```

client_request_key là UUID tùy chọn. Khi bỏ qua, server tự cấp khóa cho từng lần gọi. Dùng cùng khóa và body để nhận kết quả đã lưu. Khóa cũ trước khi nâng cấp trả 409 nếu không có body đối chiếu. Input bị từ chối trước khi gọi AI trả 422, không ghi yêu cầu. ID số đo và body của client nằm trong snapshot nội bộ, không gửi sang model.

Dịch vụ lịch tuần nhận một context cho cả tuần và tạo mục tiêu riêng cho từng buổi. preferred_body_groups là danh sách ưu tiên. Bộ lọc thiết bị, chấn thương và bài bị loại luôn được áp dụng. Ngày đầu tiên tính từ period_start, không bắt buộc là thứ Hai. Các ngày tính từ 0 lần lượt là [0,3], [0,2,4], [0,1,3,5] và [0,1,3,4,5] tương ứng với 2–5 buổi. week_index là nhãn tuần, không tự tăng tải.

Frontend gửi client_request_key UUID mới cho mỗi ý định tạo kế hoạch. Gửi lại cùng khóa khi retry. Dinh dưỡng thêm target_date (YYYY-MM-DD) và xác nhận lại ba câu trả lời V6. Tập luyện thêm period_start và week_index (1–12). Dùng mục tiêu đang áp dụng đúng domain. Nếu thiếu dữ liệu, trả tên trường cần bổ sung. Không tự chọn mục tiêu. Kiểm tra trùng khóa theo tài khoản và đối chiếu domain cùng nội dung trước khi trả kết quả cũ.

Tính tuổi từ ngày sinh tại ngày bắt đầu. Cả hai AI giới hạn từ đủ 19 theo hợp đồng này. Dùng số đo gần nhất có giá trị cho mỗi trường, không lấy số đo sau ngày kế hoạch. Lưu ID nguồn trong snapshot nội bộ. Với số đo ngoài khoảng kiểm tra V6, yêu cầu xác nhận đúng bản ghi liên quan.

### Dinh dưỡng V6, một ngày

```json
{
  "profile": {
    "age": 22, "sex_for_equation": "male", "height_cm": 170, "weight_kg": 78,
    "goal": "lose_weight", "activity_category": "inactive", "resistance_training": false,
    "healthy_adult_confirmed": true, "pregnant_or_breastfeeding": false,
    "eating_disorder_or_unexplained_weight_change": false, "goal_weight_kg": 72
  },
  "liked_items": ["food:48355"], "excluded_items": ["food:48433"]
}
```

- Ánh xạ maintain → maintain, lose → lose_weight. Chỉ gửi gain_muscle khi người dùng chọn tăng cơ rõ ràng. Tránh tự suy từ gain. activity_category lấy từ user_profiles.activity_level.
- Bỏ goal_weight_kg khi chưa có. Nếu có, kiểm tra lần lượt bằng, nhỏ hơn, lớn hơn hoặc bằng cân hiện tại theo duy trì, giảm cân, tăng cơ. Chỉ gửi measurements_confirmed khi đã có câu trả lời. Ngưỡng yêu cầu kiểm tra lại là ngoài 120–220 cm hoặc 35–160 kg.
- Không dùng hai cờ mặc định của API cũ thay ba câu hỏi. Thiếu câu trả lời thì yêu cầu bổ sung. Tổ hợp khác true/false/false dừng tạo thực đơn.
- API lưu sở thích hiện chỉ kiểm tra định dạng và trùng mã trực tiếp. Khi kết nối V6 cần kiểm tra mã theo danh mục, bỏ trùng và phát hiện xung đột sau ánh xạ dish sang food. Mã lạ hoặc xung đột trả invalid_preferences. Lọc theo mã chưa thể đảm bảo tránh dị ứng.

### Workout AI, ví dụ POST /recommend cho một tuần

```json
{
  "profile": {
    "user_id": "demo_001", "age": 22, "gender": "male", "height_cm": 170, "weight_kg": 78,
    "goal": "fat_loss", "activity_level": "sedentary", "experience_level": "Beginner",
    "days_per_week": 3, "minutes_per_session": 30, "available_equipment": [],
    "preferred_equipment": [], "preferred_body_groups": [], "injuries": []
  },
  "context": {
    "request_id": "demo-session-1", "week_index": 1, "period_start": "2026-12-23",
    "exclude_exercise_ids": [], "require_description": false,
    "fatigue": 3, "decay_rate": 0.5, "current_session_idx": 0, "user_logs": []
  }
}
```

- Dùng ID giả danh ổn định. Chuyển inactive/low_active/active/very_active thành sedentary/light/moderate/high. Chuyển beginner/intermediate/advanced thành Beginner/Intermediate/Expert. Giữ phạm vi backend 2–5 buổi, 20–120 phút.
- Chấp nhận fat_loss, muscle_gain, maintenance, endurance, flexibility. hypertrophy có thể chuyển thành muscle_gain. Yêu cầu chọn lại khi gặp strength hoặc fitness không rõ nghĩa. Dùng danh sách thiết bị thực tế, không suy từ Full Gym.
- Weekly planner tạo context riêng từng buổi, kiểm tra lịch, thiết bị, thời lượng và số buổi. Nếu không đủ phương án hợp lệ thì trả infeasible. Không nhân bản một buổi thành cả tuần.

## 4. Hợp đồng trả về và lưu kết quả

Processor chuyển kết quả riêng của mỗi AI thành ProcessorOutput trong app/processors/base.py. Bắt buộc có execution_status, result_code, processor_version, model_version, data_version. Dùng target_snapshot cho mục tiêu, validation_snapshot cho kết quả kiểm tra và payload cho dữ liệu đã chuẩn hóa. Bọc kết quả V6 tại adapter nếu AI trả JSON Colab có request và result. Chỉ ghi model_version thực tế, gắn nhãn riêng cho stub.

| Nhánh payload | Trường cần cho repository |
|---|---|
| meals[] | meal_key UUID, meal_role, meal_name, source_meal_ref, nutrition_snapshot, items |
| meals[].items[] | item_order, food_name, quantity_g dương, mã nguồn nếu có |
| sessions[] | session_key UUID, session_name, session_order, scheduled_date, estimated_duration_minutes, exercises |
| sessions[].exercises[] | exercise_key UUID, exercise_order, source_exercise_ref, exercise_name, sets dương, prescription_type là reps hoặc duration, kèm reps_min/reps_max hoặc duration_seconds |

1. Đọc và kiểm tra hồ sơ. Gọi AI ngoài transaction ghi. Dùng timeout cấu hình. Từ chối payload thành công rỗng hoặc thiếu trường thay vì ghi kế hoạch thiếu.
2. Ghi recommendation_requests kể cả khi thất bại. Giữ nguyên mã cụ thể ở result_code. Quy về invalid_input cho sai sở thích, out_of_scope cho ngoài phạm vi, infeasible khi không ghép được, timeout hoặc error cho lỗi dịch vụ. Không trả kết quả mẫu khi AI thật lỗi.
3. Chỉ khi passed mới ghi plans ở trạng thái preview cùng toàn bộ chi tiết trong cùng transaction. Nếu ghi dở thì rollback. Trả request_id, execution_status, result_code và plan hoặc null. Khi apply, khóa kế hoạch đang dùng cùng domain trước khi thay thế. Giữ kế hoạch domain còn lại.

## 5. Dữ liệu học từ phản hồi

- Kiểm tra quyền bằng JOIN từ bữa hoặc bài qua kế hoạch đến tài khoản trong phiên trước khi ghi. Khóa ngoại đơn lẻ không kiểm tra được quyền này. Chỉ cho cập nhật phản hồi của chính chủ. Ít nhất một trường có giá trị, điểm từ 1–5, comment tối đa 1.000 ký tự. Có thể gửi skip_reason hoặc reject_reason mà không cho điểm.
- Hai bảng feedback giữ đánh giá mới nhất. PUT thay toàn bộ phản hồi. Ghi sự kiện cùng transaction khi thay đổi, không tạo sự kiện lặp khi retry. Không sao chép nội dung tự do vào sự kiện. Gửi một displayed cho mỗi plan_id và vị trí thực sự hiển thị. Tra chi tiết qua kế hoạch gốc. Cần nối thêm accepted và trạng thái hoàn thành từ nghiệp vụ phía server. Chỉ nhận sự kiện giao diện được phép từ client. Đối chiếu item_code với snapshot của request.
- Lưu giờ UTC. Dùng event_id phân xử khi trùng thời gian. Tách thời điểm tương tác và thời điểm nhận. Không đánh đồng thiếu phản hồi với điểm thấp. Khi xuất dataset, chỉ lấy người đang đồng ý và sự kiện sau lần đồng ý gần nhất. Khi rút đồng ý, loại khỏi các lần xuất tiếp theo. Không xuất email, nhận xét tự do hay xác nhận sức khỏe.
- Chia tập theo người dùng cho thí nghiệm người mới, theo thời gian cho lịch sử. Chỉ tạo feature từ dữ liệu sẵn có trước lần đề xuất. So sánh NDCG@5, tỷ lệ vi phạm và tỷ lệ hoàn thành với phiên bản trước. Duyệt thủ công trước khi thay model. Dinh dưỡng V6 hiện chỉ thu thập sự kiện cho nghiên cứu.

## 6. Thứ tự nghiệm thu

1. Chạy migration trên bản sao 17 bảng. Kiểm tra số dòng cũ không đổi, hồ sơ mới chưa có xác nhận, từ chối điểm 6, mã sở thích lặp và sự kiện sai chủ.
2. Hoàn thành API hồ sơ và hai adapter. Test tuổi 18/19, thiếu boolean, mã dish xung đột food, thiết bị trống, mục tiêu cũ không ánh xạ được.
3. Test hai processor với dữ liệu mẫu rồi dịch vụ thật. Mô phỏng timeout, gửi trùng và lỗi giữa lúc ghi chi tiết. Kiểm tra không có kế hoạch rỗng hay bản sao.
4. Test hai tài khoản không đọc hoặc ghi chéo. Sửa đánh giá giữ một dòng hiện tại và lịch sử thay đổi. Rút đồng ý rồi kiểm tra dataset xuất ra.

### Kết quả tập do người dùng khai báo

Sau migration 04, outcome nhận completed, partial hoặc skipped. Để trống khi chưa khai báo. Với skipped, chỉ ghi lý do, ghi chú và ý định tập lại nếu có. Các trường rating, fatigue, difficulty cần bỏ trống. Không suy diễn mức độ yêu thích từ việc bỏ qua.
