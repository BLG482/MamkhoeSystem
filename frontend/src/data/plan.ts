import type { MenuDay, WorkoutDay } from '../types';
import { mealCatalog } from './meals';

export const workoutTemplate: WorkoutDay[] = [
  {
    day: 'Thứ 2',
    focus: 'Toàn thân A',
    rest: false,
    exercises: [
      { name: 'Squat cơ bản', sets: '3 hiệp', reps: '10–12 lần', rest: '60 giây' },
      { name: 'Chống đẩy', sets: '3 hiệp', reps: '8–10 lần', rest: '60 giây' },
      { name: 'Glute bridge', sets: '3 hiệp', reps: '12–15 lần', rest: '45 giây' },
    ],
  },
  {
    day: 'Thứ 3',
    focus: 'Phục hồi nhẹ',
    rest: true,
    exercises: [
      { name: 'Đi bộ thư giãn', sets: '1 lượt', reps: '20–30 phút', rest: 'Theo nhịp thở' },
      { name: 'Giãn cơ toàn thân', sets: '1 lượt', reps: '8–10 phút', rest: 'Nhẹ nhàng' },
    ],
  },
  {
    day: 'Thứ 4',
    focus: 'Thân trên & core',
    rest: false,
    exercises: [
      { name: 'Kéo dây kháng lực', sets: '3 hiệp', reps: '12 lần', rest: '60 giây' },
      { name: 'Shoulder press', sets: '3 hiệp', reps: '10 lần', rest: '60 giây' },
      { name: 'Dead bug', sets: '3 hiệp', reps: '10 mỗi bên', rest: '45 giây' },
    ],
  },
  {
    day: 'Thứ 5',
    focus: 'Nghỉ ngơi',
    rest: true,
    exercises: [
      { name: 'Nghỉ ngơi chủ động', sets: 'Tùy chọn', reps: 'Đi bộ nhẹ', rest: 'Lắng nghe cơ thể' },
    ],
  },
  {
    day: 'Thứ 6',
    focus: 'Thân dưới',
    rest: false,
    exercises: [
      { name: 'Romanian deadlift', sets: '3 hiệp', reps: '10 lần', rest: '75 giây' },
      { name: 'Squat cơ bản', sets: '3 hiệp', reps: '12 lần', rest: '60 giây' },
      { name: 'Glute bridge', sets: '3 hiệp', reps: '15 lần', rest: '45 giây' },
    ],
  },
  {
    day: 'Thứ 7',
    focus: 'Cardio nhẹ',
    rest: false,
    exercises: [
      { name: 'Đi bộ nhanh', sets: '1 lượt', reps: '25 phút', rest: 'Giữ nhịp vừa sức' },
      { name: 'Plank', sets: '3 hiệp', reps: '20–30 giây', rest: '45 giây' },
    ],
  },
  {
    day: 'Chủ nhật',
    focus: 'Nạp lại năng lượng',
    rest: true,
    exercises: [
      { name: 'Nghỉ ngơi hoàn toàn', sets: '—', reps: 'Ngủ đủ giấc', rest: 'Chuẩn bị tuần mới' },
    ],
  },
];

const [avocadoToast, grilledChicken, teriyakiSalmon, yogurtBanana, tofuNoodles, shrimpSweetPotato, mangoOatmeal, beefRice] = mealCatalog;

const meals = [
  [
    { label: 'Sáng', items: [avocadoToast] },
    { label: 'Trưa', items: [grilledChicken] },
    { label: 'Tối', items: [teriyakiSalmon] },
    { label: 'Bữa phụ', items: [yogurtBanana] },
  ],
  [
    { label: 'Sáng', items: [mangoOatmeal] },
    { label: 'Trưa', items: [tofuNoodles] },
    { label: 'Tối', items: [shrimpSweetPotato] },
    { label: 'Bữa phụ', items: [yogurtBanana] },
  ],
  [
    { label: 'Sáng', items: [avocadoToast] },
    { label: 'Trưa', items: [beefRice] },
    { label: 'Tối', items: [teriyakiSalmon] },
    { label: 'Bữa phụ', items: [mangoOatmeal] },
  ],
];

export const menuTemplate: MenuDay[] = Array.from({ length: 7 }, (_, i) => ({
  day: ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'][i],
  meals: meals[i % meals.length],
}));
