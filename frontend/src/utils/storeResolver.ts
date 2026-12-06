import storeService from '../services/storeService';
import axiosClient from '../api/axiosClient';
import { isAdminRole, isEmployeeRole, isStoreAdminRole } from './roleUtils';

/**
 * Lấy storeId phù hợp với role của người dùng hiện tại.
 * - ROLE_ADMIN: Lấy storeId của cửa hàng đầu tiên trong hệ thống.
 * - ROLE_STORE_ADMIN / ROLE_EMPLOYEE: Đồng bộ store thật theo token, sau đó mới fallback localStorage.
 * Trả về undefined nếu không xác định được.
 */
export async function resolveStoreId(): Promise<number | undefined> {
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  if (!user) return undefined;

  if (isAdminRole(user.role)) {
    // Admin không thuộc store nào → lấy store đầu tiên từ API
    try {
      const stores = await storeService.getAllStores();
      if (stores && stores.length > 0) {
        return stores[0].id as number;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  // ROLE_STORE_ADMIN hoặc ROLE_EMPLOYEE: ưu tiên dữ liệu thực tế theo token hiện tại.
  try {
    if (isStoreAdminRole(user.role)) {
      const response = await axiosClient.get('/stores/admin');
      if (response.data && response.data.id) {
        const store = response.data;
        const storeId = store.id;
        user.storeId = storeId;
        user.storeName = store.name;
        user.store = store;
        localStorage.setItem('user', JSON.stringify(user));
        return Number(storeId);
      }
    } else if (isEmployeeRole(user.role)) {
      const response = await axiosClient.get('/stores/employee');
      if (response.data && response.data.id) {
        const store = response.data;
        const storeId = store.id;
        user.storeId = storeId;
        user.storeName = store.name;
        user.store = store;
        localStorage.setItem('user', JSON.stringify(user));
        return Number(storeId);
      }
    }
  } catch (err) {
    console.error("Lỗi khi đồng bộ dự phòng chi nhánh:", err);
  }

  if (user.storeId) return Number(user.storeId);
  if (user.store?.id) return Number(user.store.id);

  return undefined;
}
