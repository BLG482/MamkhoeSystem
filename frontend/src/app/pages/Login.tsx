import { useState } from "react";
import { useNavigate } from "react-router";
import { Lock, Mail, ArrowRight, Loader2 } from "lucide-react";
import authService from "../../services/authService";
import { isEmployeeRole } from "../../utils/roleUtils";

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      const res = await authService.login({ email, password });
      const role = res.user?.role;
      if (isEmployeeRole(role)) {
        navigate("/pos");
      } else {
        // ROLE_ADMIN và ROLE_STORE_ADMIN đều vào Dashboard
        navigate("/");
      }
    } catch (err: any) {
      console.error("Lỗi đăng nhập:", err);
      const message = err.response?.data?.message || "Email hoặc mật khẩu không chính xác.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background decoration - Light Blue Theme */}
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-[#0ea5e9]/20 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-[#bae6fd]/40 blur-[120px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="bg-white/90 backdrop-blur-xl border border-white/50 rounded-2xl p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-[#f0f9ff] rounded-2xl border border-[#e0f2fe] flex items-center justify-center mx-auto mb-4 shadow-sm">
              <Lock className="w-8 h-8 text-[#0ea5e9]" />
            </div>
            <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Hệ Thống Quản Lý</h1>
            <p className="text-[#64748b]">Đăng nhập để tiếp tục</p>
          </div>

          {error && (
            <div className="bg-[#fef2f2] border border-[#fca5a5] text-[#ef4444] px-4 py-3 rounded-lg mb-6 text-sm text-center font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#475569] ml-1">Email</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Mail className="w-5 h-5 text-[#94a3b8]" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-3 pl-11 pr-4 text-[#0f172a] placeholder-[#94a3b8] transition-all outline-none"
                  placeholder="admin@example.com"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between ml-1">
                <label className="text-sm font-semibold text-[#475569]">Mật khẩu</label>
                <a href="#" className="text-xs font-medium text-[#0ea5e9] hover:text-[#0284c7] transition-colors">Quên mật khẩu?</a>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Lock className="w-5 h-5 text-[#94a3b8]" />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-3 pl-11 pr-4 text-[#0f172a] placeholder-[#94a3b8] transition-all outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full relative group overflow-hidden bg-[#0ea5e9] hover:bg-[#0284c7] text-white rounded-xl py-3.5 px-4 font-semibold transition-all duration-300 disabled:opacity-70 disabled:cursor-not-allowed mt-4 shadow-md hover:shadow-lg"
            >
              <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]" />
              <div className="flex items-center justify-center gap-2">
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Đang đăng nhập...</span>
                  </>
                ) : (
                  <>
                    <span>Đăng Nhập</span>
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </div>
            </button>
          </form>

        </div>
      </div>
    </div>
  );
}
