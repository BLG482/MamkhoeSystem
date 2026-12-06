import axiosClient from '../api/axiosClient';

export interface Brand {
  id?: number;
  name: string;
}

const brandService = {
  getAllBrands: async () => {
    const response = await axiosClient.get('/brands');
    return response.data;
  },

  getBrandById: async (id: number) => {
    const response = await axiosClient.get(`/brands/${id}`);
    return response.data;
  },

  createBrand: async (data: Brand) => {
    const response = await axiosClient.post('/brands', data);
    return response.data;
  },

  updateBrand: async (id: number, data: Brand) => {
    const response = await axiosClient.put(`/brands/${id}`, data);
    return response.data;
  },

  deleteBrand: async (id: number) => {
    const response = await axiosClient.delete(`/brands/${id}`);
    return response.data;
  }
};

export default brandService;
