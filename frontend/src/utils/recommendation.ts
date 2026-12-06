import type { Profile, Plan, Meal } from '../types';
import { mealCatalog } from '../data/meals';
import { menuTemplate, workoutTemplate } from '../data/plan';

// BMI và TDEE dưới đây chỉ là công thức ước tính để minh họa giao diện, không phải đánh giá y khoa.
export function createRecommendation(profile: Profile): Plan {
  const heightM = profile.height / 100;
  const bmi = profile.weight / (heightM * heightM);
  const base = profile.gender === 'male'
    ? 10 * profile.weight + 6.25 * profile.height - 5 * profile.age + 5
    : 10 * profile.weight + 6.25 * profile.height - 5 * profile.age - 161;
  const activity = { low: 1.2, light: 1.375, moderate: 1.5, high: 1.65 }[profile.activity] ?? 1.375;
  const maintenance = Math.round(base * activity / 50) * 50;
  const goalAdjustment = profile.goal === 'lose' ? -250 : profile.goal === 'gain' ? 150 : 0;
  const caution = profile.age < 18
    ? 'Bạn dưới 18 tuổi. Hãy trao đổi với phụ huynh và chuyên gia y tế trước khi thay đổi chế độ tập luyện hoặc dinh dưỡng.'
    : bmi < 16
      ? 'BMI của bạn đang ở mức thấp. Hãy tham khảo bác sĩ hoặc chuyên gia dinh dưỡng trước khi bắt đầu kế hoạch.'
      : undefined;
  const calories = caution ? maintenance : Math.min(4000, Math.max(1500, maintenance + goalAdjustment));
  const protein = Math.round((calories * 0.25) / 4);
  const fat = Math.round((calories * 0.28) / 9);
  const carbs = Math.round((calories - protein * 4 - fat * 9) / 4);

  const regularTrainingDays = workoutTemplate.map((day, index) => ({ day, index })).filter(item => !item.day.rest);
  const trainingPool = profile.sessions <= regularTrainingDays.length
    ? regularTrainingDays.map(item => item.index)
    : workoutTemplate.map((_, index) => index);
  const sessionCount = Math.min(profile.sessions, trainingPool.length);
  const chosenTrainingDays = new Set(Array.from({ length: sessionCount }, (_, i) =>
    trainingPool[Math.round(i * (trainingPool.length - 1) / Math.max(1, sessionCount - 1))]));
  const workouts = workoutTemplate.map((day, index) => {
    if (chosenTrainingDays.has(index) && day.rest) {
      return { ...day, focus: 'Phục hồi chủ động', rest: false, exercises: [{ name: 'Đi bộ thư giãn hoặc giãn cơ', sets: '1 lượt', reps: '15–20 phút', rest: 'Nhịp độ thoải mái' }] };
    }
    if (!day.rest && !chosenTrainingDays.has(index)) {
      return { ...day, focus: 'Nghỉ ngơi', rest: true, exercises: [{ name: 'Nghỉ ngơi hoặc đi bộ nhẹ', sets: 'Tùy chọn', reps: 'Theo thể trạng', rest: 'Lắng nghe cơ thể' }] };
    }
    return day;
  });

  const [, , teriyakiSalmon, yogurtBanana, tofuNoodles, shrimpSweetPotato, mangoOatmeal] = mealCatalog;
  const avocadoToast = mealCatalog[0];

  const veganChoices: Meal[] = [mangoOatmeal, tofuNoodles, tofuNoodles, mangoOatmeal];
  const vegetarianChoices: Meal[] = [avocadoToast, tofuNoodles, avocadoToast, yogurtBanana];

  const avoidWords = profile.avoid.split(/[,、;]+/).map(word => word.trim().toLocaleLowerCase('vi')).filter(Boolean);

  const menu = menuTemplate.map(day => ({
    ...day,
    meals: day.meals.slice(0, Math.max(2, Math.min(4, profile.meals))).map((meal, index) => {
      let item: Meal = meal.items[0];
      if (profile.diet === 'vegan') {
        item = veganChoices[index] ?? tofuNoodles;
      } else if (profile.diet === 'vegetarian') {
        item = vegetarianChoices[index] ?? tofuNoodles;
      } else if (profile.diet === 'pescatarian' && /gà|bò|thịt/i.test(item.name)) {
        item = index % 2 === 0 ? shrimpSweetPotato : teriyakiSalmon;
      }

      if (avoidWords.some(word => item.name.toLocaleLowerCase('vi').includes(word))) {
        const safeFallback = mealCatalog.find(candidate =>
          !avoidWords.some(word => candidate.name.toLocaleLowerCase('vi').includes(word)) &&
          (profile.diet === 'vegan' ? candidate.dietTags.includes('vegan') : true)
        );
        if (safeFallback) item = safeFallback;
      }
      return { ...meal, items: [item] };
    }),
  }));

  return { bmi: Math.round(bmi * 10) / 10, calories, macros: { protein, carbs, fat }, workouts, menu, caution };
}
