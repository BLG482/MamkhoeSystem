import type {
  NutritionGoalType,
  NutritionPlanData,
  NutritionTargetRange,
  PlannedMeal,
  UserProfile,
} from '../types';

const ACTIVITY_FACTOR: Record<UserProfile['activityLevel'], number> = {
  inactive: 1.2,
  low_active: 1.375,
  active: 1.55,
  very_active: 1.725,
};

export function calculateTargetRange(
  profile: UserProfile,
  goal: NutritionGoalType
): NutritionTargetRange {
  const bmr =
    profile.sexForEquation === 'male'
      ? 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age + 5
      : 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age - 161;

  const eer = bmr * (ACTIVITY_FACTOR[profile.activityLevel] ?? 1.375);
  const resistanceBonus = profile.resistanceTraining ? 70 : 0;
  const adjustment = goal === 'lose' ? -300 : goal === 'gain' ? 220 : 0;
  const centerKcal = Math.max(1350, Math.round(eer + resistanceBonus + adjustment));

  const kcalMin = Math.round(centerKcal * 0.95);
  const kcalMax = Math.round(centerKcal * 1.05);

  const proteinRatio = goal === 'lose' ? 0.28 : profile.resistanceTraining ? 0.26 : 0.22;
  const fatRatio = 0.27;
  const carbsRatio = 1 - proteinRatio - fatRatio;

  return {
    kcalMin,
    kcalMax,
    proteinMin: Math.round((kcalMin * proteinRatio) / 4),
    proteinMax: Math.round((kcalMax * proteinRatio) / 4),
    carbsMin: Math.round((kcalMin * carbsRatio) / 4),
    carbsMax: Math.round((kcalMax * carbsRatio) / 4),
    fatMin: Math.round((kcalMin * fatRatio) / 9),
    fatMax: Math.round((kcalMax * fatRatio) / 9),
    sodiumMaxMg: 2000,
    fiberVerifiedMinG: 25,
    fruitVegMinG: 400,
  };
}

const MEAL_TEMPLATES: Record<'Sáng' | 'Trưa' | 'Tối' | 'Bữa phụ', PlannedMeal[]> = {
  Sáng: [
    {
      mealKey: 'meal-breakfast',
      role: 'Sáng',
      name: 'Muesli, sữa chua giàu đạm, táo & hạnh nhân',
      image: '/images/meal-muesli-yogurt-apple.jpg',
      totalGrams: 345,
      kcal: 509.5,
      protein: 24.8,
      carbs: 66.2,
      fat: 16.4,
      sodiumMg: 142,
      fiberVerifiedMinG: 9.8,
      fiberTotalKnown: true,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-101', name: 'Muesli ngũ cốc nguyên hạt', grams: 50, kcal: 188, protein: 5.5, carbs: 32.0, fat: 3.8, sodiumMg: 38, fiberVerifiedMinG: 4.5, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-102', name: 'Sữa chua giàu đạm', grams: 125, kcal: 124, protein: 13.8, carbs: 10.2, fat: 2.5, sodiumMg: 72, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 3, sourceFoodRef: 'PN-103', name: 'Táo tươi có vỏ', grams: 150, kcal: 78, protein: 0.4, carbs: 20.7, fat: 0.3, sodiumMg: 2, fiberVerifiedMinG: 3.6, fiberTotalKnown: true, fruitVegVerifiedMinG: 150 },
        { itemOrder: 4, sourceFoodRef: 'PN-104', name: 'Hạnh nhân rang không muối', grams: 20, kcal: 119.5, protein: 5.1, carbs: 3.3, fat: 9.8, sodiumMg: 30, fiberVerifiedMinG: 1.7, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
      ],
    },
    {
      mealKey: 'meal-breakfast',
      role: 'Sáng',
      name: 'Bánh mì nguyên cám, bơ & trứng ốp la',
      image: '/images/meal-avocado-toast.jpg',
      totalGrams: 350,
      kcal: 410,
      protein: 20,
      carbs: 38,
      fat: 19,
      sodiumMg: 390,
      fiberVerifiedMinG: 8.2,
      fiberTotalKnown: true,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-111', name: 'Bánh mì nguyên cám nướng', grams: 80, kcal: 196, protein: 8.0, carbs: 32.0, fat: 2.8, sodiumMg: 280, fiberVerifiedMinG: 4.4, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-112', name: 'Bơ chín nghiền', grams: 90, kcal: 144, protein: 1.8, carbs: 5.0, fat: 13.2, sodiumMg: 6, fiberVerifiedMinG: 3.2, fiberTotalKnown: true, fruitVegVerifiedMinG: 90 },
        { itemOrder: 3, sourceFoodRef: 'PN-113', name: 'Trứng gà ốp la', grams: 60, kcal: 70, protein: 10.2, carbs: 1.0, fat: 3.0, sodiumMg: 104, fiberVerifiedMinG: 0.6, fiberTotalKnown: true, fruitVegVerifiedMinG: 60 },
      ],
    },
  ],
  Trưa: [
    {
      mealKey: 'meal-lunch',
      role: 'Trưa',
      name: 'Salad xà lách, ức gà nướng, đậu trắng & bánh mì',
      image: '/images/meal-chicken-whitebean-salad.jpg',
      totalGrams: 496,
      kcal: 441.4,
      protein: 45.2,
      carbs: 42.6,
      fat: 9.4,
      sodiumMg: 540,
      fiberVerifiedMinG: 11.4,
      fiberTotalKnown: true,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-201', name: 'Xà lách sống & rau trộn', grams: 200, kcal: 34, protein: 2.6, carbs: 6.2, fat: 0.4, sodiumMg: 56, fiberVerifiedMinG: 3.8, fiberTotalKnown: true, fruitVegVerifiedMinG: 200 },
        { itemOrder: 2, sourceFoodRef: 'PN-202', name: 'Bánh mì nguyên cám', grams: 36, kcal: 88.4, protein: 3.6, carbs: 14.4, fat: 1.3, sodiumMg: 142, fiberVerifiedMinG: 2.0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 3, sourceFoodRef: 'PN-203', name: 'Ức gà nướng bỏ da', grams: 130, kcal: 214, protein: 32.0, carbs: 0, fat: 6.9, sodiumMg: 102, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 4, sourceFoodRef: 'PN-204', name: 'Sốt French không béo', grams: 30, kcal: 21, protein: 0.2, carbs: 5.0, fat: 0.1, sodiumMg: 235, fiberVerifiedMinG: 0.2, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 5, sourceFoodRef: 'PN-205', name: 'Đậu trắng luộc không muối', grams: 100, kcal: 84, protein: 6.8, carbs: 17.0, fat: 0.7, sodiumMg: 5, fiberVerifiedMinG: 5.4, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
      ],
    },
    {
      mealKey: 'meal-lunch',
      role: 'Trưa',
      name: 'Bò áp chảo, cơm gạo lứt & rau củ xào nhẹ',
      image: '/images/meal-beef-veggies.jpg',
      totalGrams: 440,
      kcal: 560,
      protein: 39,
      carbs: 56,
      fat: 17,
      sodiumMg: 480,
      fiberVerifiedMinG: 7.5,
      fiberTotalKnown: false,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-211', name: 'Thăn bò nạc áp chảo', grams: 150, kcal: 255, protein: 32.0, carbs: 0, fat: 12.0, sodiumMg: 95, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-212', name: 'Cơm gạo lứt nấu chín', grams: 140, kcal: 175, protein: 3.8, carbs: 36.5, fat: 1.4, sodiumMg: 8, fiberVerifiedMinG: 2.5, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 3, sourceFoodRef: 'PN-213', name: 'Bông cải xanh, đậu Hà Lan & cà rốt', grams: 150, kcal: 130, protein: 3.2, carbs: 19.5, fat: 3.6, sodiumMg: 377, fiberVerifiedMinG: 5.0, fiberTotalKnown: false, fruitVegVerifiedMinG: 150 },
      ],
    },
  ],
  Tối: [
    {
      mealKey: 'meal-dinner',
      role: 'Tối',
      name: 'Wild rice, nấm hầm, phô mai Parmesan & broccoli hấp',
      image: '/images/meal-wildrice-mushroom-broccoli.jpg',
      totalGrams: 347,
      kcal: 424.4,
      protein: 29.0,
      carbs: 49.1,
      fat: 16.5,
      sodiumMg: 515,
      fiberVerifiedMinG: 7.4,
      fiberTotalKnown: false,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-301', name: 'Wild rice luộc không muối', grams: 100, kcal: 101, protein: 4.0, carbs: 21.3, fat: 0.3, sodiumMg: 3, fiberVerifiedMinG: 1.8, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-302', name: 'Phô mai Parmesan', grams: 30, kcal: 129, protein: 11.5, carbs: 1.0, fat: 8.6, sodiumMg: 460, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 3, sourceFoodRef: 'PN-303', name: 'Nấm hầm không muối', grams: 56, kcal: 24.4, protein: 2.1, carbs: 3.8, fat: 0.3, sodiumMg: 7, fiberVerifiedMinG: 1.2, fiberTotalKnown: false, fruitVegVerifiedMinG: 56 },
        { itemOrder: 4, sourceFoodRef: 'PN-304', name: 'Dầu ô liu nguyên chất', grams: 11, kcal: 97, protein: 0, carbs: 0, fat: 11.0, sodiumMg: 0, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 5, sourceFoodRef: 'PN-305', name: 'Broccoli hấp', grams: 150, kcal: 51, protein: 4.2, carbs: 10.5, fat: 0.6, sodiumMg: 45, fiberVerifiedMinG: 4.4, fiberTotalKnown: true, fruitVegVerifiedMinG: 150 },
      ],
    },
    {
      mealKey: 'meal-dinner',
      role: 'Tối',
      name: 'Cơm cá hồi áp chảo bông cải xanh & edamame',
      image: '/images/meal-teriyaki-salmon.jpg',
      totalGrams: 435,
      kcal: 570,
      protein: 36,
      carbs: 54,
      fat: 21,
      sodiumMg: 590,
      fiberVerifiedMinG: 7.2,
      fiberTotalKnown: true,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-311', name: 'Phi lê cá hồi áp chảo', grams: 140, kcal: 280, protein: 28.0, carbs: 0, fat: 17.5, sodiumMg: 85, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-312', name: 'Cơm gạo lứt nóng', grams: 140, kcal: 175, protein: 3.8, carbs: 36.5, fat: 1.4, sodiumMg: 12, fiberVerifiedMinG: 2.5, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 3, sourceFoodRef: 'PN-313', name: 'Bông cải xanh & đậu edamame hấp', grams: 155, kcal: 115, protein: 4.2, carbs: 17.5, fat: 2.1, sodiumMg: 493, fiberVerifiedMinG: 4.7, fiberTotalKnown: true, fruitVegVerifiedMinG: 155 },
      ],
    },
  ],
  'Bữa phụ': [
    {
      mealKey: 'meal-snack-1',
      role: 'Bữa phụ',
      name: 'Sữa chua Hy Lạp, chuối & hạt chia',
      image: '/images/meal-yogurt-banana.jpg',
      totalGrams: 340,
      kcal: 310,
      protein: 18,
      carbs: 40,
      fat: 8,
      sodiumMg: 85,
      fiberVerifiedMinG: 5.1,
      fiberTotalKnown: true,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-401', name: 'Sữa chua Hy Lạp không đường', grams: 180, kcal: 120, protein: 16.0, carbs: 7.0, fat: 2.5, sodiumMg: 70, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-402', name: 'Chuối chín thái lát', grams: 110, kcal: 98, protein: 1.2, carbs: 25.0, fat: 0.3, sodiumMg: 1, fiberVerifiedMinG: 2.8, fiberTotalKnown: true, fruitVegVerifiedMinG: 110 },
        { itemOrder: 3, sourceFoodRef: 'PN-403', name: 'Hạt chia & hạt điều rang', grams: 20, kcal: 92, protein: 2.8, carbs: 8.0, fat: 5.2, sodiumMg: 14, fiberVerifiedMinG: 2.3, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
      ],
    },
    {
      mealKey: 'meal-snack-2',
      role: 'Bữa phụ',
      name: 'Tôm hấp & khoai lang nướng nhẹ',
      image: '/images/meal-shrimp-sweetpotato.jpg',
      totalGrams: 260,
      kcal: 280,
      protein: 24,
      carbs: 34,
      fat: 4.5,
      sodiumMg: 310,
      fiberVerifiedMinG: 4.4,
      fiberTotalKnown: true,
      items: [
        { itemOrder: 1, sourceFoodRef: 'PN-411', name: 'Tôm tươi hấp gừng', grams: 100, kcal: 99, protein: 21.0, carbs: 0.2, fat: 1.1, sodiumMg: 265, fiberVerifiedMinG: 0, fiberTotalKnown: true, fruitVegVerifiedMinG: 0 },
        { itemOrder: 2, sourceFoodRef: 'PN-412', name: 'Khoai lang nướng & rau xanh', grams: 160, kcal: 181, protein: 3.0, carbs: 33.8, fat: 3.4, sodiumMg: 45, fiberVerifiedMinG: 4.4, fiberTotalKnown: true, fruitVegVerifiedMinG: 60 },
      ],
    },
  ],
};

function summarizeMeals(date: string, targets: NutritionTargetRange, meals: PlannedMeal[]): NutritionPlanData {
  const totalKcal = Math.round(meals.reduce((s, m) => s + m.kcal, 0) * 10) / 10;
  const totalProtein = Math.round(meals.reduce((s, m) => s + m.protein, 0) * 10) / 10;
  const totalCarbs = Math.round(meals.reduce((s, m) => s + m.carbs, 0) * 10) / 10;
  const totalFat = Math.round(meals.reduce((s, m) => s + m.fat, 0) * 10) / 10;
  const totalSodiumMg = Math.round(meals.reduce((s, m) => s + m.sodiumMg, 0));
  const totalFiberVerifiedMinG = Math.round(meals.reduce((s, m) => s + m.fiberVerifiedMinG, 0) * 10) / 10;
  const allFiberKnown = meals.every((m) => m.fiberTotalKnown);

  const warnings: string[] = [];
  if (!allFiberKnown) {
    warnings.push(
      `Một số thành phần chưa có đầy đủ thông tin tổng chất xơ. Mức chất xơ đã xác minh đạt tối thiểu ${totalFiberVerifiedMinG} g (mục tiêu ≥ ${targets.fiberVerifiedMinG} g).`
    );
  }
  if (totalKcal < targets.kcalMin || totalKcal > targets.kcalMax) {
    warnings.push(
      `Tổng năng lượng (${totalKcal} kcal) lệch nhẹ ngoài khoảng mục tiêu (${targets.kcalMin}–${targets.kcalMax} kcal). Bạn có thể bấm đổi món để cân chỉnh sát hơn.`
    );
  }

  return {
    date,
    targets,
    meals,
    totalKcal,
    totalProtein,
    totalCarbs,
    totalFat,
    totalSodiumMg,
    totalFiberVerifiedMinG,
    allFiberKnown,
    warnings,
  };
}

export function generateNutritionRecommendation(params: {
  profile: UserProfile;
  goal: NutritionGoalType;
  date: string;
  snackCount: 0 | 1 | 2;
  simulateMode?: 'normal' | 'timeout';
}): {
  executionStatus: 'passed' | 'out_of_scope' | 'timeout';
  message?: string;
  plan?: NutritionPlanData;
} {
  const { profile, goal, date, snackCount, simulateMode = 'normal' } = params;

  if (simulateMode === 'timeout') {
    return {
      executionStatus: 'timeout',
      message:
        'Hết thời gian tìm kiếm trong ngân sách bộ ghép (chưa kết luận). Không chứng minh bài toán vô nghiệm; vui lòng thử lại hoặc điều chỉnh số bữa phụ.',
    };
  }

  if (profile.age < 18 || !profile.adultHealthyConfirmed || !profile.specialConditionExcluded) {
    return {
      executionStatus: 'out_of_scope',
      message:
        'Hồ sơ ngoài phạm vi hỗ trợ: hệ thống chỉ đề xuất cho người trưởng thành khỏe mạnh (≥ 18 tuổi) và không thuộc các tình trạng đặc biệt như thai kỳ, rối loạn ăn uống hoặc thay đổi cân nặng không rõ nguyên nhân.',
    };
  }

  const targets = calculateTargetRange(profile, goal);
  const breakfast = MEAL_TEMPLATES.Sáng[goal === 'lose' ? 0 : 1];
  const lunch = MEAL_TEMPLATES.Trưa[goal === 'gain' ? 1 : 0];
  const dinner = MEAL_TEMPLATES.Tối[goal === 'lose' ? 0 : 1];

  const meals: PlannedMeal[] = [breakfast, lunch, dinner];
  if (snackCount >= 1) {
    meals.push({ ...MEAL_TEMPLATES['Bữa phụ'][0], mealKey: 'meal-snack-1' });
  }
  if (snackCount >= 2) {
    meals.push({ ...MEAL_TEMPLATES['Bữa phụ'][1], mealKey: 'meal-snack-2' });
  }

  return {
    executionStatus: 'passed',
    plan: summarizeMeals(date, targets, meals),
  };
}

export function swapSingleMealInPlan(plan: NutritionPlanData, mealKey: string): NutritionPlanData {
  const nextMeals = plan.meals.map((meal) => {
    if (meal.mealKey !== mealKey) return meal;
    const pool = MEAL_TEMPLATES[meal.role];
    const alt = pool.find((c) => c.name !== meal.name) || meal;
    return { ...alt, mealKey: meal.mealKey };
  });
  return summarizeMeals(plan.date, plan.targets, nextMeals);
}

export const sampleReportNutritionPlan: NutritionPlanData = summarizeMeals(
  new Date().toISOString().slice(0, 10),
  {
    kcalMin: 1311,
    kcalMax: 1449,
    proteinMin: 91,
    proteinMax: 112,
    carbsMin: 155,
    carbsMax: 171,
    fatMin: 35,
    fatMax: 43,
    sodiumMaxMg: 2000,
    fiberVerifiedMinG: 25,
    fruitVegMinG: 400,
  },
  [MEAL_TEMPLATES.Sáng[0], MEAL_TEMPLATES.Trưa[0], MEAL_TEMPLATES.Tối[0]]
);
