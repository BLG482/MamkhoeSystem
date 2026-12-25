import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import type { PlannedMeal } from '../../types';

type MealCardProps = {
  meal: PlannedMeal;
  statusTag?: string;
  statusTone?: 'default' | 'logged' | 'skipped' | 'preview';
  onSelect: () => void;
  footerAction?: ReactNode;
};

export const UPDATED_MEAL_IMAGES: Record<string, string> = {
  'Muesli, sữa chua giàu đạm, táo & hạnh nhân': '/images/meal-muesli-yogurt-apple.jpg',
  'Salad xà lách, ức gà nướng, đậu trắng & bánh mì': '/images/meal-chicken-whitebean-salad.jpg',
  'Wild rice, nấm hầm, phô mai Parmesan & broccoli hấp': '/images/meal-wildrice-mushroom-broccoli.jpg',
};

export function MealCard({
  meal,
  statusTag,
  statusTone = 'default',
  onSelect,
  footerAction,
}: MealCardProps) {
  const imageSrc = UPDATED_MEAL_IMAGES[meal.name] || meal.image;
  return (
    <article className="food-card">
      <div
        className="food-card-media"
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        aria-label={`Xem định lượng thành phần của ${meal.name}`}
      >
        <img src={imageSrc} alt={meal.name} loading="lazy" />
        <span className="kcal-badge">
          {Math.round(meal.kcal)} kcal <span>/</span> {meal.totalGrams} g
        </span>
      </div>

      <div className="food-card-body">
        <div className="food-card-meta">
          <span className="food-tag">{meal.role}</span>
          {statusTag && (
            <span className={`card-status-chip tone-${statusTone}`}>{statusTag}</span>
          )}
        </div>

        <h3 className="food-card-title">
          <button type="button" onClick={onSelect}>
            {meal.name}
          </button>
        </h3>

        {!meal.fiberTotalKnown && (
          <span className="fiber-warn-chip" title="Một số thành phần chưa có đầy đủ thông tin chất xơ">
            <Info size={11} /> Xơ đã xác minh: {meal.fiberVerifiedMinG} g
          </span>
        )}

        <div className="food-card-macros">
          <span>
            Đạm <b>{meal.protein}g</b>
          </span>
          <span>
            Carb <b>{meal.carbs}g</b>
          </span>
          <span>
            Béo <b>{meal.fat}g</b>
          </span>
        </div>

        {footerAction && <div className="food-card-actions">{footerAction}</div>}
      </div>
    </article>
  );
}
