import { useMemo, useState } from 'react';
import { Dumbbell, Search, SlidersHorizontal, Timer, X } from 'lucide-react';
import { exercises, exerciseGroups } from '../../data/exercises';

export function ExerciseLibrary() {
  const [group, setGroup] = useState('Tất cả');
  const [equipment, setEquipment] = useState('Tất cả dụng cụ');
  const [level, setLevel] = useState('Mọi cấp độ');
  const [query, setQuery] = useState('');

  const filtered = useMemo(
    () =>
      exercises.filter(
        (item) =>
          (group === 'Tất cả' || item.muscle === group) &&
          (equipment === 'Tất cả dụng cụ' || item.equipment === equipment) &&
          (level === 'Mọi cấp độ' || item.level === level || item.level === 'Mọi cấp độ') &&
          `${item.name} ${item.description} ${item.muscle}`
            .toLocaleLowerCase('vi')
            .includes(query.toLocaleLowerCase('vi'))
      ),
    [group, equipment, level, query]
  );

  const reset = () => {
    setGroup('Tất cả');
    setEquipment('Tất cả dụng cụ');
    setLevel('Mọi cấp độ');
    setQuery('');
  };

  return (
    <div className="library-page">
      <section className="page-hero-teal compact">
        <div className="container library-hero-row">
          <div>
            <span className="hero-pill-tag">THƯ VIỆN CHUYỂN ĐỘNG</span>
            <h1>Tìm một bài tập vừa sức hôm nay</h1>
            <p>
              Chuyển động theo cách bạn thấy thoải mái. Bắt đầu đơn giản, tăng dần khi cơ thể đã sẵn sàng.
            </p>
          </div>
          <div className="library-hero-badge" aria-hidden="true">
            <Dumbbell size={44} strokeWidth={1.5} />
            <span>{exercises.length} bài tập chọn lọc</span>
          </div>
        </div>
      </section>

      <div className="container page-section">
        <section className="library-content">
          <div className="library-filter-panel">
            <div className="filter-title">
              <SlidersHorizontal size={17} />
              <b>Lọc bài tập</b>
            </div>

            <label className="search-box">
              <Search size={16} />
              <input
                aria-label="Tìm bài tập"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm bài tập…"
              />
              {query && (
                <button type="button" aria-label="Xóa từ khóa" onClick={() => setQuery('')}>
                  <X size={15} />
                </button>
              )}
            </label>

            <div className="filter-group">
              <span>NHÓM CƠ</span>
              <div className="filter-chips">
                {exerciseGroups.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={group === item ? 'filter-chip active' : 'filter-chip'}
                    onClick={() => setGroup(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-selects">
              <label>
                Dụng cụ
                <select value={equipment} onChange={(e) => setEquipment(e.target.value)}>
                  <option>Tất cả dụng cụ</option>
                  <option>Không dụng cụ</option>
                  <option>Thảm tập</option>
                  <option>Tạ đơn</option>
                  <option>Dây kháng lực</option>
                </select>
              </label>
              <label>
                Mức độ
                <select value={level} onChange={(e) => setLevel(e.target.value)}>
                  <option>Mọi cấp độ</option>
                  <option>Cơ bản</option>
                  <option>Trung cấp</option>
                </select>
              </label>
            </div>

            <button type="button" className="reset-filters" onClick={reset}>
              Xóa bộ lọc
            </button>
          </div>

          <div className="exercise-results">
            <div className="results-count">
              <span>
                <b>{filtered.length}</b> bài tập
              </span>
              <span>
                Sắp xếp: <b>Gợi ý cho bạn</b>
              </span>
            </div>

            {filtered.length ? (
              <div className="exercise-grid">
                {filtered.map((item, i) => (
                  <article key={item.name} className="exercise-card">
                    <div className={`exercise-art exercise-art-${i % 4}`}>
                      <span className="exercise-art-shape">{item.icon}</span>
                      <span className="exercise-level">{item.level}</span>
                      <span className="exercise-counter">{String(i + 1).padStart(2, '0')}</span>
                    </div>
                    <div className="exercise-info">
                      <div className="exercise-meta">
                        <span>{item.muscle}</span>
                        <span>
                          <Timer size={13} /> {item.duration.split('·')[0].trim()}
                        </span>
                      </div>
                      <h2>{item.name}</h2>
                      <p>{item.description}</p>
                      <div className="exercise-footer">
                        <span>
                          <Dumbbell size={14} /> {item.equipment}
                        </span>
                        <span>{item.duration}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-filter-box">
                <h2>Chưa thấy bài tập phù hợp</h2>
                <p>Thử xóa bớt bộ lọc hoặc tìm với từ khóa khác nhé.</p>
                <button type="button" className="btn-pill btn-teal" onClick={reset}>
                  Xóa bộ lọc
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="library-note">
          <span>i</span>
          <p>
            Bắt đầu mỗi buổi tập bằng 5 phút khởi động nhẹ. Dừng lại ngay nếu bạn cảm thấy đau nhói hoặc chóng mặt.
          </p>
        </div>
      </div>
    </div>
  );
}
