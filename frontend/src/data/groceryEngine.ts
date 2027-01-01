export type GroceryCategoryKey = 'protein' | 'carb' | 'produce' | 'dairy_nuts' | 'pantry';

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

  // Match Vietnamese names before removing accents (dứa / dưa, đậu / dầu).
  const vn = foodName.toLowerCase().trim();
  if (/^(dứa|thơm|dưa|đậu (cô ve|hà lan)|đỗ (xanh|cô ve)|bông cải|cà rốt|rau |bí ngòi|cải ngọt|ngô ngọt)/.test(vn)) return 'produce';
  if (/^(mì trứng|mì ý|spaghetti|gạo |cơm |yến mạch|bún |miến |bánh phở|bột đao)/.test(vn)) return 'carb';
  if (/^(sữa |phô mai|hạt |hạnh nhân|đậu phộng|nhân óc chó)/.test(vn)) return 'dairy_nuts';
  if (/^(dầu |nước |sốt |muối|đường |mật ong)/.test(vn)) return 'pantry';
  if (/^(cá |phi lê cá|thịt |trứng |ức gà|mực|tôm|đậu phụ|đậu hũ)/.test(vn)) return 'protein';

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

export type Plan = {
  plan_id: number;
  period_start: string;
  status: string;
  meals: { meal_role: string; items: { source_food_ref?: string; food_name: string; quantity_g: number | string }[] }[];
};
export type Recipe = { yieldGrams: number; parts: { name: string; grams: number }[] };
export type Ingredient = {
  id: string; name: string; grams: number;
  sources: { date: string; role: string; name: string; grams: number; rule?: string }[];
};
export type Purchase = {
  stock?: number;
  price?: number;
  pack?: number;
  unit?: 'gói' | 'hộp' | 'chai' | 'túi';
};
export type Pantry = Record<string, Purchase>;
export type Recipes = Record<string, Recipe | 'original'>;

export const dayLabel = (day: string) => day.split('-').reverse().join('/');
export const money = (n: number) => Math.round(n).toLocaleString('vi-VN') + ' ₫';
export const quantity = (n: number, unit = 'g') => {
  if (n > 0 && n < 0.01) return '<0,01 ' + unit;
  const kg = unit === 'g' && n >= 1000;
  return (kg ? n / 1000 : n).toLocaleString('vi-VN', { maximumFractionDigits: kg ? 3 : 2 }) + ' ' + (kg ? 'kg' : unit);
};

export function datesFrom(start: string, days: number) {
  return Array.from({length: days}, (_, i) => {
    const d = new Date(start + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

export function collectIngredients(plans: Plan[]) {
  const items = new Map<string, Ingredient>();
  for (const plan of plans) {
    for (const meal of plan.meals) {
      for (const item of meal.items) {
        const name = item.food_name?.trim();
        const grams = Number(item.quantity_g);
        if (!name || !Number.isFinite(grams) || grams <= 0) throw Error('Thiếu thông tin nguyên liệu.');
        const id = item.source_food_ref ? 'ref:' + item.source_food_ref : 'name:' + normalizeText(name);
        const entry = items.get(id) ?? {id, name, grams: 0, sources: [] as Ingredient['sources']};
        entry.grams += grams;
        entry.sources.push({date: plan.period_start, role: meal.meal_role, name, grams});
        items.set(id, entry);
      }
    }
  }
  return [...items.values()];
}

// Only convert matching preparation states. Amounts are edible weights, excluding bones and peel.
export function referenceRecipe(name: string): (Recipe & { source: string }) | undefined {
  const text = name.toLowerCase().trim();
  const single = (name: string, grams: number, yieldGrams: number, source: string) =>
    ({ yieldGrams, parts: [{name, grams}], source });
  const bnf = 'British Nutrition Foundation, tr. 4–5';
  if (/^cơm trắng( đã nấu chín| chín|, nấu chín)?$/.test(text)) return single('Gạo trắng',65,180,bnf);
  if (/^mì trứng( sợi dày)? (đã )?luộc(, không thêm muối)?$/.test(text)) return single('Mì trứng khô',65,175,bnf);
  if (/^(mì )?spaghetti( nguyên cám)? (đã )?luộc(, không thêm muối)?$/.test(text))
    return single(text.includes('nguyên cám') ? 'Spaghetti nguyên cám khô' : 'Spaghetti khô',75,180,bnf);
  if (/^cá hồi( nuôi)? (hấp|luộc)(, chỉ phần thịt)?$/.test(text))
    return single('Phi lê cá hồi sống',99.5,84,'AUSNUT F007839, phần cá');
  if (/^cá hồi( nuôi)? nướng(, chỉ phần thịt)?$/.test(text))
    return single('Phi lê cá hồi sống',100,89.5,'AUSNUT F007834');
  if (/^cháo yến mạch (nấu )?với sữa( tách béo một phần| tách béo| bò)?$/.test(text))
    return {yieldGrams: 164 * 0.89, source: 'AUSNUT F007150', parts: [
      {name:'Yến mạch cán dẹt',grams:35},
      {name:text.includes('tách béo') ? 'Sữa bò tách béo' : 'Sữa bò',grams:129},
    ]};
}

export function shoppingItems(originals: Ingredient[], recipes: Recipes) {
  const items = new Map<string, Ingredient>();
  for (const original of originals) {
    const ref = referenceRecipe(original.name);
    const saved = recipes[original.id];
    const recipe = saved === 'original' ? undefined : saved ?? ref;
    const rule = recipe && (saved ? 'Công thức của bạn' : ref?.source);
    const parts = recipe?.parts ?? [{name:original.name, grams:original.grams}];
    for (const part of parts) {
      const key = part.name.trim().toLowerCase();
      const id = 'buy:' + key;
      const ratio = recipe ? part.grams / recipe.yieldGrams : 1;
      const row = items.get(id) ?? {id, name:part.name, grams:0, sources:[] as Ingredient['sources']};
      row.grams += original.grams * ratio;
      row.sources.push(...original.sources.map(s => ({...s, rule})));
      items.set(id, row);
    }
  }
  return [...items.values()];
}

// Gram weights per unit from AUSNUT 2023 Food measures.
function buyUnit(name: string) {
  const n = name.trim().toLowerCase();
  if (/^trứng gà( nguyên quả)? luộc( chín)?$/.test(n)) return {unit:'quả', grams:47, code:'F003721'};
  if (/^trứng gà( sống| tươi)?$/.test(n)) return {unit:'quả', grams:51, code:'F003729'};
  if (/^chuối( tươi)?$/.test(n)) return {unit:'quả', grams:127.4, code:'F000262'};
  if (/^táo( tươi)?(, chỉ phần thịt quả)?$/.test(n)) return {unit:'quả', grams:154.8, code:'F000106'};
  if (/^sữa (bò|tươi)( uht)? tách béo( một phần)?$/.test(n)) return {unit:'ml', grams:1.04, code:'F005637 / F005614'};
  if (/^sữa bò( nguyên kem)?$/.test(n)) return {unit:'ml', grams:1.03, code:'F005634'};
  if (n === 'dầu thực vật') return {unit:'ml', grams:0.92, code:'F006191'};
  return {unit:'g', grams:1, code:''};
}

export function purchaseFor(item: Ingredient, prefs: Purchase, checked: boolean) {
  const {unit, grams, code} = buyUnit(item.name);
  const exact = item.grams / grams;
  const need = unit === 'quả' ? Math.ceil(exact - 1e-9) : exact;
  const stock = prefs.stock ?? 0;
  const enough = stock + 1e-9 >= need;
  const missing = Math.max(0,need - stock);
  const pack = prefs.pack ?? 0;
  const packs = pack && !enough ? Math.max(1, Math.ceil(missing / pack - 1e-9)) : 0;
  const toBuy = pack ? packs * pack : missing;
  const priceUnit = pack ? prefs.unit ?? 'gói' : unit === 'g' ? 'kg' : unit === 'ml' ? 'lít' : unit;
  const count = pack ? packs : unit === 'quả' ? missing : missing / 1000;
  const cost = prefs.price == null ? null : Math.round(count * prefs.price);
  const label = packs ? packs + ' ' + priceUnit + ' × ' + quantity(pack,unit) : quantity(missing,unit);
  return {item, unit, code, need, stock, enough, done:checked || enough, missing, toBuy, cost, label, priceUnit, pack};
}

export type Line = ReturnType<typeof purchaseFor>;

// Compare illustrative single-size packs, preferring less surplus and then fewer packs.
export function suggestPack({item, unit, missing}: Line) {
  if (!missing || (unit === 'quả' && !item.name.toLowerCase().startsWith('trứng'))) return;
  const sizes = unit === 'quả' ? [6, 10, 12] : unit === 'ml' ? [180, 250, 500, 1000] : [100, 200, 250, 500, 1000];
  const type = unit === 'quả' ? 'hộp' : unit === 'ml' ? 'chai' : 'gói';
  const candidates = sizes.map(size => {
    const count = Math.ceil(missing / size);
    return {size, count, type, surplus:count * size - missing};
  });
  return candidates.sort((a,b) => a.surplus - b.surplus || a.count - b.count)[0];
}
export function receipt(lines: Line[]) {
  const remaining = lines.filter(l => !l.done);
  const priced = remaining.filter(l => l.cost !== null);
  return {remaining, priced:priced.length, total:priced.reduce((s,l) => s + (l.cost ?? 0),0)};
}

export function buildGroceryCopyText(lines: Line[], dates: string[], missing: string[]) {
  const {remaining, total, priced} = receipt(lines);
  const out = ['Đi chợ Mầm Khỏe · ' + dates.map(dayLabel).join(', ')];
  if (missing.length) out.push('Chưa tính ngày ' + missing.map(dayLabel).join(', '));
  if (!remaining.length) out.push('Đã chuẩn bị đủ các nguyên liệu trong danh sách.');
  for (const group of GROCERY_CATEGORIES) {
    const rows = remaining.filter(l => classifyGroceryItem(l.item.name) === group.key);
    if (rows.length) out.push('', group.label);
    for (const line of rows) out.push('• ' + line.item.name + ' — ' + line.label +
      (line.cost == null ? '' : ' · ' + money(line.cost)));
  }
  if (priced) out.push('', 'Tạm tính ' + money(total) + ' cho ' + priced + '/' + remaining.length + ' mục cần mua.');
  return out.join('\n');
}
