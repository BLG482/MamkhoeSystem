import { useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { ClipboardList } from 'lucide-react';
import { session } from '../../api/health';
import { SavedWeeks } from '../components/WorkoutWeek';
import { SavedNutrition } from '../components/SavedNutrition';

export function MyPlans() {
  const { login } = useOutletContext<{ login: () => void }>();
  const [tab, setTab] = useState<'applied' | 'preview' | 'history'>('applied');
  const authenticated = Boolean(session()?.token);

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Kế hoạch dinh dưỡng và lịch tập</h1>
          <p>
            Quản lý riêng các bản xem trước, kế hoạch đang áp dụng và các kế hoạch đã lưu trước đây.
          </p>
        </div>
        <div className="head-quick-links">
          <Link to="/de-xuat/dinh-duong" className="btn-pill btn-forest btn-sm">
            Đề xuất thực đơn
          </Link>
          <Link to="/de-xuat/tap-luyen" className="btn-pill btn-outline btn-sm">
            Đề xuất lịch tập
          </Link>
        </div>
      </section>

      {!authenticated ? (
        <div className="empty-filter-box">
          <ClipboardList size={36} className="admin-shield-icon" />
          <h2>Đăng nhập để xem kế hoạch đã lưu</h2>
          <p>
            Tất cả thực đơn ngày, lịch tập tuần và lịch sử thay đổi kế hoạch của bạn được đồng bộ an toàn theo tài khoản.
          </p>
          <div className="cta-band-actions">
            <button type="button" className="btn-pill btn-forest" onClick={login}>
              Đăng nhập
            </button>
            <Link to="/dang-ky?redirect=/ke-hoach" className="btn-pill btn-outline">
              Tạo tài khoản
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="filter-chips-row plan-tabs-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'applied'}
              className={`pill-filter ${tab === 'applied' ? 'active' : ''}`}
              onClick={() => setTab('applied')}
            >
              Đang áp dụng
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'preview'}
              className={`pill-filter ${tab === 'preview' ? 'active' : ''}`}
              onClick={() => setTab('preview')}
            >
              Bản xem trước
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              className={`pill-filter ${tab === 'history' ? 'active' : ''}`}
              onClick={() => setTab('history')}
            >
              Đã lưu trước đây
            </button>
          </div>

          <div className="stack-col">
            <SavedWeeks key={tab} tab={tab} />
            <SavedNutrition key={'nutrition-' + tab} tab={tab} />
          </div>
        </>
      )}
    </div>
  );
}
