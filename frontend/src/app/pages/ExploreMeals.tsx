import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Search, X } from 'lucide-react';
import { mealCatalog, readFavorites, toggleFavorite } from '../../data/meals';
import type { MealCatalogItem } from '../../types';
import { MealCard } from '../components/MealCard';
import { MealDetailModal } from '../components/MealDetailModal';

const filterChips = [
  { id: 'all', label: 'Tất cả' },
  { id: 'Sáng', label: 'Bữa sáng' },
  { id: 'Trưa', label: 'Bữa trưa' },
  { id: 'Tối', label: 'Bữa tối' },
  { id: 'Bữa phụ', label: 'Bữa phụ' },
  { id: 'vegetarian', label: 'Ăn chay' },
  { id: 'high-protein', label: 'Giàu đạm' },
  { id: 'saved', label: 'Đã yêu thích' },
];

export function ExploreMeals() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const initialSaved = searchParams.get('saved') === '1';

  const [queryInput, setQueryInput] = useState(initialQuery);
  const [activeFilter, setActiveFilter] = useState<string>(initialSaved ? 'saved' : 'all');
  const [favorites, setFavorites] = useState<string[]>(() => readFavorites());
  const [selectedMeal, setSelectedMeal] = useState<MealCatalogItem | null>(null);

  useEffect(() => {
    setQueryInput(searchParams.get('q') || '');
    if (searchParams.get('saved') === '1') {
      setActiveFilter('saved');
    }
  }, [searchParams]);

  useEffect(() => {
    const sync = () => setFavorites(readFavorites());
    window.addEventListener('mamkhoe:storage', sync);
    return () => window.removeEventListener('mamkhoe:storage', sync);
  }, []);

  const filteredMeals = useMemo(() => {
    const q = queryInput.trim().toLocaleLowerCase('vi');
    return mealCatalog.filter((meal) => {
      if (activeFilter === 'saved' && !favorites.includes(meal.id)) return false;
      if (['Sáng', 'Trưa', 'Tối', 'Bữa phụ'].includes(activeFilter) && meal.category !== activeFilter) {
        return false;
      }
      if (['vegetarian', 'high-protein'].includes(activeFilter) && !meal.dietTags.includes(activeFilter)) {
        return false;
      }
      if (!q) return true;
      const haystack = `${meal.name} ${meal.category} ${meal.description} ${meal.ingredients.join(' ')}`.toLocaleLowerCase('vi');
      return haystack.includes(q);
    });
  }, [queryInput, activeFilter, favorites]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (queryInput.trim()) next.set('q', queryInput.trim());
    else next.delete('q');
    setSearchParams(next);
  };

  const handleFilterClick = (id: string) => {
    setActiveFilter(id);
    const next = new URLSearchParams(searchParams);
    if (id === 'saved') next.set('saved', '1');
    else next.delete('saved');
    setSearchParams(next);
  };

  const handleReset = () => {
    setQueryInput('');
    setActiveFilter('all');
    setSearchParams({});
  };

  return (
    <div className="explore-page">
      <section className="page-hero-teal">
        <div className="container">
          <span className="hero-pill-tag">KHÁM PHÁ THỰC ĐƠN LÀNH MẠNH</span>
          <h1>Tìm món ngon cân bằng cho từng bữa ăn</h1>
          <p>
            Xem nhanh lượng calo, khối lượng khẩu phần và tỷ lệ đạm–carb–béo của từng món trước khi thêm vào nhật ký.
          </p>

          <form className="hero-search-bar explore-search" onSubmit={handleSubmit} role="search">
            <Search size={19} className="hero-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Bạn đang muốn ăn món gì? (ví dụ: cá hồi, bơ, yến mạch...)"
              aria-label="Tìm món ăn"
            />
            {queryInput && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setQueryInput('');
                  const next = new URLSearchParams(searchParams);
                  next.delete('q');
                  setSearchParams(next);
                }}
              >
                <X size={16} />
              </button>
            )}
            <button type="submit" className="btn-pill btn-teal hero-search-submit">
              TÌM MÓN
            </button>
          </form>
        </div>
      </section>

      <section className="container explore-content">
        <div className="filter-bar">
          <div className="filter-chips-row" role="tablist" aria-label="Lọc món ăn">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={activeFilter === chip.id}
                className={`pill-filter ${activeFilter === chip.id ? 'active' : ''}`}
                onClick={() => handleFilterClick(chip.id)}
              >
                {chip.label}
                {chip.id === 'saved' && favorites.length > 0 ? ` (${favorites.length})` : ''}
              </button>
            ))}
          </div>
          <span className="results-summary">
            Hiển thị <b>{filteredMeals.length}</b> món ăn
          </span>
        </div>

        {filteredMeals.length > 0 ? (
          <div className="meals-grid-4">
            {filteredMeals.map((meal) => (
              <MealCard
                key={meal.id}
                meal={meal}
                isFavorite={favorites.includes(meal.id)}
                onToggleFavorite={(id) => setFavorites(toggleFavorite(id))}
                onSelect={() => setSelectedMeal(meal)}
              />
            ))}
          </div>
        ) : (
          <div className="empty-filter-box">
            <h2>Chưa tìm thấy món phù hợp</h2>
            <p>Thử đổi bộ lọc hoặc xóa từ khóa tìm kiếm để xem thêm các gợi ý khác nhé.</p>
            <button type="button" className="btn-pill btn-teal" onClick={handleReset}>
              XEM TẤT CẢ MÓN
            </button>
          </div>
        )}
      </section>

      <MealDetailModal
        meal={selectedMeal}
        isFavorite={selectedMeal ? favorites.includes(selectedMeal.id) : false}
        onToggleFavorite={(id) => setFavorites(toggleFavorite(id))}
        onClose={() => setSelectedMeal(null)}
      />
    </div>
  );
}
