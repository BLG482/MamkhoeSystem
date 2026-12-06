import { useEffect, useState, type FormEvent } from 'react';
import { Leaf, Shield, User, X } from 'lucide-react';
import { loginOrRegisterDemoUser } from '../../data/appStore';

type AuthModalProps = {
  mode: 'register' | 'login' | null;
  onChangeMode: (mode: 'register' | 'login') => void;
  onClose: () => void;
};

export function AuthModal({ mode, onChangeMode, onClose }: AuthModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError('Vui lòng nhập tên hiển thị của bạn.');
      return;
    }
    try {
      loginOrRegisterDemoUser({
        name: name.trim() || (role === 'admin' ? 'Quản trị viên' : email.split('@')[0]),
        email,
        role,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập.');
    }
  };

  const quickAdmin = () => {
    loginOrRegisterDemoUser({
      name: 'Quản trị viên hệ thống',
      email: 'admin@mamkhoe.vn',
      role: 'admin',
    });
    onClose();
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
            Đăng ký (UC-01)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => onChangeMode('login')}
          >
            Đăng nhập (UC-02)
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
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Gia Bảo"
              />
            </label>
          )}
          <label>
            Email (được chuẩn hóa trước khi lưu)
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@ptit.edu.vn"
            />
          </label>
          <label>
            Mật khẩu
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
            />
          </label>

          <div className="role-toggle-row">
            <span>Vai trò phiên (Demo):</span>
            <div className="role-toggle-pills">
              <button
                type="button"
                className={role === 'user' ? 'active' : ''}
                onClick={() => setRole('user')}
              >
                <User size={13} /> Người dùng
              </button>
              <button
                type="button"
                className={role === 'admin' ? 'active' : ''}
                onClick={() => setRole('admin')}
              >
                <Shield size={13} /> Quản trị viên
              </button>
            </div>
          </div>

          <button type="submit" className="btn-pill btn-teal auth-submit">
            {mode === 'register' ? 'ĐĂNG KÝ & XÁC MINH EMAIL' : 'ĐĂNG NHẬP'}
          </button>
        </form>

        <button type="button" className="admin-quick-btn" onClick={quickAdmin}>
          <Shield size={14} /> Dùng nhanh tài khoản Quản trị viên (Demo UC-51–55)
        </button>
      </div>
    </div>
  );
}
