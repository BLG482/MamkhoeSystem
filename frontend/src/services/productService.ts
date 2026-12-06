import axiosClient from '../api/axiosClient';

export interface ProductImage {
  id?: number;
  imageUrl: string;
  isPrimary?: boolean;
  isMain?: boolean;
}

export interface ProductVariant {
  id?: number;
  size: string;
  color: string;
  sku: string;
  price: number;
  imageUrl?: string;
  status?: string;
}

export interface Product {
  id?: number;
  name: string;
  categoryId: number;
  categoryName?: string;
  ownerStoreId?: number;
  brandId: number;
  brandName?: string;
  description?: string;
  status?: string;
  variants?: ProductVariant[];
  images?: ProductImage[];
}

export interface ProductPage {
  content: Product[];
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface ProductPageFilters {
  search?: string;
  categoryId?: number;
  status?: string;
}

const productService = {
  getAllProducts: async (storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/products?${params.toString()}`);
    return response.data;
  },

  getProductsPage: async (
    storeId?: number,
    page = 0,
    size = 12,
    filters: ProductPageFilters = {}
  ): Promise<ProductPage> => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    params.append('page', page.toString());
    params.append('size', size.toString());
    if (filters.search) params.append('search', filters.search);
    if (filters.categoryId) params.append('categoryId', filters.categoryId.toString());
    if (filters.status) params.append('status', filters.status);
    const response = await axiosClient.get(`/products/page?${params.toString()}`);
    return response.data;
  },

  getAvailableProducts: async (storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/products/available?${params.toString()}`);
    return response.data;
  },

  getTransferSourceProducts: async (storeId: number) => {
    const response = await axiosClient.get(`/products/transfer-source?storeId=${storeId}`);
    return response.data;
  },

  getProductById: async (id: number, storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/products/${id}?${params.toString()}`);
    return response.data;
  },

  createProduct: async (data: Product, storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.post(`/products?${params.toString()}`, data);
    return response.data;
  },

  updateProduct: async (id: number, data: Product, storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.put(`/products/${id}?${params.toString()}`, data);
    return response.data;
  },

  deleteProduct: async (id: number, storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.delete(`/products/${id}?${params.toString()}`);
    return response.data;
  },

  uploadImage: async (file: File, folder?: string) => {
    const formData = new FormData();
    formData.append('file', file);
    if (folder) formData.append('folder', folder);
    const response = await axiosClient.post('/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  }
};

export default productService;
