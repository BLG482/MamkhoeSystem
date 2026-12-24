import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ChevronDown, Leaf, LogOut, Menu, Shield, User, X } from 'lucide-react';
import { signOut } from '../../api/health';
import { readCurrentUser } from '../../data/appStore';
import type { DemoUser } from '../../types';
import { AuthModal } from './AuthModal';

export function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'recommend' | 'logs' | null>(null);
  const [authMode, setAuthMode] = useState<'register' | 'login' | null>(null);
  const [user, setUser] = useState<DemoUser | null>(() => readCurrentUser());
  const headerRef = useRef<HTMLElement>(null);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    setOpenMenu(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const syncUser = () => setUser(readCurrentUser());
    window.addEventListener('mamkhoe:store', syncUser);
    return () => window.removeEventListener('mamkhoe:store', syncUser);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  return (
    <div className="app-shell">
      <header className="site-header" ref={headerRef}>
        <div className="header-inner">
          <div className="header-left">
            <Link to="/" className="brand" aria-label="Mầm Khỏe — về trang chủ">
              <span className="brand-circle">
                <Leaf size={17} strokeWidth={2.4} />
              </span>
              <span className="brand-wordmark">MẦM KHỎE</span>
            </Link>

            <nav className="desktop-nav" aria-label="Điều hướng chính">
              <div className="nav-dropdown">
                <button
                  type="button"
                  className={`nav-trigger ${openMenu === 'recommend' ? 'open' : ''}`}
                  aria-expanded={openMenu === 'recommend'}
                  onClick={() => setOpenMenu(openMenu === 'recommend' ? null : 'recommend')}
                >
                  Đề xuất <ChevronDown size={14} />
                </button>
                {openMenu === 'recommend' && (
                  <div className="dropdown-panel" role="menu">
                    <Link to="/de-xuat/dinh-duong" role="menuitem">
                      <b>Đề xuất thực đơn ngày</b>
                      <small>UC-15 · LightGBM + kiểm tra toàn ngày</small>
                    </Link>
                    <Link to="/de-xuat/tap-luyen" role="menuitem">
                      <b>Đề xuất lịch tập tuần</b>
                      <small>Lịch cá nhân hóa theo từng buổi</small>
                    </Link>
                  </div>
                )}
              </div>

              <NavLink
                to="/ke-hoach"
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
              >
                Kế hoạch
              </NavLink>

              <div className="nav-dropdown">
                <button
                  type="button"
                  className={`nav-trigger ${openMenu === 'logs' ? 'open' : ''}`}
                  aria-expanded={openMenu === 'logs'}
                  onClick={() => setOpenMenu(openMenu === 'logs' ? null : 'logs')}
                >
                  Nhật ký <ChevronDown size={14} />
                </button>
                {openMenu === 'logs' && (
                  <div className="dropdown-panel" role="menu">
                    <Link to="/nhat-ky/an-uong" role="menuitem">
                      <b>Nhật ký ăn uống</b>
                      <small>UC-30 · Ghi nhận theo/ngoài kế hoạch</small>
                    </Link>
                    <Link to="/nhat-ky/tap-luyen" role="menuitem">
                      <b>Nhật ký tập luyện</b>
                      <small>UC-35 · Ghi buổi tập, bài & từng hiệp</small>
                    </Link>
                  </div>
                )}
              </div>

              <NavLink
                to="/tien-do"
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
              >
                Tiến độ
              </NavLink>

              <NavLink
                to="/ho-so"
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
              >
                Hồ sơ
              </NavLink>

              {user?.role === 'admin' && (
                <NavLink
                  to="/quan-tri"
                  className={({ isActive }) => (isActive ? 'nav-link active admin-nav-link' : 'nav-link admin-nav-link')}
                >
                  <Shield size={14} /> Quản trị
                </NavLink>
              )}
            </nav>
          </div>

          <div className="header-right">
            {user ? (
              <div className="user-pill">
                <span className="user-badge" title={user.name}>
                  <User size={15} />
                  <span className="user-badge-name">{user.name}</span>
                  {user.role === 'admin' && <em className="role-chip">Admin</em>}
                </span>
                <button
                  type="button"
                  className="user-logout"
                  aria-label="Đăng xuất"
                  title="Đăng xuất"
                  onClick={() => signOut()}
                >
                  <LogOut size={15} />
                </button>
              </div>
            ) : (
              <div className="auth-actions">
                <button
                  type="button"
                  className="btn-pill btn-teal"
                  onClick={() => setAuthMode('register')}
                >
                  ĐĂNG KÝ
                </button>
                <button
                  type="button"
                  className="btn-pill btn-outline"
                  onClick={() => setAuthMode('login')}
                >
                  ĐĂNG NHẬP
                </button>
              </div>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="mobile-drawer">
            <Link to="/de-xuat/dinh-duong">Đề xuất thực đơn ngày</Link>
            <Link to="/de-xuat/tap-luyen">Đề xuất lịch tập tuần</Link>
            <Link to="/ke-hoach">Kế hoạch của tôi</Link>
            <Link to="/nhat-ky/an-uong">Nhật ký ăn uống</Link>
            <Link to="/nhat-ky/tap-luyen">Nhật ký tập luyện</Link>
            <Link to="/tien-do">Tiến độ & Số đo</Link>
            <Link to="/ho-so">Hồ sơ & Mục tiêu</Link>
            {user?.role === 'admin' && <Link to="/quan-tri">Quản trị hệ thống</Link>}
            {!user ? (
              <div className="mobile-drawer-auth">
                <button
                  type="button"
                  className="btn-pill btn-teal"
                  onClick={() => {
                    setMobileOpen(false);
                    setAuthMode('register');
                  }}
                >
                  ĐĂNG KÝ
                </button>
                <button
                  type="button"
                  className="btn-pill btn-outline"
                  onClick={() => {
                    setMobileOpen(false);
                    setAuthMode('login');
                  }}
                >
                  ĐĂNG NHẬP
                </button>
              </div>
            ) : (
              <button type="button" className="mobile-logout" onClick={() => signOut()}>
                Đăng xuất ({user.name})
              </button>
            )}
          </div>
        )}
      </header>

      <main>
        <Outlet key={user?.id || 'guest'} context={{ login: () => setAuthMode('login') }} />
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <Link to="/" className="brand footer-brand">
            <span className="brand-circle light">
              <Leaf size={16} strokeWidth={2.4} />
            </span>
            <span className="brand-wordmark">MẦM KHỎE</span>
          </Link>

          <div className="footer-links">
            <Link to="/ho-so">Hồ sơ & Mục tiêu</Link>
            <Link to="/de-xuat/dinh-duong">Đề xuất dinh dưỡng</Link>
            <Link to="/de-xuat/tap-luyen">Đề xuất bài tập</Link>
            <Link to="/ke-hoach">Kế hoạch</Link>
            <Link to="/tien-do">Tiến độ</Link>
          </div>

          <p className="footer-disclaimer">
            Không chẩn đoán bệnh hay thay thế tư vấn chuyên môn. Bản đề xuất và việc áp dụng kế hoạch không tự tạo nhật ký đã ăn/đã tập.
          </p>
          <span className="footer-copy">© 2026 Mầm Khỏe · Hệ thống thông minh PTIT</span>
        </div>
      </footer>

      <AuthModal key={authMode || "closed"} mode={authMode} onChangeMode={setAuthMode} onClose={() => setAuthMode(null)} />
    </div>
  );
}
