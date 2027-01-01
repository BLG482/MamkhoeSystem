import catalog from './nutrition-titles.json';
import reviewedTitles from './nutrition-titles-514.json';

const mealTitles: Record<string, string> = catalog.meals;
const titles514: Record<string, string> = reviewedTitles;
const foodTitles: Record<string, [string, number, number] | (string | number)[]> = catalog.foods;

type Portion = { id?: number | string | null; grams: number };

export function nutritionMealTitle(
  mealId: number | string | null | undefined,
  fallback: string,
  slotOrLabel: string,
  portions: Portion[],
) {
  const reviewedTitle = mealId == null ? undefined : titles514[String(mealId)];
  if (reviewedTitle) return reviewedTitle;
  if (Number(mealId) >= 2140000000) return fallback;
  const catalogTitle = mealTitles[String(Math.abs(Number(mealId)))];
  if (catalogTitle) return catalogTitle;

  // A composed meal can use portions from several source meals. Read its own
  // ingredients so its heading cannot inherit ingredients from a source meal.
  const main = /^(lunch|dinner|bữa trưa|bữa tối)$/i.test(slotOrLabel);
  const candidates = portions.flatMap(({ id, grams }) => {
    const known = foodTitles[String(id)];
    return known ? [{ name: String(known[0]), rank: Number(known[main ? 1 : 2]), grams }] : [];
  }).sort((a,b) => a.rank-b.rank || b.grams-a.grams);
  if (!candidates.length) return fallback;
  const [lead,...others] = candidates;
  const side = others.find(item => item.rank<9 && item.grams>=15 &&
    item.name.toLocaleLowerCase('vi')!==lead.name.toLocaleLowerCase('vi') &&
    lead.name.length+item.name.length+5<=66);
  return side ? lead.name+' kèm '+side.name[0].toLocaleLowerCase('vi')+side.name.slice(1) : lead.name;
}
