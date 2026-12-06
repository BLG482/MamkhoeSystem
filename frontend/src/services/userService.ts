import axiosClient from '../api/axiosClient';

const userService = {
  getProfile: async () => {
    const response = await axiosClient.get('/user/profile');
    return response.data;
  },

  createStoreAdmin: async (data: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    storeId?: number;
  }) => {
    const response = await axiosClient.post('/user/store-admin', data);
    return response.data;
  },

  resetPassword: async (userId: number, newPassword: string) => {
    const response = await axiosClient.patch(`/user/${userId}/reset-password`, { newPassword });
    return response.data;
  }
};

export default userService;
