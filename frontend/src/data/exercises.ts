import type { Exercise } from '../types';

export const exercises: Exercise[] = [
  { name: 'Squat cơ bản', muscle: 'Chân', equipment: 'Không dụng cụ', level: 'Cơ bản', duration: '3 hiệp · 12 lần', description: 'Hạ hông về sau, giữ ngực mở và đầu gối hướng theo mũi chân.', icon: '◒' },
  { name: 'Chống đẩy', muscle: 'Ngực', equipment: 'Không dụng cụ', level: 'Cơ bản', duration: '3 hiệp · 8–12 lần', description: 'Giữ thân người thành một đường thẳng, hạ ngực có kiểm soát.', icon: '↗' },
  { name: 'Plank', muscle: 'Core', equipment: 'Không dụng cụ', level: 'Cơ bản', duration: '3 hiệp · 30 giây', description: 'Siết bụng nhẹ, giữ hông ngang vai và thở đều.', icon: '—' },
  { name: 'Glute bridge', muscle: 'Mông', equipment: 'Thảm tập', level: 'Cơ bản', duration: '3 hiệp · 15 lần', description: 'Đẩy hông lên bằng lực mông, không ưỡn lưng quá mức.', icon: '⌁' },
  { name: 'Romanian deadlift', muscle: 'Chân', equipment: 'Tạ đơn', level: 'Trung cấp', duration: '3 hiệp · 10 lần', description: 'Đẩy hông ra sau, giữ lưng trung lập và tạ gần sát chân.', icon: '↕' },
  { name: 'Kéo dây kháng lực', muscle: 'Lưng', equipment: 'Dây kháng lực', level: 'Cơ bản', duration: '3 hiệp · 12 lần', description: 'Kéo khuỷu tay về sau, khép bả vai rồi thả chậm.', icon: '⤺' },
  { name: 'Shoulder press', muscle: 'Vai', equipment: 'Tạ đơn', level: 'Trung cấp', duration: '3 hiệp · 10 lần', description: 'Đẩy tạ thẳng trên đầu, siết bụng để giữ thân ổn định.', icon: '↑' },
  { name: 'Đi bộ nhanh', muscle: 'Cardio', equipment: 'Không dụng cụ', level: 'Mọi cấp độ', duration: '20–30 phút', description: 'Duy trì nhịp thở nhanh hơn nhưng vẫn có thể trò chuyện.', icon: '⌁' },
  { name: 'Dead bug', muscle: 'Core', equipment: 'Thảm tập', level: 'Cơ bản', duration: '3 hiệp · 10 mỗi bên', description: 'Giữ lưng dưới chạm sàn khi duỗi tay và chân đối diện.', icon: '✳' },
];

export const exerciseGroups = ['Tất cả', 'Chân', 'Ngực', 'Core', 'Mông', 'Lưng', 'Vai', 'Cardio'];
