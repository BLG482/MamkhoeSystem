import axiosClient from '../api/axiosClient';

export interface Category {
  id?: number;
  name: string;
  description?: string;
  parentId?: number;
  parentName?: string;
  storeId?: number;
}

const categoryService = {
  getAllCategories: async (storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/categories?${params.toString()}`);
    return response.data;
  },

  getCategoryById: async (id: number) => {
    const response = await axiosClient.get(`/categories/${id}`);
    return response.data;
  },

  createCategory: async (data: Category) => {
    const response = await axiosClient.post('/categories', data);
    return response.data;
  },

  updateCategory: async (id: number, data: Category) => {
    const response = await axiosClient.put(`/categories/${id}`, data);
    return response.data;
  },

  deleteCategory: async (id: number) => {
    const response = await axiosClient.delete(`/categories/${id}`);
    return response.data;
  }
};

export default categoryService;
