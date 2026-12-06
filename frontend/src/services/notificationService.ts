import inventoryService, { Inventory } from "./inventoryService";
import { isAdminRole, isEmployeeRole, isStoreAdminRole } from "../utils/roleUtils";
import { resolveStoreId } from "../utils/storeResolver";

export interface AppNotification {
  id: string;
  type: "approval" | "transfer" | "inventory";
  title: string;
  description: string;
  href: string;
  priority: number;
}

interface ImportReceipt {
  id: number;
  storeId?: number;
  storeName?: string;
  fromStoreId?: number;
  fromStoreName?: string;
  supplierName?: string;
  status: string;
  items?: { productName?: string; variantSku?: string; quantity: number }[];
}

function getCurrentUser() {
  const userStr = localStorage.getItem("user");
  return userStr ? JSON.parse(userStr) : null;
}

function formatItems(items?: ImportReceipt["items"]) {
  if (!items || items.length === 0) return "Chưa có chi tiết hàng";
  const firstItems = items
    .slice(0, 2)
    .map((item) => `${item.productName || item.variantSku || "Sản phẩm"} x${item.quantity}`)
    .join(", ");
  return items.length > 2 ? `${firstItems}, ...` : firstItems;
}

function buildAdminReceiptNotification(receipt: ImportReceipt): AppNotification {
  const isTransfer = !!receipt.fromStoreId;
  return {
    id: `admin-receipt-${receipt.id}`,
    type: isTransfer ? "transfer" : "approval",
    title: isTransfer ? "Phiếu chuyển kho chờ duyệt" : "Phiếu nhập hàng chờ duyệt",
    description: isTransfer
      ? `Từ ${receipt.fromStoreName || "kho nguồn"} đến ${receipt.storeName || "kho nhận"} - ${formatItems(receipt.items)}`
      : `${receipt.storeName || "Chi nhánh"} nhập từ ${receipt.supplierName || "nhà cung cấp"} - ${formatItems(receipt.items)}`,
    href: "/import",
    priority: isTransfer ? 1 : 2,
  };
}

function buildStoreTransferNotification(receipt: ImportReceipt, storeId: number): AppNotification | null {
  if (receipt.status !== "PENDING" || !receipt.fromStoreId) return null;

  const isSourceStore = Number(receipt.fromStoreId) === storeId;
  const isDestinationStore = Number(receipt.storeId) === storeId;
  if (!isSourceStore && !isDestinationStore) return null;

  return {
    id: `store-transfer-${receipt.id}`,
    type: "transfer",
    title: isSourceStore ? "Yêu cầu chuyển kho cần duyệt" : "Phiếu chuyển kho đang chờ duyệt",
    description: isSourceStore
      ? `${receipt.storeName || "Chi nhánh khác"} yêu cầu lấy hàng từ chi nhánh của bạn - ${formatItems(receipt.items)}`
      : `Đang chờ ${receipt.fromStoreName || "kho nguồn"} duyệt xuất hàng - ${formatItems(receipt.items)}`,
    href: "/import",
    priority: isSourceStore ? 1 : 3,
  };
}

function buildInventoryNotification(inventory: Inventory[]): AppNotification | null {
  const lowStockItems = inventory.filter((item) => {
    const reorderLevel = item.reorderLevel ?? 0;
    return item.quantity <= reorderLevel || item.quantity <= 0;
  });

  if (lowStockItems.length === 0) return null;

  const firstItem = lowStockItems[0];
  const firstName = firstItem.productName || firstItem.variantSku || "Sản phẩm";
  const extraCount = lowStockItems.length - 1;

  return {
    id: "inventory-low-stock",
    type: "inventory",
    title: "Tồn kho cần kiểm tra",
    description: extraCount > 0
      ? `${firstName} và ${extraCount} mặt hàng khác đang thấp/hết tồn kho.`
      : `${firstName} đang thấp/hết tồn kho.`,
    href: "/inventory",
    priority: 4,
  };
}

const notificationService = {
  getNotifications: async (): Promise<AppNotification[]> => {
    const user = getCurrentUser();
    if (!user) return [];

    const notifications: AppNotification[] = [];

    if (isAdminRole(user.role)) {
      const pendingReceipts: ImportReceipt[] = await inventoryService.getPendingReceipts();
      notifications.push(...pendingReceipts.map(buildAdminReceiptNotification));
      return notifications.sort((a, b) => a.priority - b.priority);
    }

    const storeId = await resolveStoreId();
    if (!storeId) return notifications;

    if (isStoreAdminRole(user.role)) {
      const receipts: ImportReceipt[] = await inventoryService.getImportReceipts(storeId);
      receipts.forEach((receipt) => {
        const notification = buildStoreTransferNotification(receipt, storeId);
        if (notification) notifications.push(notification);
      });
    }

    if (isStoreAdminRole(user.role) || isEmployeeRole(user.role)) {
      const inventory: Inventory[] = await inventoryService.getInventory(storeId);
      const inventoryNotification = buildInventoryNotification(inventory);
      if (inventoryNotification) notifications.push(inventoryNotification);
    }

    return notifications.sort((a, b) => a.priority - b.priority);
  },
};

export default notificationService;
