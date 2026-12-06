import axiosClient from '../api/axiosClient';

export interface PaymentDto {
  id: number;
  orderId: number;
  amount: number;
  method: string;    // CASH | SEPAY
  status: string;   // PENDING | PAID | FAILED
  qrUrl: string | null;
  createdAt: string;
}

const paymentService = {
  /** Khởi tạo thanh toán (tạo Payment record và trả về QR URL nếu là SEPAY) */
  initiatePayment: async (orderId: number, method: 'CASH' | 'SEPAY'): Promise<PaymentDto> => {
    const response = await axiosClient.post(`/payments/initiate?orderId=${orderId}&method=${method}`);
    return response.data;
  },

  /** Lấy trạng thái payment mới nhất theo orderId (dùng cho polling) */
  getPaymentStatus: async (orderId: number): Promise<PaymentDto> => {
    const response = await axiosClient.get(`/payments/status/${orderId}`);
    return response.data;
  },

};

export default paymentService;
