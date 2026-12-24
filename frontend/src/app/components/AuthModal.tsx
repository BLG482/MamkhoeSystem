import { useEffect, useState, type FormEvent } from 'react';
import { Leaf, X } from 'lucide-react';
import { api, signIn } from '../../api/health';

type AuthModalProps = {
  mode: 'register' | 'login' | null;
  onChangeMode: (mode: 'register' | 'login') => void;
  onClose: () => void;
};

export function AuthModal({ mode, onChangeMode, onClose }: AuthModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [verification, setVerification] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
  }, [mode]);

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onClose]);

  if (!mode) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        if (!verification) {
          const data = await api<{verification_demo_code: string}>('/auth/register', 'POST',
            {display_name: name.trim(), email: email.trim(), password});
          setVerification(data.verification_demo_code);
          return;
        }
        await api('/auth/verify-email','POST',{email:email.trim(),code});
      }
      await signIn(email.trim(), password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div className="modal-card auth-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" aria-label="Đóng cửa sổ tài khoản" onClick={onClose}>
          <X size={18} />
        </button>

        <div className="auth-brand">
          <span className="brand-circle">
            <Leaf size={17} strokeWidth={2.4} />
          </span>
          <span>MẦM KHỎE</span>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => onChangeMode('register')}
          >
            Đăng ký
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => onChangeMode('login')}
          >
            Đăng nhập
          </button>
        </div>

        <h2 id="auth-modal-title">
          {mode === 'register' ? 'Tạo tài khoản cá nhân' : 'Đăng nhập hệ thống'}
        </h2>
        <p className="auth-subtitle">
          Quản lý hồ sơ, yêu cầu đề xuất LightGBM, phiên bản kế hoạch và nhật ký thực tế.
        </p>

        {error && (
          <div className="form-errors" role="alert">
            <p>{error}</p>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <label>
              Tên hiển thị
              <input required readOnly={!!verification}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Gia Bảo"
              />
            </label>
          )}
          <label>
            Email (được chuẩn hóa trước khi lưu)
            <input required readOnly={!!verification}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@ptit.edu.vn"
            />
          </label>
          <label>
            Mật khẩu
            <input required readOnly={!!verification}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
            />
          </label>

          {verification && <label>Mã xác minh thử nghiệm · {verification}
            <input value={code} onChange={e => setCode(e.target.value)} required maxLength={6} />
          </label>}
          <button type="submit" disabled={busy} className="btn-pill btn-teal auth-submit">
            {busy ? 'Đang xử lý…' : verification ? 'Xác minh và đăng nhập' : mode === 'register' ? 'Đăng ký' : 'Đăng nhập'}
          </button>
        </form>
      </div>
    </div>
  );
}
