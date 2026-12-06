import axiosClient from '../api/axiosClient';

const customerService = {
  // Lấy danh sách khách hàng
  getAllCustomers: async (name?: string, tier?: string) => {
    const params = new URLSearchParams();
    if (name) params.append('name', name);
    if (tier) params.append('tier', tier);
    
    const response = await axiosClient.get(`/customers?${params.toString()}`);
    return response.data;
  },

  // Lấy chi tiết khách hàng
  getCustomerById: async (id: number) => {
    const response = await axiosClient.get(`/customers/${id}`);
    return response.data;
  },

  // Thêm mới khách hàng
  createCustomer: async (data: any) => {
    const response = await axiosClient.post('/customers', data);
    return response.data;
  },

  // Cập nhật khách hàng
  updateCustomer: async (id: number, data: any) => {
    const response = await axiosClient.put(`/customers/${id}`, data);
    return response.data;
  },

  // Thay đổi trạng thái khách hàng (khóa/mở khóa)
  toggleCustomerStatus: async (id: number) => {
    const response = await axiosClient.patch(`/customers/${id}/toggle-status`);
    return response.data;
  },

  // Cộng/Trừ điểm thưởng (Admin tổng)
  adjustPoints: async (id: number, data: { points: number; reason: string }) => {
    const response = await axiosClient.post(`/customers/${id}/adjust-points`, data);
    return response.data;
  },

  // Lấy lịch sử điểm thưởng
  getPointHistory: async (id: number) => {
    const response = await axiosClient.get(`/customers/${id}/point-history`);
    return response.data;
  }
};

export default customerService;
