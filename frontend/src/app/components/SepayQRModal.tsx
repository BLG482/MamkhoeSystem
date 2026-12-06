import { useState, useEffect, useRef, useCallback } from "react";
import { X, CheckCircle, Clock, QrCode, RefreshCw, AlertCircle } from "lucide-react";
import paymentService from "../../services/paymentService";

interface SepayQRModalProps {
  orderId: number;
  amount: number;
  onSuccess: () => void;
  onClose: () => void;
}

const POLL_INTERVAL_MS = 3000;  // poll mỗi 3 giây
const COUNTDOWN_SECONDS = 300;  // 5 phút

type ModalStatus = "loading" | "qr" | "success" | "failed" | "expired";

export function SepayQRModal({ orderId, amount, onSuccess, onClose }: SepayQRModalProps) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<ModalStatus>("loading");
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [qrError, setQrError] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (countdownRef.current) clearInterval(countdownRef.current);
  };

  // Khởi tạo thanh toán SePay và lấy QR URL
  const initiatePayment = useCallback(async () => {
    clearTimers();
    setStatus("loading");
    setQrError(false);
    setSecondsLeft(COUNTDOWN_SECONDS);

    try {
      const payment = await paymentService.initiatePayment(orderId, "SEPAY");

      if (payment.status === "PAID") {
        setStatus("success");
        setTimeout(onSuccess, 1500);
        return;
      }

      if (!payment.qrUrl) {
        setStatus("failed");
        return;
      }

      setQrUrl(payment.qrUrl);
      setStatus("qr");
    } catch (err) {
      console.error("Lỗi khởi tạo thanh toán SePay:", err);
      setStatus("failed");
    }
  }, [orderId, onSuccess]);

  // Poll trạng thái thanh toán
  const pollPaymentStatus = useCallback(async () => {
    try {
      const payment = await paymentService.getPaymentStatus(orderId);
      if (payment.status === "PAID") {
        clearTimers();
        setStatus("success");
        setTimeout(onSuccess, 2000);
      }
    } catch {
      // Bỏ qua lỗi poll, thử lại sau
    }
  }, [orderId, onSuccess]);

  // Mount: khởi tạo
  useEffect(() => {
    initiatePayment();
    return clearTimers;
  }, [initiatePayment]);

  // Bắt đầu polling + đếm ngược khi đang hiển thị QR
  useEffect(() => {
    if (status !== "qr") return;

    pollRef.current = setInterval(pollPaymentStatus, POLL_INTERVAL_MS);
    countdownRef.current = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          clearTimers();
          setStatus("expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return clearTimers;
  }, [status, pollPaymentStatus]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const progressPercent = ((COUNTDOWN_SECONDS - secondsLeft) / COUNTDOWN_SECONDS) * 100;
  const isExpiringSoon = secondsLeft <= 30;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.75)", backdropFilter: "blur(8px)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
        style={{ animation: "qrSlideUp 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)" }}
      >
        <style>{`
          @keyframes qrSlideUp {
            from { opacity: 0; transform: translateY(24px) scale(0.96); }
            to   { opacity: 1; transform: translateY(0) scale(1); }
          }
          @keyframes qrPulse {
            0%, 100% { opacity: 1; }
            50%       { opacity: 0.4; }
          }
          .qr-pulse { animation: qrPulse 2s ease-in-out infinite; }
        `}</style>

        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-[#f1f5f9]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0ea5e9] to-[#06b6d4] flex items-center justify-center shadow-lg">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-[#0f172a]">Thanh toán QR SePay</p>
              <p className="text-xs text-[#64748b]">Đơn hàng #{orderId}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#f1f5f9] text-[#94a3b8] hover:text-[#0f172a] transition-all"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="p-6">

          {/* ───── LOADING ───── */}
          {status === "loading" && (
            <div className="flex flex-col items-center py-14 gap-5">
              <div className="w-14 h-14 rounded-full border-4 border-[#e0f2fe] border-t-[#0ea5e9] animate-spin" />
              <p className="text-[#64748b] font-medium">Đang tạo mã QR thanh toán...</p>
            </div>
          )}

          {/* ───── QR CODE ───── */}
          {status === "qr" && qrUrl && (
            <div className="flex flex-col items-center gap-5">
              {/* Số tiền */}
              <div className="text-center">
                <p className="text-[#64748b] text-sm mb-1">Số tiền cần thanh toán</p>
                <p className="text-4xl font-extrabold text-[#0ea5e9] tracking-tight">
                  {amount.toLocaleString("vi-VN")}đ
                </p>
              </div>

              {/* QR Image + ring glow */}
              <div
                className="relative p-3 rounded-2xl bg-white"
                style={{ boxShadow: "0 0 0 4px #e0f2fe, 0 8px 40px rgba(14,165,233,0.18)" }}
              >
                {qrError ? (
                  <div className="w-56 h-56 flex flex-col items-center justify-center gap-3 text-[#94a3b8]">
                    <AlertCircle className="w-10 h-10 text-[#ef4444]" />
                    <p className="text-sm text-center text-[#64748b]">
                      Không tải được mã QR.<br />Vui lòng thử lại.
                    </p>
                  </div>
                ) : (
                  <img
                    src={qrUrl}
                    alt="QR Code SePay"
                    className="w-56 h-56 object-contain rounded-xl"
                    onError={() => setQrError(true)}
                  />
                )}
              </div>

              {/* Countdown bar */}
              <div className="w-full">
                <div className="flex justify-between text-xs text-[#94a3b8] mb-2">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Hết hạn sau
                  </span>
                  <span className={`font-bold tabular-nums text-sm ${isExpiringSoon ? "text-[#ef4444]" : "text-[#0f172a]"}`}>
                    {formatTime(secondsLeft)}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-[#f1f5f9] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-1000"
                    style={{
                      width: `${progressPercent}%`,
                      background: isExpiringSoon
                        ? "linear-gradient(90deg,#ef4444,#f87171)"
                        : "linear-gradient(90deg,#0ea5e9,#06b6d4)",
                    }}
                  />
                </div>
              </div>

              {/* Hướng dẫn */}
              <div className="w-full bg-[#f0f9ff] border border-[#bae6fd] rounded-2xl p-4">
                <p className="font-semibold text-[#0ea5e9] text-sm mb-3">Hướng dẫn thanh toán</p>
                <div className="space-y-2">
                  {[
                    "Mở app ngân hàng hoặc ví điện tử",
                    "Chọn chức năng Quét QR",
                    `Quét mã QR và nhập đúng số tiền: ${amount.toLocaleString("vi-VN")}đ`,
                    "Xác nhận – hệ thống tự cập nhật trạng thái",
                  ].map((step, i) => (
                    <div key={i} className="flex items-start gap-2.5 text-[#475569] text-xs">
                      <span className="w-5 h-5 rounded-full bg-[#0ea5e9] text-white text-[10px] font-bold flex-shrink-0 flex items-center justify-center mt-0.5">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Đang chờ indicator */}
              <p className="text-xs text-[#94a3b8] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#10b981] qr-pulse" />
                Đang chờ xác nhận thanh toán từ ngân hàng...
              </p>

            </div>
          )}

          {/* ───── SUCCESS ───── */}
          {status === "success" && (
            <div className="flex flex-col items-center py-12 gap-5">
              <div
                className="w-24 h-24 rounded-full bg-[#ecfdf5] flex items-center justify-center"
                style={{ boxShadow: "0 0 40px rgba(16,185,129,0.35)", border: "4px solid #a7f3d0" }}
              >
                <CheckCircle className="w-12 h-12 text-[#10b981]" />
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-[#0f172a] mb-1">Thanh toán thành công!</p>
                <p className="text-[#64748b]">Đơn hàng #{orderId} đã được xác nhận.</p>
              </div>
              <div className="bg-[#ecfdf5] px-8 py-4 rounded-2xl border border-[#a7f3d0]">
                <p className="text-[#10b981] font-extrabold text-2xl">{amount.toLocaleString("vi-VN")}đ</p>
              </div>
            </div>
          )}

          {/* ───── EXPIRED ───── */}
          {status === "expired" && (
            <div className="flex flex-col items-center py-12 gap-5">
              <div className="w-24 h-24 rounded-full bg-[#fff7ed] flex items-center justify-center border-4 border-[#fed7aa]">
                <Clock className="w-12 h-12 text-[#f59e0b]" />
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-[#0f172a] mb-1">Hết thời gian</p>
                <p className="text-[#64748b]">Mã QR đã hết hạn sau 5 phút.</p>
              </div>
              <button
                onClick={initiatePayment}
                className="flex items-center gap-2 px-8 py-3 rounded-2xl font-semibold text-white transition-all active:scale-95"
                style={{ background: "linear-gradient(135deg,#0ea5e9,#06b6d4)", boxShadow: "0 4px 20px rgba(14,165,233,0.4)" }}
              >
                <RefreshCw className="w-4 h-4" /> Tạo lại mã QR
              </button>
            </div>
          )}

          {/* ───── FAILED ───── */}
          {status === "failed" && (
            <div className="flex flex-col items-center py-12 gap-5">
              <div className="w-24 h-24 rounded-full bg-[#fef2f2] flex items-center justify-center border-4 border-[#fecaca]">
                <AlertCircle className="w-12 h-12 text-[#ef4444]" />
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-[#0f172a] mb-1">Có lỗi xảy ra</p>
                <p className="text-[#64748b]">Không thể tạo mã QR. Vui lòng thử lại.</p>
              </div>
              <button
                onClick={initiatePayment}
                className="flex items-center gap-2 px-8 py-3 rounded-2xl font-semibold text-white transition-all active:scale-95"
                style={{ background: "linear-gradient(135deg,#0ea5e9,#06b6d4)", boxShadow: "0 4px 20px rgba(14,165,233,0.4)" }}
              >
                <RefreshCw className="w-4 h-4" /> Thử lại
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
