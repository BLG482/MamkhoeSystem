import { Link, useOutletContext, useSearchParams } from 'react-router';
import { ClipboardList, ShoppingBag } from 'lucide-react';
import { session } from '../../api/health';
import { SavedWeeks } from '../components/WorkoutWeek';
import { SavedNutrition } from '../components/SavedNutrition';
import { SmartGroceryList } from '../components/SmartGroceryList';

type PlanTab = 'applied' | 'preview' | 'history' | 'grocery';

export function MyPlans() {
  const { login } = useOutletContext<{ login: () => void }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const tab: PlanTab =
    initialTab === 'preview' || initialTab === 'history' || initialTab === 'grocery'
      ? initialTab
      : 'applied';
  const setTab = (next: PlanTab) => {
    if (next === 'applied') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: next }, { replace: true });
    }
  };
  const authenticated = Boolean(session()?.token);

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Kế hoạch dinh dưỡng và lịch tập</h1>
          <p>
            Quản lý riêng các bản xem trước, kế hoạch đang áp dụng, danh sách đi chợ thông minh và lịch sử kế hoạch đã lưu.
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
              aria-selected={tab === 'grocery'}
              className={`pill-filter pill-filter-icon ${tab === 'grocery' ? 'active' : ''}`}
              onClick={() => setTab('grocery')}
            >
              <ShoppingBag size={14} /> Danh sách đi chợ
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

          {tab === 'grocery' ? (
            <SmartGroceryList />
          ) : (
            <div className="stack-col">
              {tab === 'applied' && (
                <div className="grocery-launch-banner">
                  <div className="grocery-launch-copy">
                    <span className="grocery-launch-icon">
                      <ShoppingBag size={18} />
                    </span>
                    <div>
                      <b>Cần chuẩn bị nguyên liệu cho thực đơn đang áp dụng?</b>
                      <small>
                        Tự gom món trùng, phân theo quầy hàng, nhân 1 / 3 / 7 ngày và sao chép gửi Zalo.
                      </small>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-pill btn-forest btn-sm"
                    onClick={() => setTab('grocery')}
                  >
                    Mở danh sách đi chợ
                  </button>
                </div>
              )}
              <SavedWeeks key={tab} tab={tab} />
              <SavedNutrition key={'nutrition-' + tab} tab={tab} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
