import type { DemoUser, LoggedMeal, Meal, MealCatalogItem } from '../types';

export const mealCatalog: MealCatalogItem[] = [
  {
    id: 'avocado-egg-toast',
    name: 'Bánh mì bơ trứng ốp la',
    category: 'Sáng',
    kcal: 410,
    grams: 350,
    protein: 20,
    carbs: 38,
    fat: 19,
    image: '/images/meal-avocado-toast.jpg',
    prepMinutes: 10,
    dietTags: ['vegetarian', 'balanced'],
    description: 'Bánh mì nguyên cám nướng giòn phủ bơ nghiền mịn, trứng ốp la lòng đào và chút ớt khô thơm nhẹ.',
    ingredients: ['2 lát bánh mì nguyên cám (80g)', '1/2 quả bơ chín (90g)', '1 quả trứng gà ốp la', 'Cà chua bi & rau xà lách (120g)', 'Tiêu đen, ớt bột, muối biển'],
  },
  {
    id: 'lemon-herb-chicken',
    name: 'Ức gà nướng chanh & rau củ',
    category: 'Trưa',
    kcal: 540,
    grams: 410,
    protein: 44,
    carbs: 42,
    fat: 16,
    image: '/images/meal-grilled-chicken.jpg',
    prepMinutes: 25,
    dietTags: ['high-protein', 'low-fat'],
    description: 'Ức gà áp chảo ướp thảo mộc và chanh vàng giữ trọn độ mọng nước, ăn kèm bí ngòi và ớt chuông nướng.',
    ingredients: ['170g ức gà phi lê', '120g ớt chuông & bí ngòi nướng', '80g khoai tây nướng hoặc cơm gạo lứt', '1/2 quả chanh vàng, lá hương thảo', '1 muỗng cà phê dầu ô liu'],
  },
  {
    id: 'teriyaki-salmon-bowl',
    name: 'Cơm cá hồi áp chảo bông cải xanh',
    category: 'Tối',
    kcal: 570,
    grams: 435,
    protein: 36,
    carbs: 54,
    fat: 21,
    image: '/images/meal-teriyaki-salmon.jpg',
    prepMinutes: 20,
    dietTags: ['pescatarian', 'high-protein'],
    description: 'Cá hồi áp chảo da giòn sốt nhẹ vị tương đậu, kết hợp cơm gạo lứt, bông cải xanh và đậu nành Nhật.',
    ingredients: ['140g phi lê cá hồi', '130g cơm gạo lứt nóng', '110g bông cải xanh hấp', '45g đậu edamame & mè rang', '1 muỗng canh sốt teriyaki ít đường'],
  },
  {
    id: 'greek-yogurt-banana',
    name: 'Sữa chua Hy Lạp chuối & hạt',
    category: 'Bữa phụ',
    kcal: 420,
    grams: 340,
    protein: 22,
    carbs: 52,
    fat: 12,
    image: '/images/meal-yogurt-banana.jpg',
    prepMinutes: 5,
    dietTags: ['vegetarian', 'quick'],
    description: 'Sữa chua Hy Lạp sánh mịn giàu đạm, kết hợp chuối chín thái lát, hạt chia và hạt điều rang bùi béo.',
    ingredients: ['200g sữa chua Hy Lạp không đường', '1 quả chuối chín (110g)', '20g hạt hạnh nhân & óc chó', '10g hạt chia', '1 muỗng cà phê mật ong nguyên chất'],
  },
  {
    id: 'grilled-tofu-noodles',
    name: 'Bún gạo lứt đậu hũ nướng',
    category: 'Trưa',
    kcal: 510,
    grams: 420,
    protein: 25,
    carbs: 70,
    fat: 13,
    image: '/images/meal-tofu-noodles.jpg',
    prepMinutes: 20,
    dietTags: ['vegan', 'vegetarian'],
    description: 'Bún gạo lứt thanh nhẹ cùng đậu hũ non áp chảo vàng giòn, rau thơm, dưa leo và đồ chua tự làm.',
    ingredients: ['150g bún gạo lứt luộc', '140g đậu hũ non nướng sả', '100g rau sống, dưa leo, cà rốt bào', '10g đậu phộng rang giã dập', 'Nước mắm chay pha chanh tỏi'],
  },
  {
    id: 'steamed-shrimp-sweetpotato',
    name: 'Tôm hấp khoai lang & rau xanh',
    category: 'Tối',
    kcal: 470,
    grams: 390,
    protein: 34,
    carbs: 48,
    fat: 11,
    image: '/images/meal-shrimp-sweetpotato.jpg',
    prepMinutes: 18,
    dietTags: ['pescatarian', 'high-protein'],
    description: 'Tôm tươi hấp giữ vị ngọt tự nhiên ăn cùng khoai lang nướng mật và cải thìa luộc giòn mát.',
    ingredients: ['150g tôm tươi bóc vỏ', '130g khoai lang nướng cắt múi', '110g cải thìa & rau xanh hấp', 'Gừng sợi, hành lá', 'Nước chấm chanh ớt nhẹ'],
  },
  {
    id: 'mango-oatmeal-chia',
    name: 'Yến mạch xoài sữa chua hạt chia',
    category: 'Sáng',
    kcal: 370,
    grams: 330,
    protein: 16,
    carbs: 59,
    fat: 8,
    image: '/images/meal-oatmeal-mango.jpg',
    prepMinutes: 8,
    dietTags: ['vegetarian', 'vegan', 'quick'],
    description: 'Yến mạch cán dẹt nấu mềm với sữa hạt, phủ xoài chín ngọt dịu, sữa chua và hạt chia giàu chất xơ.',
    ingredients: ['55g yến mạch cán dẹt', '150ml sữa hạt không đường', '90g xoài chín cắt hạt lựu', '25g sữa chua thực vật', '10g hạt chia'],
  },
  {
    id: 'seared-beef-brown-rice',
    name: 'Bò áp chảo cơm gạo lứt & rau củ',
    category: 'Trưa',
    kcal: 560,
    grams: 440,
    protein: 39,
    carbs: 56,
    fat: 17,
    image: '/images/meal-beef-veggies.jpg',
    prepMinutes: 22,
    dietTags: ['high-protein'],
    description: 'Thịt thăn bò áp chảo mềm ngọt cùng cơm gạo lứt dẻo thơm và bông cải xanh, đậu Hà Lan xào nhanh.',
    ingredients: ['150g thăn bò nạc', '140g cơm gạo lứt', '130g bông cải xanh, đậu Hà Lan, cà rốt', 'Tỏi băm, tiêu đen', '1 muỗng cà phê dầu mè'],
  },
];

const FAVORITES_KEY = 'mamkhoe-favorites';
const MEAL_LOG_KEY = 'mamkhoe-meal-log';
const DEMO_USER_KEY = 'mamkhoe-user';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function readFavorites(): string[] {
  return readJson<string[]>(FAVORITES_KEY, []);
}

export function toggleFavorite(id: string): string[] {
  const current = readFavorites();
  const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('mamkhoe:storage'));
  return next;
}

export function readLoggedMeals(): LoggedMeal[] {
  return readJson<LoggedMeal[]>(MEAL_LOG_KEY, []);
}

export function addLoggedMeal(meal: Meal): LoggedMeal[] {
  const current = readLoggedMeals();
  const entry: LoggedMeal = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mealId: meal.id || meal.name,
    name: meal.name,
    kcal: meal.kcal,
    protein: meal.protein,
    carbs: meal.carbs,
    fat: meal.fat,
    grams: meal.grams ?? 350,
    image: meal.image,
    loggedAt: new Date().toISOString(),
  };
  const next = [entry, ...current];
  localStorage.setItem(MEAL_LOG_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('mamkhoe:storage'));
  return next;
}

export function removeLoggedMeal(entryId: string): LoggedMeal[] {
  const next = readLoggedMeals().filter(item => item.id !== entryId);
  localStorage.setItem(MEAL_LOG_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('mamkhoe:storage'));
  return next;
}

export function readDemoUser(): DemoUser | null {
  return readJson<DemoUser | null>(DEMO_USER_KEY, null);
}

export function saveDemoUser(user: DemoUser): void {
  localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event('mamkhoe:storage'));
}

export function clearDemoUser(): void {
  localStorage.removeItem(DEMO_USER_KEY);
  window.dispatchEvent(new Event('mamkhoe:storage'));
}

export function findCatalogMeal(meal: Meal): MealCatalogItem {
  if (meal.id) {
    const byId = mealCatalog.find(item => item.id === meal.id);
    if (byId) return byId;
  }
  const byName = mealCatalog.find(item => item.name === meal.name);
  if (byName) return byName;
  return {
    id: meal.id || meal.name,
    name: meal.name,
    category: meal.category || 'Trưa',
    kcal: meal.kcal,
    grams: meal.grams ?? 350,
    protein: meal.protein,
    carbs: meal.carbs,
    fat: meal.fat,
    image: meal.image.startsWith('/') ? meal.image : '/images/meal-grilled-chicken.jpg',
    prepMinutes: meal.prepMinutes ?? 15,
    dietTags: meal.dietTags ?? ['balanced'],
    description: meal.description || 'Món ăn cân bằng dinh dưỡng, dễ chế biến hàng ngày.',
    ingredients: meal.ingredients || ['Nguyên liệu tươi sạch theo khẩu phần gợi ý'],
  };
}
