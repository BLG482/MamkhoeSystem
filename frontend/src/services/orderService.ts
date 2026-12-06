import axiosClient from '../api/axiosClient';

export interface OrderItemRequest {
  variantId: number;
  quantity: number;
}

export interface OrderRequest {
  customerId?: number | null;
  storeId: number;
  pointsToUse: number;
  paymentMethod: string;
  items: OrderItemRequest[];
}

export interface OrderDto {
  id: number;
  customerId?: number;
  customerName?: string;
  storeId: number;
  cashierName: string;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  pointsUsed: number;
  pointsEarned: number;
  status: string; // PENDING, PAID, CANCELLED
  payments: any[];
  createdAt: string;
  items: OrderItemDto[];
}

export interface OrderPage {
  content: OrderDto[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first: boolean;
  last: boolean;
}

export interface OrderPageFilters {
  search?: string;
  status?: string;
}

export interface OrderSummary {
  total: number;
  pending: number;
  paid: number;
  cancelled: number;
}

export interface OrderItemDto {
  id: number;
  variantId: number;
  variantSku: string;
  quantity: number;
  price: number;
  total: number;
}

const orderService = {
  createOrder: async (request: OrderRequest): Promise<OrderDto> => {
    const response = await axiosClient.post('/orders', request);
    return response.data;
  },

  confirmOrder: async (id: number): Promise<OrderDto> => {
    const response = await axiosClient.post(`/orders/${id}/confirm`);
    return response.data;
  },

  cancelOrder: async (id: number): Promise<OrderDto> => {
    const response = await axiosClient.post(`/orders/${id}/cancel`);
    return response.data;
  },

  getOrderById: async (id: number): Promise<OrderDto> => {
    const response = await axiosClient.get(`/orders/${id}`);
    return response.data;
  },

  getOrdersByStore: async (storeId: number): Promise<OrderDto[]> => {
    const response = await axiosClient.get(`/orders/store/${storeId}`);
    return response.data;
  },

  getOrdersPageByStore: async (
    storeId: number,
    page = 0,
    size = 10,
    filters: OrderPageFilters = {}
  ): Promise<OrderPage> => {
    const params: Record<string, string | number> = { page, size };
    if (filters.search) params.search = filters.search;
    if (filters.status && filters.status !== "ALL") params.status = filters.status;

    const response = await axiosClient.get(`/orders/store/${storeId}/page`, { params });
    return response.data;
  },

  getOrderSummaryByStore: async (storeId: number): Promise<OrderSummary> => {
    const response = await axiosClient.get(`/orders/store/${storeId}/summary`);
    return response.data;
  },

  getOrdersByCustomer: async (customerId: number): Promise<OrderDto[]> => {
    const response = await axiosClient.get(`/orders/customer/${customerId}`);
    return response.data;
  }
};

export default orderService;
