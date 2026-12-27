import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Leaf,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { api, session, signIn } from '../../api/health';

type AuthPageProps = {
  mode: 'login' | 'register';
};

type RegisterResponse = {
  email_sent?: boolean;
  delivery_mode?: 'smtp' | 'demo';
  verification_demo_code?: string | null;
  message?: string;
};

function safeRedirect(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return null;
  if (raw.startsWith('/dang-nhap') || raw.startsWith('/dang-ky')) return '/';
  return raw;
}

function resolvePostLoginDest(role: string | undefined, redirectTarget: string | null): string {
  if (role === 'admin') {
    return redirectTarget && redirectTarget.startsWith('/quan-tri') ? redirectTarget : '/quan-tri';
  }
  return redirectTarget || '/';
}

export function AuthPage({ mode }: AuthPageProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirectTarget = safeRedirect(params.get('redirect'));
  const redirectQuery = redirectTarget ? `?redirect=${encodeURIComponent(redirectTarget)}` : '';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [demoCode, setDemoCode] = useState('');
  const [infoNotice, setInfoNotice] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    setInfoNotice('');
    setAwaitingCode(false);
    setEmailSent(false);
    setDemoCode('');
    setCode('');
    setShowPassword(false);
  }, [mode]);

  const current = session();
  if (current?.token) {
    return <Navigate to={resolvePostLoginDest(current.user.role, redirectTarget)} replace />;
  }

  const isRegister = mode === 'register';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setInfoNotice('');
    setBusy(true);
    try {
      if (isRegister) {
        if (!awaitingCode) {
          const data = await api<RegisterResponse>('/auth/register', 'POST', {
            display_name: name.trim(),
            email: email.trim(),
            password,
          });
          setAwaitingCode(true);
          setEmailSent(Boolean(data.email_sent));
          setDemoCode(data.verification_demo_code || '');
          setInfoNotice(
            data.message ||
              (data.email_sent
                ? `Đã gửi mã xác minh đến ${email.trim()}. Vui lòng kiểm tra hộp thư Gmail.`
                : 'Vui lòng nhập mã xác minh để hoàn tất đăng ký.'),
          );
          return;
        }
        await api('/auth/verify-email', 'POST', { email: email.trim(), code: code.trim() });
      }
      await signIn(email.trim(), password);
      const nextSession = session();
      navigate(resolvePostLoginDest(nextSession?.user.role, redirectTarget), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xác thực tài khoản.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (resending || !email.trim()) return;
    setError('');
    setInfoNotice('');
    setResending(true);
    try {
      const data = await api<RegisterResponse>('/auth/resend-verification', 'POST', {
        email: email.trim(),
      });
      setEmailSent(Boolean(data.email_sent));
      setDemoCode(data.verification_demo_code || '');
      setInfoNotice(
        data.message ||
          (data.email_sent
            ? `Đã gửi lại mã xác minh mới đến ${email.trim()}.`
            : 'Đã tạo mã xác minh mới.'),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi lại mã xác minh.');
    } finally {
      setResending(false);
    }
  };

  const visualImage = isRegister
    ? '/images/meal-chicken-whitebean-salad.jpg'
    : '/images/hero-banner.jpg';

  return (
    <div className="auth-split-page">
      <aside className="auth-visual-panel" aria-label="Giới thiệu Mầm Khỏe">
        <img src={visualImage} alt="" className="auth-visual-img" />
        <div className="auth-visual-scrim" aria-hidden="true" />

        <div className="auth-visual-content">
          <Link to="/" className="auth-visual-brand">
            <span className="brand-circle light">
              <Leaf size={17} strokeWidth={2.3} />
            </span>
            <span>Mầm Khỏe</span>
          </Link>

          <div className="auth-visual-copy">
            <span className="auth-visual-kicker">
              <Sparkles size={14} /> Dinh dưỡng &amp; tập luyện cá nhân hóa
            </span>
            <h1>
              {isRegister
                ? 'Bắt đầu hành trình sống khỏe bền vững.'
                : 'Chào mừng trở lại với kế hoạch của bạn.'}
            </h1>
            <p>
              {isRegister
                ? 'Lưu hồ sơ thể trạng, nhận thực đơn cân đối mỗi ngày và lịch tập vừa sức theo đúng dụng cụ bạn có.'
                : 'Tiếp tục theo dõi bữa ăn, buổi tập, cân nặng và những điều chỉnh thông minh dành riêng cho cơ thể bạn.'}
            </p>

            <ul className="auth-feature-list">
              <li>
                <CheckCircle2 size={17} />
                <span>Thực đơn cân đối năng lượng, rõ từng gram nguyên liệu</span>
              </li>
              <li>
                <CheckCircle2 size={17} />
                <span>Lịch tập tuần linh hoạt, đổi bài dễ dàng theo dụng cụ</span>
              </li>
              <li>
                <ShieldCheck size={17} />
                <span>Tách bạch bản xem trước, kế hoạch áp dụng và nhật ký thực tế</span>
              </li>
            </ul>
          </div>

          <small className="auth-visual-foot">© 2026 Mầm Khỏe — Hỗ trợ người trưởng thành khỏe mạnh</small>
        </div>
      </aside>

      <main className="auth-form-panel">
        <div className="auth-form-shell">
          <Link to="/" className="auth-back-link">
            <ArrowLeft size={16} /> Quay về trang chủ
          </Link>

          <div className="auth-mobile-brand">
            <span className="brand-circle">
              <Leaf size={16} strokeWidth={2.3} />
            </span>
            <span>Mầm Khỏe</span>
          </div>

          <div className="auth-switch-tabs" role="tablist" aria-label="Chuyển đổi đăng nhập hoặc đăng ký">
            <Link
              to={`/dang-nhap${redirectQuery}`}
              role="tab"
              aria-selected={!isRegister}
              className={!isRegister ? 'active' : ''}
            >
              Đăng nhập
            </Link>
            <Link
              to={`/dang-ky${redirectQuery}`}
              role="tab"
              aria-selected={isRegister}
              className={isRegister ? 'active' : ''}
            >
              Đăng ký
            </Link>
          </div>

          <header className="auth-form-head">
            <h2>{isRegister ? 'Tạo tài khoản mới' : 'Đăng nhập tài khoản'}</h2>
            <p>
              {isRegister
                ? 'Sau khi đăng ký, hệ thống sẽ gửi mã xác minh 6 ký tự tới Gmail của bạn.'
                : 'Nhập email và mật khẩu để truy cập hồ sơ, kế hoạch và nhật ký đã lưu.'}
            </p>
          </header>

          {infoNotice && (
            <div className="auth-info-box" role="status">
              <CheckCircle2 size={16} />
              <span>{infoNotice}</span>
            </div>
          )}

          {error && (
            <div className="form-errors auth-error-box" role="alert">
              <p>{error}</p>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            {isRegister && (
              <label className="auth-field">
                <span>Tên hiển thị</span>
                <div className="auth-input-wrap">
                  <User size={17} />
                  <input
                    required
                    readOnly={awaitingCode}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ví dụ: Gia Bảo"
                    autoComplete="name"
                  />
                </div>
              </label>
            )}

            <label className="auth-field">
              <span>Email</span>
              <div className="auth-input-wrap">
                <Mail size={17} />
                <input
                  required
                  readOnly={awaitingCode}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@gmail.com"
                  autoComplete="email"
                />
              </div>
            </label>

            <label className="auth-field">
              <span>Mật khẩu</span>
              <div className="auth-input-wrap">
                <Lock size={17} />
                <input
                  required
                  readOnly={awaitingCode}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  minLength={6}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {awaitingCode && (
              <div className="auth-verify-block">
                <label className="auth-field">
                  <span>
                    Mã xác minh 6 ký tự
                    {!emailSent && demoCode ? (
                      <>
                        {' '}
                        (chế độ thử nghiệm: <b>{demoCode}</b>)
                      </>
                    ) : null}
                  </span>
                  <div className="auth-input-wrap">
                    <ShieldCheck size={17} />
                    <input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      required
                      maxLength={6}
                      placeholder="Nhập mã 6 ký tự từ Gmail"
                      autoFocus
                    />
                  </div>
                </label>
                <div className="auth-resend-row">
                  <small>Chưa nhận được email? Kiểm tra thư mục Spam hoặc</small>
                  <button
                    type="button"
                    className="auth-resend-btn"
                    disabled={resending}
                    onClick={() => void handleResend()}
                  >
                    <RefreshCw size={13} className={resending ? 'spin' : ''} />
                    {resending ? 'Đang gửi…' : 'Gửi lại mã'}
                  </button>
                </div>
              </div>
            )}

            <button type="submit" disabled={busy} className="btn-pill btn-forest auth-submit-lg">
              {busy
                ? 'Đang xử lý...'
                : awaitingCode
                ? 'Xác minh & đăng nhập'
                : isRegister
                ? 'Đăng ký & gửi mã Gmail'
                : 'Đăng nhập'}
            </button>
          </form>

          <p className="auth-switch-hint">
            {isRegister ? (
              <>
                Đã có tài khoản?{' '}
                <Link to={`/dang-nhap${redirectQuery}`}>Đăng nhập ngay</Link>
              </>
            ) : (
              <>
                Chưa có tài khoản?{' '}
                <Link to={`/dang-ky${redirectQuery}`}>Tạo tài khoản miễn phí</Link>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
