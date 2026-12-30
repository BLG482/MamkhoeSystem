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

type ForgotResponse = {
  sent?: boolean;
  email_sent?: boolean;
  delivery_mode?: 'smtp' | 'demo';
  reset_demo_code?: string | null;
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

  // Forgot / Reset Password flow
  const [forgotMode, setForgotMode] = useState<false | 'request' | 'confirm'>(false);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    setError('');
    setInfoNotice('');
    setAwaitingCode(false);
    setEmailSent(false);
    setDemoCode('');
    setCode('');
    setShowPassword(false);
    setForgotMode(false);
    setResetCode('');
    setNewPassword('');
    setConfirmPassword('');
  }, [mode]);

  const current = session();
  if (current?.token) {
    return <Navigate to={resolvePostLoginDest(current.user.role, redirectTarget)} replace />;
  }

  const isRegister = mode === 'register';

  const handleForgotRequest = async (isResend = false) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Vui lòng nhập email tài khoản của bạn.');
      return;
    }
    setError('');
    setInfoNotice('');
    if (isResend) setResending(true);
    else setBusy(true);
    try {
      const data = await api<ForgotResponse>('/auth/forgot-password', 'POST', {
        email: cleanEmail,
      });
      setForgotMode('confirm');
      setEmailSent(Boolean(data.email_sent));
      setDemoCode(data.reset_demo_code || '');
      setInfoNotice(
        data.email_sent
          ? `Đã gửi mã khôi phục 6 ký tự đến ${cleanEmail}. Vui lòng kiểm tra hộp thư Gmail.`
          : 'Đã tạo yêu cầu khôi phục. Nếu email tồn tại trong hệ thống, hãy nhập mã khôi phục 6 ký tự.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu khôi phục mật khẩu.');
    } finally {
      setBusy(false);
      setResending(false);
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setInfoNotice('');
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/reset-password', 'POST', {
        email: email.trim(),
        code: resetCode.trim(),
        new_password: newPassword,
      });
      setForgotMode(false);
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmPassword('');
      setDemoCode('');
      setEmailSent(false);
      setInfoNotice('Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    if (forgotMode === 'request') {
      e.preventDefault();
      if (!busy) await handleForgotRequest(false);
      return;
    }
    if (forgotMode === 'confirm') {
      await handleResetSubmit(e);
      return;
    }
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
            <h2>
              {forgotMode === 'request'
                ? 'Khôi phục mật khẩu'
                : forgotMode === 'confirm'
                ? 'Đặt mật khẩu mới'
                : isRegister
                ? 'Tạo tài khoản mới'
                : 'Đăng nhập tài khoản'}
            </h2>
            <p>
              {forgotMode === 'request'
                ? 'Nhập email đã đăng ký để nhận mã khôi phục 6 ký tự qua Gmail.'
                : forgotMode === 'confirm'
                ? 'Nhập mã khôi phục đã nhận và thiết lập mật khẩu mới cho tài khoản của bạn.'
                : isRegister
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
            {isRegister && !forgotMode && (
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
                  readOnly={awaitingCode || forgotMode === 'confirm'}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@gmail.com"
                  autoComplete="email"
                />
              </div>
            </label>

            {!forgotMode && (
              <label className="auth-field">
                <div className="auth-field-head">
                  <span>Mật khẩu</span>
                  {!isRegister && (
                    <button
                      type="button"
                      className="auth-forgot-link"
                      onClick={() => {
                        setError('');
                        setInfoNotice('');
                        setDemoCode('');
                        setForgotMode('request');
                      }}
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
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
            )}

            {forgotMode === 'confirm' && (
              <>
                <div className="auth-verify-block">
                  <label className="auth-field">
                    <span>
                      Mã khôi phục 6 ký tự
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
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        required
                        maxLength={6}
                        placeholder="Nhập mã 6 ký tự"
                        autoFocus
                      />
                    </div>
                  </label>
                  <div className="auth-resend-row">
                    <small>Chưa nhận được mã?</small>
                    <button
                      type="button"
                      className="auth-resend-btn"
                      disabled={resending}
                      onClick={() => void handleForgotRequest(true)}
                    >
                      <RefreshCw size={13} className={resending ? 'spin' : ''} />
                      {resending ? 'Đang gửi…' : 'Gửi lại mã'}
                    </button>
                  </div>
                </div>

                <label className="auth-field">
                  <span>Mật khẩu mới</span>
                  <div className="auth-input-wrap">
                    <Lock size={17} />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      minLength={6}
                      autoComplete="new-password"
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

                <label className="auth-field">
                  <span>Xác nhận mật khẩu mới</span>
                  <div className="auth-input-wrap">
                    <Lock size={17} />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      minLength={6}
                      autoComplete="new-password"
                    />
                  </div>
                </label>
              </>
            )}

            {awaitingCode && !forgotMode && (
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
                : forgotMode === 'request'
                ? 'Gửi mã khôi phục'
                : forgotMode === 'confirm'
                ? 'Xác nhận đặt lại mật khẩu'
                : awaitingCode
                ? 'Xác minh & đăng nhập'
                : isRegister
                ? 'Đăng ký & gửi mã Gmail'
                : 'Đăng nhập'}
            </button>
          </form>

          {forgotMode ? (
            <p className="auth-switch-hint">
              <button
                type="button"
                className="auth-forgot-link"
                onClick={() => {
                  setForgotMode(false);
                  setError('');
                  setInfoNotice('');
                  setDemoCode('');
                }}
              >
                ← Quay lại đăng nhập
              </button>
            </p>
          ) : (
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
          )}
        </div>
      </main>
    </div>
  );
}
