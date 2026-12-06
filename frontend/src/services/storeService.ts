import axiosClient from '../api/axiosClient';

export interface StoreContact {
  address: string;
  phone: string;
  email?: string;
}

export interface Store {
  id?: number;
  name: string;
  description?: string;
  storeType?: string;
  contact?: StoreContact;
  status?: string;
  storeAdminId?: {
    id?: number;
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string };
}

const storeService = {
  getAllStores: async () => {
    const response = await axiosClient.get('/stores');
    return response.data;
  },

  getStoreById: async (id: number) => {
    const response = await axiosClient.get(`/stores/${id}`);
    return response.data;
  },

  createStore: async (data: Store) => {
    const response = await axiosClient.post('/stores', data);
    return response.data;
  },

  updateStore: async (id: number, data: Store) => {
    const response = await axiosClient.put(`/stores/${id}`, data);
    return response.data;
  },

  deleteStore: async (id: number) => {
    const response = await axiosClient.delete(`/stores/${id}`);
    return response.data;
  },

  moderateStore: async (id: number, status: string) => {
    const response = await axiosClient.put(`/stores/${id}/moderate`, null, {
      params: { status }
    });
    return response.data;
  }
};

export default storeService;
