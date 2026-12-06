# Mầm Khỏe — frontend gợi ý tập luyện và dinh dưỡng

Ứng dụng React + Vite, giao diện tiếng Việt, chạy hoàn toàn ở frontend với dữ liệu và logic đề xuất minh họa. Khảo sát, cân nặng và checklist lưu trong `localStorage` trên thiết bị hiện tại.

## Chạy dự án

```bash
npm install
npm run dev
```

Tạo bản build production:

```bash
npm run build
```

## Cấu trúc

```text
src/
├── app/
│   ├── components/     # Điều hướng, nút dùng lại, hiệu ứng reveal
│   ├── pages/          # Trang chủ, khảo sát, kế hoạch, bài tập, tiến độ
│   └── App.tsx         # Định tuyến React Router
├── data/               # Bài tập và kế hoạch mẫu
├── styles/             # Tailwind và hệ thống giao diện Mầm Khỏe
├── utils/
│   └── recommendation.ts # Logic đề xuất giả lập, thay bằng API/AI sau này
├── types.ts            # Kiểu dữ liệu hồ sơ và kế hoạch
└── main.tsx            # Điểm khởi chạy ứng dụng
```

## Ghi chú

- Công thức BMI và TDEE chỉ là ước tính để minh họa giao diện, không phải đánh giá y khoa.
- Logic mẫu giới hạn năng lượng gợi ý tối thiểu 1.500 kcal/ngày. Người dưới 18 tuổi hoặc có BMI rất thấp sẽ thấy cảnh báo thay vì gợi ý giảm cân.
- Đây là frontend demo; dữ liệu không được đồng bộ lên máy chủ. Nội dung không thay thế tư vấn của bác sĩ hoặc chuyên gia dinh dưỡng.
