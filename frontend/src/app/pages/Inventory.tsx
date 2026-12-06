import { useState, useEffect } from "react";
import { useSearchParams } from "react-router";
import { AlertCircle, Search, Store as StoreIcon } from "lucide-react";
import inventoryService, { Inventory as InventoryItem } from "../../services/inventoryService";
import storeService, { Store } from "../../services/storeService";
import { resolveStoreId } from "../../utils/storeResolver";
import { isAdminRole } from "../../utils/roleUtils";

export function Inventory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<number | "">("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const urlSearchQuery = searchParams.get("search") || "";
  const [searchQuery, setSearchQuery] = useState(urlSearchQuery);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK">("ALL");
  const [editingReorderVariantId, setEditingReorderVariantId] = useState<number | null>(null);
  const [editReorderValue, setEditReorderValue] = useState<number>(0);

  const handleSaveReorderLevel = async (variantId: number) => {
    try {
      const storeIdToPass = selectedStoreId ? Number(selectedStoreId) : undefined;
      await inventoryService.updateReorderLevel(variantId, editReorderValue, storeIdToPass);
      setInventoryItems(prev => prev.map(i => i.variantId === variantId ? { ...i, reorderLevel: editReorderValue } : i));
      setEditingReorderVariantId(null);
    } catch (err: any) {
      alert("Lỗi cập nhật mức tối thiểu: " + (err.response?.data?.message || err.response?.data || "Thất bại"));
    }
  };

  useEffect(() => {
    setSearchQuery(urlSearchQuery);
  }, [urlSearchQuery]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    const nextParams = new URLSearchParams(searchParams);
    if (value) {
      nextParams.set("search", value);
    } else {
      nextParams.delete("search");
    }
    setSearchParams(nextParams);
  };

  const filteredItems = inventoryItems.filter(item => {
    const query = searchQuery.toLowerCase().trim();
    const minStock = item.reorderLevel ?? 0;
    
    let statusMatch = true;
    if (statusFilter === "IN_STOCK") statusMatch = item.quantity > minStock;
    else if (statusFilter === "LOW_STOCK") statusMatch = item.quantity <= minStock && item.quantity > 0;
    else if (statusFilter === "OUT_OF_STOCK") statusMatch = item.quantity === 0;

    if (!statusMatch) return false;

    if (!query) return true;
    return (
      (item.productName && item.productName.toLowerCase().includes(query)) ||
      (item.variantSku && item.variantSku.toLowerCase().includes(query)) ||
      (item.color && item.color.toLowerCase().includes(query)) ||
      (item.size && item.size.toLowerCase().includes(query))
    );
  }).sort((a, b) => {
    // Hết hàng (quantity === 0) đẩy xuống cuối cùng
    if (a.quantity === 0 && b.quantity !== 0) return 1;
    if (a.quantity !== 0 && b.quantity === 0) return -1;
    
    // Ưu tiên Sắp hết hàng (LOW_STOCK) lên đầu
    const minStockA = a.reorderLevel ?? 0;
    const minStockB = b.reorderLevel ?? 0;
    const isLowA = a.quantity <= minStockA && a.quantity > 0;
    const isLowB = b.quantity <= minStockB && b.quantity > 0;
    if (isLowA && !isLowB) return -1;
    if (!isLowA && isLowB) return 1;
    
    return 0;
  });

  // Lấy role của user để xử lý logic hiển thị
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);

  // Lấy danh sách store trước
  useEffect(() => {
    const fetchStores = async () => {
      try {
        if (isAdmin) {
          const data = await storeService.getAllStores();
          setStores(data);
          if (data.length > 0) {
            setSelectedStoreId(data[0].id!);
          }
        } else {
          // ROLE_STORE_ADMIN và ROLE_EMPLOYEE: lấy storeId từ user profile
          const storeId = await resolveStoreId();
          if (storeId) setSelectedStoreId(storeId);
        }
      } catch (err) {
        console.error("Lỗi lấy danh sách chi nhánh", err);
      }
    };
    fetchStores();
  }, [isAdmin]);

  // Lấy danh sách tồn kho dựa vào storeId
  useEffect(() => {
    const fetchInventory = async () => {
      try {
        setLoading(true);
        setError("");
        // Nếu là Admin, bắt buộc phải có storeId mới gọi API
        if (isAdmin && !selectedStoreId) {
          setInventoryItems([]);
          return;
        }

        const data = await inventoryService.getInventory(selectedStoreId ? Number(selectedStoreId) : undefined);
        setInventoryItems(data);
      } catch (err: any) {
        setError(err.response?.data?.message || err.response?.data || "Không thể tải tồn kho");
        setInventoryItems([]);
      } finally {
        setLoading(false);
      }
    };

    fetchInventory();
  }, [selectedStoreId, isAdmin]);

  // Thống kê
  const inStockCount = inventoryItems.filter(item => item.quantity > (item.reorderLevel ?? 0)).length;
  const lowStockCount = inventoryItems.filter(item => item.quantity <= (item.reorderLevel ?? 0) && item.quantity > 0).length;
  const outOfStockCount = inventoryItems.filter(item => item.quantity === 0).length;

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Quản Lý Tồn Kho</h1>
          <p className="text-[#64748b]">Theo dõi số lượng hàng hóa thực tế</p>
        </div>

        {/* Bộ lọc Chi nhánh (Chỉ ý nghĩa lớn với Admin) */}
        {isAdmin && (
          <div className="flex items-center gap-3 bg-white p-2 rounded-xl border border-[#e2e8f0] shadow-sm">
            <StoreIcon className="w-5 h-5 text-[#64748b] ml-2" />
            <select
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(Number(e.target.value))}
              className="bg-transparent text-[#0f172a] font-medium focus:outline-none cursor-pointer pr-4"
            >
              {stores.map(store => (
                <option key={store.id} value={store.id}>{store.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-3 h-3 bg-[#10b981] rounded-full"></div>
            <span className="text-[#64748b] font-medium">Còn hàng</span>
          </div>
          <p className="text-3xl font-bold text-[#0f172a]">{inStockCount}</p>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-3 h-3 bg-[#f59e0b] rounded-full"></div>
            <span className="text-[#64748b] font-medium">Sắp hết hàng</span>
          </div>
          <p className="text-3xl font-bold text-[#0f172a]">{lowStockCount}</p>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-3 h-3 bg-[#ef4444] rounded-full"></div>
            <span className="text-[#64748b] font-medium">Hết hàng</span>
          </div>
          <p className="text-3xl font-bold text-[#0f172a]">{outOfStockCount}</p>
        </div>
      </div>

      <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-[#e2e8f0] bg-[#f8fafc] flex flex-wrap gap-4 justify-between items-center">
           <div className="relative w-72">
             <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94a3b8]" />
             <input
               type="text"
               placeholder="Tìm kiếm SKU hoặc tên sản phẩm..."
               className="w-full pl-9 pr-4 py-2 border border-[#e2e8f0] rounded-xl text-[#0f172a] placeholder:text-[#94a3b8] text-sm focus:outline-none focus:border-[#0ea5e9]"
               value={searchQuery}
               onChange={(e) => handleSearchChange(e.target.value)}
             />
           </div>
           <div className="flex items-center gap-3">
             <span className="text-sm font-medium text-[#475569]">Lọc trạng thái:</span>
             <select
               value={statusFilter}
               onChange={(e) => setStatusFilter(e.target.value as any)}
               className="bg-white border border-[#e2e8f0] rounded-xl px-3 py-2 text-sm text-[#0f172a] focus:outline-none focus:border-[#0ea5e9]"
             >
               <option value="ALL">Tất cả</option>
               <option value="IN_STOCK">Còn hàng</option>
               <option value="LOW_STOCK">Sắp hết hàng</option>
               <option value="OUT_OF_STOCK">Hết hàng</option>
             </select>
           </div>
        </div>

        {error && (
          <div className="p-8 text-center text-red-500 font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-[#64748b]">Đang tải dữ liệu kho...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Sản phẩm</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">SKU</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Kích cỡ</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Màu sắc</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Tồn kho</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Mức tối thiểu</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const minStock = item.reorderLevel ?? 0;
                  const isOutOfStock = item.quantity === 0;
                  const isLowStock = item.quantity <= minStock && item.quantity > 0;

                  return (
                    <tr
                      key={item.id ?? `${item.storeId ?? "store"}-${item.variantId ?? item.variantSku ?? item.productName}`}
                      className={`border-b border-[#e2e8f0] transition-colors ${
                        isOutOfStock ? "bg-[#fef2f2] hover:bg-[#fee2e2]" : isLowStock ? "bg-[#fffbeb] hover:bg-[#fef3c7]" : "hover:bg-[#f8fafc]"
                      }`}
                    >
                      <td className="py-4 px-6 text-[#0f172a] font-medium">
                        {item.productName || (
                          <span className="text-[#ef4444]">Lỗi dữ liệu: variant chưa gắn sản phẩm</span>
                        )}
                      </td>
                      <td className="py-4 px-6 text-[#475569] font-mono">{item.variantSku || "N/A"}</td>
                      <td className="py-4 px-6 text-[#475569]">{item.size || "-"}</td>
                      <td className="py-4 px-6 text-[#475569]">{item.color || "-"}</td>
                      <td className="py-4 px-6">
                        <span className={`font-bold ${
                          isOutOfStock ? "text-[#ef4444]" : isLowStock ? "text-[#f59e0b]" : "text-[#10b981]"
                        }`}>
                          {item.quantity}
                        </span>
                      </td>
                      <td className="py-4 px-6">
                        {editingReorderVariantId === item.variantId ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              value={editReorderValue}
                              onChange={(e) => setEditReorderValue(Number(e.target.value))}
                              className="w-16 border border-[#0ea5e9] bg-white text-[#0f172a] font-semibold rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#0ea5e9] shadow-sm"
                            />
                            <button onClick={() => handleSaveReorderLevel(item.variantId!)} className="text-[#10b981] hover:underline text-xs font-semibold">Lưu</button>
                            <button onClick={() => setEditingReorderVariantId(null)} className="text-[#64748b] hover:underline text-xs">Hủy</button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 group">
                            <span className="text-[#475569] font-medium">{minStock}</span>
                            {(isAdmin || user?.role === 'ROLE_STORE_ADMIN') && (
                              <button
                                onClick={() => { setEditingReorderVariantId(item.variantId!); setEditReorderValue(minStock); }}
                                className="text-[#0ea5e9] text-xs hover:underline opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                Sửa
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-6">
                        {isOutOfStock ? (
                          <span className="flex items-center gap-1.5 text-[#ef4444] text-sm font-medium">
                            <AlertCircle className="w-4 h-4" />
                            Hết hàng
                          </span>
                        ) : isLowStock ? (
                          <span className="flex items-center gap-1.5 text-[#f59e0b] text-sm font-medium">
                            <AlertCircle className="w-4 h-4" />
                            Sắp hết
                          </span>
                        ) : (
                          <span className="text-[#10b981] text-sm font-medium">Còn hàng</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!loading && filteredItems.length === 0 && !error && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#64748b]">
                      {searchQuery.trim()
                        ? "Không tìm thấy sản phẩm tồn kho phù hợp với từ khóa."
                        : "Kho hàng đang trống. Hãy tạo phiếu Nhập hàng để thêm sản phẩm vào kho."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
