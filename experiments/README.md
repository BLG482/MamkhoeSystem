# Thực nghiệm nhật ký Mầm Khỏe

Từ thư mục gốc của dự án, dùng môi trường Python đã cài các gói trong `backend/requirements.txt`.

```powershell
.\backend\.venv\Scripts\python.exe -B experiments/evaluate.py
Start-Process -FilePath ".local\mam-khoe-2026\report.html"
```

Lệnh đầu tạo lại các CSV, JSON, ZIP và HTML tại `.local/mam-khoe-2026/`. Thư mục này được Git bỏ qua. Chạy `experiments/render.py` khi chỉ thay đổi mẫu trình bày. Mở báo cáo rồi bấm **In báo cáo** và chọn lưu PDF để xuất lại bản in. Giữ `dataset.zip` cạnh `report.html` để nút tải hoạt động. Các bảng trong HTML dùng dữ liệu nhúng và có thể xem ngoại tuyến.

## Dữ liệu và giới hạn

- 36 hồ sơ × 365 ngày của năm 2026, hạt giống 20260101. Mỗi ngày có tối đa một bản ghi ăn và một bản ghi tập. Ngày tạo và ngày ghi trùng nhau. Ô trống là thiếu quan sát. Buổi đánh dấu bỏ qua vẫn tính là một lần ghi nhật ký. Không có thông tin cá nhân, tài khoản thật hay dữ liệu lấy từ dịch vụ đề xuất.
- `diary.csv` chứa toàn bộ ngày, bữa ăn, buổi tập, số phút, cân nặng và cờ lỗi nhập liệu mô phỏng. `predictions.csv` chứa 10 mốc đánh giá mỗi hồ sơ. Nhãn pause bằng 1 khi không tạo nhật ký trong 7 ngày sau mốc. Nếu tuần trước đã trống thì bỏ qua. Các cột dự báo trống không được tính là 0.
- So sánh Random Forest và Logistic Regression trên cùng các tuần. Cả hai dùng chung hàm `continuity.fit_pair` với ứng dụng và cố định từ 22/10. Mỗi hồ sơ phải có ít nhất 16 tuần học và 8 tuần kiểm định đủ cả hai lớp theo ngưỡng trong ứng dụng. Random Forest dùng mốc tuần. Logistic Regression dịch mốc học mỗi ngày và xét số ngày ghi trong 7 ngày, khoảng trống liên tiếp và số ngày ghi trong 4 ngày gần nhất. Các mẫu trượt có tương quan và chỉ dùng để học. Nhãn huấn luyện cuối cùng kết thúc trước tuần kiểm định đầu tiên. Không dùng nhãn 10 tuần cuối để chọn hồ sơ. Mỗi tuần chỉ cập nhật đầu vào bằng lịch sử đã quan sát. Đối chứng luôn đoán có ghi.
- Cột consensus là đánh giá riêng bằng `continuity()` thực tế chạy lại từng mốc. Chỉ chấm khi cả hai mô hình qua ngưỡng và đồng thuận. Khi so sánh hãy báo cả độ phủ. Không so điểm trên nhóm đã chọn với các mô hình cố định như thể cùng tập mẫu.
- Ridge dùng `weight_outlook()` tại từng mốc, tối đa 56 ngày lịch sử. Chỉ tính cặp có số đo tại mốc và đúng 7 ngày sau. So sánh với số đo gần nhất trên cùng cặp bằng MAE và RMSE tính theo kg.
- `rules.csv` chứa luật liên kết học trong 56 ngày đến 22/10 và số lần đúng trong 56 ngày kết thúc 31/12. `alerts.csv` dùng sáu cửa sổ 56 ngày tách biệt tính lùi từ 31/12, chỉ đánh giá cửa sổ đủ 12 số đo. Cột injected đánh dấu lỗi cộng thêm 32 hoặc 95 phút ở lần tập cuối.
- `groups.csv` dùng một kết quả đại diện cho mỗi buổi mô phỏng trong 8 tuần cuối. Silhouette mô tả độ tách cụm trong mẫu. Ba kiểu kết quả tập được cài sẵn trong bộ sinh.
- Phần cảm xúc là tùy chọn. Đặt tệp CSV UTF-8 có hai cột `text` và `expected` tại `.local/mam-khoe-2026/sentiment-input.csv`. Dùng câu tự soạn với nhãn `positive`, `negative` hoặc `neutral`. Nội dung sẽ xuất hiện trong báo cáo, `comments.csv` và ZIP cục bộ. Nếu thiếu tệp, các phần còn lại vẫn chạy bình thường.
- `metrics.json` lưu chỉ số tổng hợp và phiên bản scikit-learn. Khi cập nhật cấu hình thuật toán trong ứng dụng, đối chiếu lại cấu hình trong `fit_pair` và `cluster`. Các tuần của cùng hồ sơ có thể phụ thuộc nhau. Tất cả kết quả là phép thử trên mô phỏng, chưa chứng minh khả năng tổng quát cho người thật.
