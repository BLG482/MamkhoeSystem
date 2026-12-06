import axiosClient from '../api/axiosClient';

const employeeService = {
  // Lấy danh sách nhân viên
  getAllEmployees: async (storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    
    const response = await axiosClient.get(`/employees?${params.toString()}`);
    return response.data;
  },

  // Lấy chi tiết nhân viên
  getEmployeeById: async (id: number) => {
    const response = await axiosClient.get(`/employees/${id}`);
    return response.data;
  },

  // Thêm mới nhân viên
  createEmployee: async (data: any) => {
    const response = await axiosClient.post('/employees', data);
    return response.data;
  },

  // Cập nhật nhân viên
  updateEmployee: async (id: number, data: any) => {
    const response = await axiosClient.put(`/employees/${id}`, data);
    return response.data;
  },

  // Thay đổi trạng thái nhân viên (khóa/mở khóa)
  changeEmployeeStatus: async (id: number, status: string) => {
    const response = await axiosClient.patch(`/employees/${id}/status?status=${status}`);
    return response.data;
  },

  // Xóa nhân viên vĩnh viễn
  deleteEmployee: async (id: number) => {
    const response = await axiosClient.delete(`/employees/${id}`);
    return response.data;
  }
};

export default employeeService;
