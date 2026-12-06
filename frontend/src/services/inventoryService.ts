import axiosClient from '../api/axiosClient';

export interface Inventory {
  id?: number;
  storeId?: number;
  variantId?: number;
  variantSku?: string;
  productName?: string;
  size?: string;
  color?: string;
  quantity: number;
  reorderLevel?: number;
  updatedAt?: string;
}

export interface ImportRequest {
  supplierId: number;
  items: {
    variantId: number;
    quantity: number;
    price: number;  // Phải đúng tên field với Backend (ImportItemRequest.java)
  }[];
  notes?: string;
}

export interface TransferRequest {
  fromStoreId: number;
  items: {
    variantId: number;
    quantity: number;
  }[];
  notes?: string;
}

const inventoryService = {
  // Lấy danh sách tồn kho
  getInventory: async (storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/inventory?${params.toString()}`);
    return response.data;
  },

  getTransferSourceInventory: async (storeId: number) => {
    const response = await axiosClient.get(`/inventory/transfer-source?storeId=${storeId}`);
    return response.data;
  },

  updateReorderLevel: async (variantId: number, reorderLevel: number, storeId?: number) => {
    const params = new URLSearchParams();
    params.append('variantId', variantId.toString());
    params.append('reorderLevel', reorderLevel.toString());
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.put(`/inventory/reorder-level?${params.toString()}`);
    return response.data;
  },

  // Lấy lịch sử nhập hàng
  getImportReceipts: async (storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/inventory/imports?${params.toString()}`);
    return response.data;
  },

  getTransferRequests: async () => {
    const response = await axiosClient.get('/inventory/transfer/requests');
    return response.data;
  },

  getPendingReceipts: async () => {
    const response = await axiosClient.get('/inventory/imports/pending');
    return response.data;
  },

  // Tạo phiếu nhập kho từ nhà cung cấp
  importGoods: async (request: ImportRequest, storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.post(`/inventory/import?${params.toString()}`, request);
    return response.data;
  },

  // Yêu cầu chuyển hàng từ kho khác về kho hiện tại
  requestTransfer: async (request: TransferRequest, storeId?: number) => {
    const params = new URLSearchParams();
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.post(`/inventory/transfer/request?${params.toString()}`, request);
    return response.data;
  },

  // Admin duyệt yêu cầu chuyển kho
  approveTransfer: async (id: number) => {
    const response = await axiosClient.post(`/inventory/transfer/${id}/approve`);
    return response.data;
  },

  // Admin từ chối yêu cầu chuyển kho
  rejectTransfer: async (id: number, reason?: string) => {
    const params = new URLSearchParams();
    if (reason) params.append('reason', reason);
    const query = params.toString();
    const response = await axiosClient.post(`/inventory/transfer/${id}/reject${query ? `?${query}` : ''}`);
    return response.data;
  }
};

export default inventoryService;
