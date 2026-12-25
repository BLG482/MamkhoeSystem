import { useEffect } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ClipboardList, X } from 'lucide-react';
import type { PlannedMeal } from '../../types';
import { UPDATED_MEAL_IMAGES } from './MealCard';

type MealDetailModalProps = {
  meal: PlannedMeal | null;
  isApplied?: boolean;
  onClose: () => void;
};

export function MealDetailModal({ meal, isApplied = false, onClose }: MealDetailModalProps) {
  useEffect(() => {
    if (!meal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [meal, onClose]);

  if (!meal) return null;
  const imageSrc = UPDATED_MEAL_IMAGES[meal.name] || meal.image;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-modal-title"
      onClick={onClose}
    >
      <div className="modal-card meal-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="modal-close"
          aria-label="Đóng chi tiết bữa ăn"
          onClick={onClose}
        >
          <X size={18} />
        </button>

        <div className="meal-modal-hero">
          <img src={imageSrc} alt={meal.name} />
          <span className="kcal-badge large">
            {Math.round(meal.kcal)} kcal <span>/</span> {meal.totalGrams} g
          </span>
        </div>

        <div className="meal-modal-body">
          <div className="meal-modal-top">
            <span className="food-tag">{meal.role}</span>
            <span className="modal-ref-chip">{meal.items.length} thành phần</span>
            <span className="modal-ref-chip">Natri {meal.sodiumMg} mg</span>
          </div>

          <h2 id="meal-modal-title">{meal.name}</h2>

          {!meal.fiberTotalKnown && (
            <div className="null-inline-alert">
              <AlertTriangle size={15} />
              <span>
                Một số thành phần chưa có đầy đủ thông tin tổng chất xơ nên chưa được cộng gộp (không tự tính thành 0). Mức chất xơ tối thiểu đã xác minh là <b>{meal.fiberVerifiedMinG} g</b>.
              </span>
            </div>
          )}

          <div className="meal-modal-macros">
            <div>
              <span>Năng lượng</span>
              <b>{meal.kcal} kcal</b>
            </div>
            <div>
              <span>Chất đạm</span>
              <b>{meal.protein} g</b>
            </div>
            <div>
              <span>Tinh bột</span>
              <b>{meal.carbs} g</b>
            </div>
            <div>
              <span>Chất béo</span>
              <b>{meal.fat} g</b>
            </div>
          </div>

          <div className="meal-modal-ingredients">
            <h3>Định lượng thành phần</h3>
            <table className="mini-items-table">
              <thead>
                <tr>
                  <th>Thành phần</th>
                  <th>Lượng</th>
                  <th>Kcal</th>
                  <th>Đạm / Carb / Béo</th>
                </tr>
              </thead>
              <tbody>
                {meal.items.map((item) => (
                  <tr key={`${item.itemOrder}-${item.sourceFoodRef}`}>
                    <td>
                      {item.name}
                      {!item.fiberTotalKnown && <small className="null-tag">chưa đủ thông tin xơ</small>}
                    </td>
                    <td>{item.grams} g</td>
                    <td>{item.kcal}</td>
                    <td>
                      {item.protein}g / {item.carbs}g / {item.fat}g
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="meal-modal-footer">
            {isApplied ? (
              <Link to="/nhat-ky/an-uong" className="btn-pill btn-forest" onClick={onClose}>
                <ClipboardList size={15} /> Ghi nhận bữa ăn này
              </Link>
            ) : (
              <span className="preview-footer-hint">
                Đây là bản xem trước. Hãy áp dụng kế hoạch trước khi ghi nhận vào nhật ký ăn uống theo kế hoạch.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
