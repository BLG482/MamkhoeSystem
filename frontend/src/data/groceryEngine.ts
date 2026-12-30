import type { NutritionPlanData } from '../types';

export type GroceryCategoryKey = 'protein' | 'carb' | 'produce' | 'dairy_nuts' | 'pantry';

export type GroceryItem = {
  id: string;
  name: string;
  category: GroceryCategoryKey;
  gramsPerDay: number;
  mealRoles: string[];
};

export type GroceryGroup = {
  key: GroceryCategoryKey;
  label: string;
  hint: string;
  items: GroceryItem[];
  totalGramsPerDay: number;
};

export const GROCERY_CATEGORIES: {
  key: GroceryCategoryKey;
  label: string;
  hint: string;
}[] = [
  { key: 'protein', label: 'Thịt – Cá – Trứng – Đậu', hint: 'Quầy đạm chính' },
  { key: 'carb', label: 'Tinh bột & Ngũ cốc', hint: 'Nền năng lượng' },
  { key: 'produce', label: 'Rau củ & Trái cây', hint: 'Tươi sống mỗi ngày' },
  { key: 'dairy_nuts', label: 'Sữa – Sữa chua – Hạt', hint: 'Đồ lạnh & hạt khô' },
  { key: 'pantry', label: 'Gia vị & Khác', hint: 'Dầu, sốt & topping' },
];

export function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAny(text: string, terms: string[]): boolean {
  return terms.some((term) => text.includes(term));
}

/**
 * Rule order is tuned against real Nutrition AI V7 food names so items like
 * "Rau củ nướng dầu ô liu", "Sữa chua giàu protein", "Đậu đóng hộp trong sốt cà chua",
 * and "Thanh ngũ cốc trái cây hoặc hạt" land in the right supermarket aisle.
 */
export function classifyGroceryItem(foodName: string): GroceryCategoryKey {
  const s = ` ${normalizeText(foodName)} `;

  // Multi-ingredient produce dishes containing olive oil or seasoning words
  if (
    hasAny(s, [' rau cu ', ' salad ', ' bong cai ', ' sup lo ', ' ca rot ', ' rau muong ', ' cai thia ', ' bap cai '])
  ) {
    return 'produce';
  }

  // Beans / lentils even when packed in tomato sauce
  if (
    hasAny(s, [
      ' dau dong hop ',
      ' dau ga ',
      ' dau lang ',
      ' dau tam ',
      ' dau den ',
      ' dau do ',
      ' dau trang ',
      ' dau hu ',
      ' dau phu ',
    ])
  ) {
    return 'protein';
  }

  // After accent removal, “phô” and “phở” both become “pho”.
  if (hasAny(s, [' pho mai ', ' sua yen mach '])) return 'dairy_nuts';

  // Grain/cereal bars & breakfast cereals before nuts/fruits
  if (
    hasAny(s, [
      ' ngu coc ',
      ' muesli ',
      ' granola ',
      ' yen mach ',
      ' banh mi ',
      ' banh bong lan ',
      ' banh ngot ',
      ' banh quy ',
      ' com ',
      ' gao ',
      ' spaghetti ',
      ' mi ong ',
      ' mi soi ',
      ' mi y ',
      ' mi goi ',
      ' pho ',
      ' bun ',
      ' mien ',
      ' nui ',
      ' khoai tay ',
      ' khoai lang ',
      ' khoai mon ',
      ' quinoa ',
      ' bap ngo ',
      ' bot mi ',
      ' bot yen mach ',
    ])
  ) {
    return 'carb';
  }

  // Dairy & nuts before meat/protein so "Sữa chua giàu protein" lands here
  if (
    hasAny(s, [
      ' sua chua ',
      ' yogurt ',
      ' kem sua ',
      ' cheese ',
      ' sua tuoi ',
      ' sua hat ',
      ' sua dau nanh ',
      ' sua hanh nhan ',
      ' sua bo ',
      ' hanh nhan ',
      ' oc cho ',
      ' hat bi ',
      ' hat huong duong ',
      ' hat dieu ',
      ' hat chia ',
      ' hat lanh ',
      ' hat me ',
      ' dau phong ',
      ' bo dau phong ',
      ' whey ',
      ' phomai ',
    ])
  ) {
    return 'dairy_nuts';
  }

  // Condiments, cooking oils, sweet toppings & drinks
  if (
    hasAny(s, [
      ' sot ',
      ' dau o liu ',
      ' dau an ',
      ' dau hat cai ',
      ' dau me ',
      ' mat ong ',
      ' so co la ',
      ' ca cao ',
      ' siro ',
      ' muoi ',
      ' duong ',
      ' nuoc mam ',
      ' nuoc tuong ',
      ' tuong ot ',
      ' tuong ca ',
      ' giam ',
      ' tieu ',
      ' gia vi ',
      ' ca phe ',
      ' tra xanh ',
      ' bo nhat ',
      ' bo man ',
      ' mayonnaise ',
    ])
  ) {
    return 'pantry';
  }

  // Produce (vegetables & fruits)
  if (
    hasAny(s, [
      ' rau ',
      ' ca chua ',
      ' dua leo ',
      ' dua chuot ',
      ' dua tuoi ',
      ' xa lach ',
      ' bi do ',
      ' bi ngoi ',
      ' bi xanh ',
      ' hanh tay ',
      ' hanh la ',
      ' cu cai ',
      ' toi ',
      ' ot ',
      ' can tay ',
      ' nam ',
      ' tao ',
      ' chuoi ',
      ' cam ',
      ' buoi ',
      ' qua bo ',
      ' bo florida ',
      ' xoai ',
      ' cha la ',
      ' nho ',
      ' dau tay ',
      ' viet quat ',
      ' le ',
      ' oi ',
      ' mo kho ',
      ' man ',
      ' dao ',
      ' kiwi ',
      ' du du ',
      ' thanh long ',
      ' dua hau ',
      ' trai cay ',
      ' hoa qua ',
      ' mang tay ',
      ' dau bap ',
      ' dau ve ',
      ' ngo ngot ',
    ])
  ) {
    return 'produce';
  }

  // Protein sources (meat, fish, eggs, seafood, prepared patties)
  if (
    hasAny(s, [
      ' thit ',
      ' dui bo ',
      ' than bo ',
      ' bo xay ',
      ' uc ga ',
      ' dui ga ',
      ' canh ga ',
      ' thit ga ',
      ' ga tay ',
      ' thit heo ',
      ' thit lon ',
      ' ba chi ',
      ' suon ',
      ' ca hoi ',
      ' ca thu ',
      ' ca ngu ',
      ' ca ro ',
      ' ca loc ',
      ' ca basa ',
      ' ca trang ',
      ' ca chep ',
      ' ca ',
      ' tom ',
      ' muc ',
      ' cua ',
      ' nghieu ',
      ' hai san ',
      ' trung ',
      ' hamburger ',
      ' xuc xich ',
      ' gio lua ',
      ' cha ',
      ' pate ',
      ' bo ',
      ' ga ',
      ' heo ',
      ' lon ',
    ])
  ) {
    return 'protein';
  }

  return 'pantry';
}

export function buildGroceryGroups(plan: NutritionPlanData): GroceryGroup[] {
  const merged = new Map<string, GroceryItem>();

  for (const meal of plan.meals) {
    const items = meal.items || [];
    for (const item of items) {
      const name = (item.name || '').trim();
      const grams = Number(item.grams || 0);
      if (!name || grams <= 0) continue;

      const key = item.sourceFoodRef
        ? `ref:${item.sourceFoodRef}`
        : `name:${normalizeText(name)}`;

      const existing = merged.get(key);
      if (existing) {
        existing.gramsPerDay += grams;
        if (!existing.mealRoles.includes(meal.role)) {
          existing.mealRoles.push(meal.role);
        }
      } else {
        merged.set(key, {
          id: key,
          name,
          category: classifyGroceryItem(name),
          gramsPerDay: grams,
          mealRoles: [meal.role],
        });
      }
    }
  }

  const allItems = Array.from(merged.values());
  const groups: GroceryGroup[] = [];

  for (const cat of GROCERY_CATEGORIES) {
    const catItems = allItems
      .filter((it) => it.category === cat.key)
      .sort((a, b) => b.gramsPerDay - a.gramsPerDay);
    if (catItems.length === 0) continue;
    groups.push({
      key: cat.key,
      label: cat.label,
      hint: cat.hint,
      items: catItems,
      totalGramsPerDay: catItems.reduce((sum, it) => sum + it.gramsPerDay, 0),
    });
  }

  return groups;
}

export function formatGroceryWeight(grams: number): string {
  if (grams < 1000) {
    return `${Math.round(grams)} g`;
  }
  const kg = grams / 1000;
  const formatted = kg >= 10 ? kg.toFixed(1) : kg.toFixed(2);
  return `${formatted.replace(/\.?0+$/, '').replace('.', ',')} kg`;
}

export function buildGroceryCopyText(
  groups: GroceryGroup[],
  days: 1 | 3 | 7,
  checkedIds: string[],
  planTotalKcal: number
): string {
  const checkedSet = new Set(checkedIds);
  const hasRemaining = groups.some((g) => g.items.some((it) => !checkedSet.has(it.id)));

  const lines: string[] = [
    `🛒 Danh sách đi chợ Mầm Khỏe (${days} ngày)`,
    `Thực đơn đang áp dụng (~${Math.round(planTotalKcal)} kcal/ngày)`,
    '',
  ];

  for (const group of groups) {
    const list = hasRemaining
      ? group.items.filter((it) => !checkedSet.has(it.id))
      : group.items;
    if (list.length === 0) continue;
    lines.push(`▸ ${group.label}`);
    for (const it of list) {
      lines.push(`  • ${it.name}: ${formatGroceryWeight(it.gramsPerDay * days)}`);
    }
    lines.push('');
  }

  if (!hasRemaining) {
    lines.push('(Tất cả nguyên liệu đã được tích chuẩn bị.)');
  }

  return lines.join('\n').trim();
}

export function readCheckedGroceryIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function writeCheckedGroceryIds(storageKey: string, ids: string[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}
