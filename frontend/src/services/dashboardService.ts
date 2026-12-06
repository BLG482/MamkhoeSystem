import axiosClient from '../api/axiosClient';

export interface DashboardStats {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  totalProducts: number;
  highStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  averageOrderValue: number;
  cancellationRate: number;
  totalProfit: number;
  profitMargin: number;
}

export interface RevenueChartData {
  date: string;
  revenue: number;
}

export interface CategoryPerformanceData {
  name: string;
  value: number;
}

export interface DashboardActivity {
  action: string;
  type: "order" | "import" | "product" | "alert" | "customer" | string;
  createdAt: string | null;
}

export interface TopProduct {
  productName: string;
  size: string;
  color: string;
  sku: string;
  imageUrl: string;
  quantitySold: number;
  totalRevenue: number;
}

export interface TopCustomer {
  fullName: string;
  phone: string;
  orderCount: number;
  totalSpent: number;
}

export interface TopEmployee {
  fullName: string;
  email: string;
  orderCount: number;
  totalRevenue: number;
}

export interface StoreRevenue {
  storeName: string;
  revenue: number;
}

const buildDashboardParams = (days?: number, storeId?: number, extra?: Record<string, number>) => {
  const params = new URLSearchParams();
  if (days !== undefined) params.append('days', days.toString());
  if (storeId) params.append('storeId', storeId.toString());
  Object.entries(extra || {}).forEach(([key, value]) => params.append(key, value.toString()));
  return params.toString();
};

const dashboardService = {
  getStats: async (days: number = 36500, storeId?: number): Promise<DashboardStats> => {
    const response = await axiosClient.get(`/dashboard/stats?${buildDashboardParams(days, storeId)}`);
    return response.data;
  },

  getRevenueChart: async (days: number = 7, storeId?: number): Promise<RevenueChartData[]> => {
    const response = await axiosClient.get(`/dashboard/revenue-chart?${buildDashboardParams(days, storeId)}`);
    return response.data;
  },

  getCategoryPerformance: async (days: number = 30, storeId?: number): Promise<CategoryPerformanceData[]> => {
    const response = await axiosClient.get(`/dashboard/category-performance?${buildDashboardParams(days, storeId)}`);
    return response.data;
  },

  getRecentActivity: async (limit: number = 8, storeId?: number): Promise<DashboardActivity[]> => {
    const params = new URLSearchParams();
    params.append('limit', limit.toString());
    if (storeId) params.append('storeId', storeId.toString());
    const response = await axiosClient.get(`/dashboard/recent-activity?${params.toString()}`);
    return response.data;
  },

  getTopSellingProducts: async (days: number = 7, limit: number = 5, storeId?: number): Promise<TopProduct[]> => {
    const response = await axiosClient.get(`/dashboard/top-products?${buildDashboardParams(days, storeId, { limit })}`);
    return response.data;
  },

  getStoreRevenue: async (days: number = 7): Promise<StoreRevenue[]> => {
    const response = await axiosClient.get(`/dashboard/store-revenue?days=${days}`);
    return response.data;
  },

  getTopCustomers: async (days: number = 7, limit: number = 5, storeId?: number): Promise<TopCustomer[]> => {
    const response = await axiosClient.get(`/dashboard/top-customers?${buildDashboardParams(days, storeId, { limit })}`);
    return response.data;
  },

  getTopEmployees: async (days: number = 7, limit: number = 5, storeId?: number): Promise<TopEmployee[]> => {
    const response = await axiosClient.get(`/dashboard/top-employees?${buildDashboardParams(days, storeId, { limit })}`);
    return response.data;
  }
};

export default dashboardService;
