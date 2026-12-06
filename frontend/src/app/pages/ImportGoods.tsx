import { useState, useEffect } from "react";
import { Plus, Minus, Package, History, ChevronDown, ChevronUp, CheckCircle, X, ArrowLeftRight, Check } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import inventoryService, { TransferRequest } from "../../services/inventoryService";
import supplierService from "../../services/supplierService";
import productService, { Product } from "../../services/productService";
import storeService, { Store } from "../../services/storeService";
import { resolveStoreId } from "../../utils/storeResolver";
import { isAdminRole } from "../../utils/roleUtils";

interface CartItem {
  variantId: number;
  variantSku: string;
  productName: string;
  size: string;
  color: string;
  quantity: number;
  price: number;
}

interface ImportReceipt {
  id: number;
  storeId?: number;
  storeName?: string;
  fromStoreId?: number;
  fromStoreName?: string;
  supplierName?: string;
  totalAmount: number;
  status: string;
  createdAt: string;
  createdByUserName?: string;
  notes?: string;
  rejectionReason?: string;
  items: { variantSku?: string; productName?: string; quantity: number; price?: number }[];
}

export function ImportGoods() {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [receipts, setReceipts] = useState<ImportReceipt[]>([]);
  const [loading, setLoading] = useState(true);

  // Form state
  const [selectedSupplierId, setSelectedSupplierId] = useState<number | "">("");
  const [selectedStoreId, setSelectedStoreId] = useState<number | "">("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [expandedProduct, setExpandedProduct] = useState<number | null>(null);

  // UI state
  const [activeTab, setActiveTab] = useState<"create" | "history" | "transfer">("create");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Transfer state
  const [transferFromStoreId, setTransferFromStoreId] = useState<number | "">("");
  const [transferCart, setTransferCart] = useState<{variantId: number; variantSku: string; productName: string; size: string; color: string; quantity: number}[]>([]);
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferSuccess, setTransferSuccess] = useState("");
  const [historyStoreId, setHistoryStoreId] = useState<number | "">("");
  const [transferError, setTransferError] = useState("");
  const [transferReceipts, setTransferReceipts] = useState<ImportReceipt[]>([]);
  const [expandedTransferProduct, setExpandedTransferProduct] = useState<number | null>(null);
  const [transferProducts, setTransferProducts] = useState<Product[]>([]);
  const [transferInventoryMap, setTransferInventoryMap] = useState<Map<number, number>>(new Map());

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);

  // Helper: parse lỗi Backend thành chuỗi hiển thị an toàn
  const parseError = (err: any, fallback: string): string => {
    const data = err?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (typeof data === 'object') return data.message || data.error || fallback;
    return fallback;
  };

  const formatReceiptSource = (receipt: ImportReceipt): string => {
    if (receipt.fromStoreId) return receipt.fromStoreName || `Kho #${receipt.fromStoreId}`;
    return receipt.supplierName || "Nhà cung cấp";
  };

  const formatReceiptDestination = (receipt: ImportReceipt): string => {
    return receipt.storeName || (receipt.storeId ? `Chi nhánh #${receipt.storeId}` : "-");
  };

  const formatReceiptItems = (receipt: ImportReceipt): string => {
    if (!receipt.items || receipt.items.length === 0) return "-";
    return receipt.items
      .map(item => `${item.productName || item.variantSku || "Sản phẩm"} x${item.quantity}`)
      .join(", ");
  };

  const getStatusLabel = (status: string): string => {
    if (status === "APPROVED") return "Đã duyệt";
    if (status === "PENDING") return "Chờ duyệt";
    if (status === "REJECTED") return "Từ chối";
    return status;
  };

  const getStatusClass = (status: string): string => {
    if (status === "APPROVED") return "bg-[#ecfdf5] text-[#10b981]";
    if (status === "PENDING") return "bg-[#fffbeb] text-[#f59e0b]";
    return "bg-[#fef2f2] text-[#ef4444]";
  };

  const getCurrentStoreId = (): number | null => {
    if (selectedStoreId) return Number(selectedStoreId);
    const storeId = user?.storeId || user?.store?.id;
    return storeId ? Number(storeId) : null;
  };

  const getReceiptTypeLabel = (receipt: ImportReceipt, viewStoreId?: number | null): string => {
    if (!receipt.fromStoreId) return "Nhập NCC";

    const currentStoreId = viewStoreId !== undefined ? viewStoreId : getCurrentStoreId();
    if (currentStoreId && Number(receipt.fromStoreId) === currentStoreId) {
      return "Xuất cho chi nhánh khác";
    }
    if (currentStoreId && Number(receipt.storeId) === currentStoreId) {
      return "Nhận từ chi nhánh khác";
    }
    return "Chuyển kho";
  };

  const canManageTransferReceipt = (receipt: ImportReceipt): boolean => {
    const currentStoreId = getCurrentStoreId();
    return !isAdmin
      && receipt.status === "PENDING"
      && !!receipt.fromStoreId
      && !!currentStoreId
      && Number(receipt.fromStoreId) === currentStoreId;
  };

  useEffect(() => {
    const init = async () => {
      try {
        setLoading(true);
        // Lấy supplier và store list trước
        const [suppData, storeData] = await Promise.all([
          supplierService.getAllSuppliers(),
          storeService.getAllStores()
        ]);
        setSuppliers(suppData);
        setStores(storeData);

        // Xác định storeId mặc định
        let defaultStoreId: number | "" = "";
        if (isAdmin) {
          if (storeData.length > 0 && storeData[0].id) {
            defaultStoreId = storeData[0].id;
          }
        } else {
          const resolvedStoreId = await resolveStoreId();
          if (resolvedStoreId) {
            defaultStoreId = resolvedStoreId;
          }
        }

        if (defaultStoreId) {
          setSelectedStoreId(defaultStoreId);
          setHistoryStoreId(defaultStoreId);
        }

        // Lấy sản phẩm với storeId (Admin bắt buộc phải có storeId)
        if (!isAdmin || defaultStoreId) {
          const prodData = await productService.getAllProducts(defaultStoreId ? Number(defaultStoreId) : undefined);
          setProducts(prodData);
        }

        if (suppData.length > 0) setSelectedSupplierId(suppData[0].id);
      } catch (err) {
        console.error("Lỗi khởi tạo trang nhập hàng:", err);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [isAdmin]);

  // Khi Admin đổi Chi nhánh → tải lại danh sách sản phẩm của chi nhánh đó
  useEffect(() => {
    if (!selectedStoreId) return;
    const fetchProducts = async () => {
      try {
        const prodData = await productService.getAllProducts(Number(selectedStoreId));
        setProducts(prodData);
        setCart([]);
      } catch (err) {
        console.error("Lỗi lấy sản phẩm:", err);
      }
    };
    fetchProducts();
  }, [selectedStoreId]);

  // Khi đổi kho nguồn → tải danh sách sản phẩm và map tồn kho của kho nguồn đó
  useEffect(() => {
    if (!transferFromStoreId) {
      setTransferProducts([]);
      setTransferInventoryMap(new Map());
      return;
    }
    const fetchTransferData = async () => {
      try {
        const [prodData, invData] = await Promise.all([
          productService.getTransferSourceProducts(Number(transferFromStoreId)),
          inventoryService.getTransferSourceInventory(Number(transferFromStoreId))
        ]);
        setTransferProducts(prodData);
        const invMap = new Map<number, number>();
        invData.forEach((inv: any) => {
          invMap.set(inv.variantId, inv.quantity);
        });
        setTransferInventoryMap(invMap);
      } catch (err) {
        console.error("Lỗi lấy sản phẩm của kho nguồn:", err);
        setTransferProducts([]);
        setTransferInventoryMap(new Map());
      }
    };
    fetchTransferData();
  }, [transferFromStoreId]);

  const fetchReceipts = async () => {
    try {
      const data = await inventoryService.getImportReceipts(historyStoreId ? Number(historyStoreId) : undefined);
      setReceipts(data);
    } catch (err) {
      console.error("Lỗi lấy lịch sử nhập:", err);
    }
  };

  const fetchTransferReceipts = async () => {
    try {
      const data = isAdmin
        ? await inventoryService.getPendingReceipts()
        : await inventoryService.getImportReceipts(selectedStoreId ? Number(selectedStoreId) : undefined);
      
      const currentStoreId = selectedStoreId ? Number(selectedStoreId) : null;
      if (!isAdmin && !currentStoreId) {
        setTransferReceipts([]);
        return;
      }

      if (isAdmin) {
        setTransferReceipts(data.filter((r: any) => r.status === "PENDING" && r.fromStoreId != null));
      } else {
        setTransferReceipts(data.filter((r: any) => r.fromStoreId != null));
      }
    } catch (err) {
      console.error("Lỗi lấy lịch sử chuyển kho:", err);
    }
  };

  useEffect(() => {
    if (activeTab === "history") fetchReceipts();
    if (activeTab === "transfer") fetchTransferReceipts();
  }, [activeTab, historyStoreId, selectedStoreId]);

  const addVariantToCart = (product: Product, variant: any) => {
    const existing = cart.find(c => c.variantId === variant.id);
    if (existing) {
      setCart(cart.map(c => c.variantId === variant.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, {
        variantId: variant.id!,
        variantSku: variant.sku,
        productName: product.name,
        size: variant.size,
        color: variant.color,
        quantity: 1,
        price: 250000  // Giá nhập mặc định = 250000 theo yêu cầu
      }]);
    }
  };

  const updateQty = (variantId: number, delta: number) => {
    setCart(cart
      .map(c => c.variantId === variantId ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c)
      .filter(c => c.quantity > 0)
    );
  };

  const updatePrice = (variantId: number, price: number) => {
    setCart(cart.map(c => c.variantId === variantId ? { ...c, price } : c));
  };

  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);
  const totalValue = cart.reduce((s, c) => s + c.price * c.quantity, 0);

  const handleSubmit = async () => {
    if (!selectedSupplierId) { setErrorMsg("Vui lòng chọn Nhà cung cấp."); return; }
    if (isAdmin && !selectedStoreId) { setErrorMsg("Admin cần chọn Chi nhánh nhập hàng."); return; }
    if (cart.length === 0) { setErrorMsg("Vui lòng chọn ít nhất 1 sản phẩm."); return; }

    try {
      setSubmitting(true);
      setErrorMsg("");
      await inventoryService.importGoods(
        {
          supplierId: Number(selectedSupplierId),
          items: cart.map(c => ({
            variantId: c.variantId,
            quantity: c.quantity,
            price: c.price   // Đúng tên field với Backend
          }))
        },
        isAdmin && selectedStoreId ? Number(selectedStoreId) : undefined
      );
      setCart([]);
      setSuccessMsg("Phiếu nhập hàng đã được tạo thành công! Tồn kho đã được cập nhật ngay lập tức.");
      fetchReceipts();
      setTimeout(() => setSuccessMsg(""), 5000);
    } catch (err: any) {
      setErrorMsg(parseError(err, "Không thể tạo phiếu nhập hàng."));
    } finally {
      setSubmitting(false);
    }
  };

  // Transfer handlers
  const addVariantToTransferCart = (product: Product, variant: any) => {
    const stock = transferInventoryMap.get(variant.id!) || 0;
    if (stock <= 0) return;
    const existing = transferCart.find(c => c.variantId === variant.id);
    if (existing) {
      if (existing.quantity >= stock) return;
      setTransferCart(transferCart.map(c => c.variantId === variant.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setTransferCart([...transferCart, {
        variantId: variant.id!,
        variantSku: variant.sku,
        productName: product.name,
        size: variant.size,
        color: variant.color,
        quantity: 1
      }]);
    }
  };

  const updateTransferQty = (variantId: number, delta: number) => {
    const stock = transferInventoryMap.get(variantId) || 0;
    setTransferCart(transferCart
      .map(c => {
        if (c.variantId === variantId) {
          const newQty = c.quantity + delta;
          if (newQty > stock) return { ...c, quantity: stock };
          return { ...c, quantity: Math.max(0, newQty) };
        }
        return c;
      })
      .filter(c => c.quantity > 0)
    );
  };

  const handleTransferSubmit = async () => {
    if (!transferFromStoreId) { setTransferError("Vui lòng chọn kho nguồn cần lấy hàng."); return; }
    if (isAdmin && !selectedStoreId) { setTransferError("Admin cần chọn chi nhánh nhận hàng."); return; }
    if (transferCart.length === 0) { setTransferError("Vui lòng chọn ít nhất 1 sản phẩm."); return; }
    if (Number(transferFromStoreId) === Number(selectedStoreId)) { setTransferError("Kho nguồn và kho đích không được trùng nhau."); return; }

    const req: TransferRequest = {
      fromStoreId: Number(transferFromStoreId),
      items: transferCart.map(c => ({ variantId: c.variantId, quantity: c.quantity }))
    };

    try {
      setTransferSubmitting(true);
      setTransferError("");
      const result = await inventoryService.requestTransfer(req, isAdmin && selectedStoreId ? Number(selectedStoreId) : undefined);

      if (isAdmin) {
        // Admin: tự động duyệt luôn, không cần chờ
        await inventoryService.approveTransfer(result.id);
        setTransferCart([]);
        setTransferSuccess("✅ Chuyển kho thành công! Tồn kho đã được cập nhật ngay lập tức.");
      } else {
        // Store Admin / Nhân viên: gửi yêu cầu chờ Admin duyệt
        setTransferCart([]);
        setTransferSuccess("📨 Yêu cầu chuyển kho đã được gửi! Admin sẽ xem xét và duyệt.");
      }
      await fetchTransferReceipts();
      setTimeout(() => setTransferSuccess(""), 6000);
    } catch (err: any) {
      setTransferError(parseError(err, "Không thể thực hiện chuyển kho."));
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleApproveTransfer = async (id: number) => {
    try {
      await inventoryService.approveTransfer(id);
      fetchTransferReceipts();
    } catch (err: any) {
      alert(err.response?.data?.message || "Không thể duyệt yêu cầu.");
    }
  };

  const handleRejectTransfer = async (id: number) => {
    try {
      await inventoryService.rejectTransfer(id);
      fetchTransferReceipts();
    } catch (err: any) {
      alert(err.response?.data?.message || "Không thể từ chối yêu cầu.");
    }
  };

  if (loading) return <div className="p-8 text-center text-[#64748b]">Đang tải...</div>;

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Nhập Hàng</h1>
          <p className="text-[#64748b]">Tạo phiếu nhập và theo dõi lịch sử nhập kho</p>
        </div>
        <div className="flex bg-[#f1f5f9] rounded-xl p-1 gap-1">
          <button
            onClick={() => setActiveTab("create")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === "create" ? "bg-white text-[#0ea5e9] shadow-sm" : "text-[#64748b] hover:text-[#0f172a]"}`}
          >
            Tạo phiếu nhập
          </button>
          <button
            onClick={() => setActiveTab("transfer")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${activeTab === "transfer" ? "bg-white text-[#f59e0b] shadow-sm" : "text-[#64748b] hover:text-[#0f172a]"}`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            Yêu cầu chuyển kho
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${activeTab === "history" ? "bg-white text-[#0ea5e9] shadow-sm" : "text-[#64748b] hover:text-[#0f172a]"}`}
          >
            <History className="w-4 h-4" />
            Lịch sử nhập
          </button>
        </div>
      </div>

      {/* ===== TAB: TẠO PHIẾU NHẬP ===== */}
      {activeTab === "create" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* CỘT TRÁI: Chọn sản phẩm */}
          <div className="lg:col-span-2 space-y-4">
            {/* Thông tin phiếu nhập */}
            <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm">
              <h2 className="font-bold text-[#0f172a] mb-4">Thông tin phiếu nhập</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-[#475569] block mb-1.5">Nhà cung cấp <span className="text-red-500">*</span></label>
                  <select
                    value={selectedSupplierId}
                    onChange={e => setSelectedSupplierId(Number(e.target.value))}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:border-[#0ea5e9]"
                  >
                    <option value="">-- Chọn nhà cung cấp --</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                {isAdmin && (
                  <div>
                    <label className="text-sm font-medium text-[#475569] block mb-1.5">Chi nhánh nhập <span className="text-red-500">*</span></label>
                    <select
                      value={selectedStoreId}
                      onChange={e => setSelectedStoreId(Number(e.target.value))}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:border-[#0ea5e9]"
                    >
                      <option value="">-- Chọn chi nhánh --</option>
                      {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Danh sách sản phẩm */}
            <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm">
              <h2 className="font-bold text-[#0f172a] mb-4">Chọn sản phẩm & biến thể</h2>
              <div className="space-y-3">
                {products.map(product => (
                  <div key={product.id} className="border border-[#e2e8f0] rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpandedProduct(expandedProduct === product.id ? null : product.id!)}
                      className="w-full flex items-center justify-between p-4 hover:bg-[#f8fafc] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-[#f0f9ff] rounded-lg flex items-center justify-center border border-[#e0f2fe]">
                          <Package className="w-5 h-5 text-[#0ea5e9]" />
                        </div>
                        <div className="text-left">
                          <p className="font-semibold text-[#0f172a]">{product.name}</p>
                          <p className="text-xs text-[#64748b]">{product.variants?.length || 0} biến thể (Size/Màu)</p>
                        </div>
                      </div>
                      {expandedProduct === product.id ? <ChevronUp className="w-4 h-4 text-[#64748b]" /> : <ChevronDown className="w-4 h-4 text-[#64748b]" />}
                    </button>

                    {expandedProduct === product.id && (
                      <div className="border-t border-[#f1f5f9] p-4 bg-[#fafafa]">
                        {product.variants && product.variants.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {product.variants.map(variant => {
                              const inCart = cart.find(c => c.variantId === variant.id);
                              return (
                                <div
                                  key={variant.id}
                                  className={`flex items-center justify-between p-3 rounded-lg border transition-all ${inCart ? "bg-[#f0f9ff] border-[#0ea5e9]/40" : "bg-white border-[#e2e8f0]"}`}
                                >
                                  <div>
                                    <p className="text-sm font-semibold text-[#0f172a]">{variant.size} / {variant.color}</p>
                                    <p className="text-xs text-[#64748b] font-mono">{variant.sku}</p>
                                    <p className="text-xs text-[#0ea5e9] font-medium">{variant.price.toLocaleString('vi-VN')}đ</p>
                                  </div>
                                  {inCart ? (
                                    <div className="flex items-center gap-1">
                                      <button onClick={() => updateQty(variant.id!, -1)} className="w-6 h-6 bg-white border border-[#e2e8f0] rounded-md flex items-center justify-center hover:bg-[#f1f5f9]">
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <span className="w-6 text-center font-bold text-sm">{inCart.quantity}</span>
                                      <button onClick={() => updateQty(variant.id!, 1)} className="w-6 h-6 bg-[#0ea5e9] text-white rounded-md flex items-center justify-center hover:bg-[#0284c7]">
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button onClick={() => addVariantToCart(product, variant)} className="text-xs bg-[#0ea5e9] hover:bg-[#0284c7] text-white px-3 py-1.5 rounded-lg font-medium transition-colors">
                                      + Thêm
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-sm text-[#64748b] text-center py-2">Sản phẩm này chưa có biến thể (Size/Màu).</p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {products.length === 0 && (
                  <p className="text-center text-[#64748b] py-4">Chưa có sản phẩm nào trong hệ thống.</p>
                )}
              </div>
            </div>
          </div>

          {/* CỘT PHẢI: Tóm tắt phiếu nhập */}
          <div className="space-y-4">
            <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 sticky top-6 shadow-sm">
              <h2 className="font-bold text-[#0f172a] mb-4">Tóm Tắt Phiếu Nhập</h2>

              {successMsg && (
                <div className="mb-4 p-3 bg-[#ecfdf5] border border-[#a7f3d0] text-[#10b981] rounded-xl text-sm flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  {successMsg}
                </div>
              )}
              {errorMsg && (
                <div className="mb-4 p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm flex items-start gap-2">
                  <X className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  {errorMsg}
                </div>
              )}

              {cart.length === 0 ? (
                <div className="text-center py-8">
                  <div className="w-16 h-16 bg-[#f0f9ff] rounded-2xl flex items-center justify-center mx-auto mb-3 border border-[#e0f2fe]">
                    <Package className="w-8 h-8 text-[#0ea5e9]" />
                  </div>
                  <p className="text-[#64748b] text-sm">Chưa có sản phẩm nào được chọn</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="max-h-[350px] overflow-y-auto space-y-2 pr-1">
                    {cart.map(item => (
                      <div key={item.variantId} className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <p className="text-sm font-medium text-[#0f172a]">{item.productName}</p>
                            <p className="text-xs text-[#64748b]">{item.size} / {item.color}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button onClick={() => updateQty(item.variantId, -1)} className="w-5 h-5 bg-white border border-[#e2e8f0] rounded text-[#475569] flex items-center justify-center hover:bg-[#f1f5f9]">
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-bold text-sm">{item.quantity}</span>
                            <button onClick={() => updateQty(item.variantId, 1)} className="w-5 h-5 bg-[#0ea5e9] text-white rounded flex items-center justify-center hover:bg-[#0284c7]">
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-sm pt-2 border-t border-[#f1f5f9]">
                          <span className="text-[#64748b]">Đơn giá nhập:</span>
                          <div className="flex items-center">
                            <input
                              type="number"
                              min="0"
                              value={item.price || 0}
                              onChange={(e) => updatePrice(item.variantId, Number(e.target.value))}
                              className="w-24 text-right bg-white border border-[#e2e8f0] rounded-md px-2 py-1 text-[#0f172a] focus:outline-none focus:border-[#0ea5e9] font-medium"
                            />
                            <span className="ml-1.5 text-[#64748b] font-medium">đ</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-[#e2e8f0] pt-3 space-y-2">
                    <div className="flex justify-between text-sm text-[#64748b]">
                      <span>Tổng số lượng:</span>
                      <span className="font-bold text-[#0f172a]">{totalItems} sản phẩm</span>
                    </div>
                    <div className="flex justify-between text-sm text-[#64748b]">
                      <span>Tổng tiền nhập:</span>
                      <span className="font-bold text-[#0ea5e9] text-base">{totalValue.toLocaleString('vi-VN')} đ</span>
                    </div>
                  </div>

                  <GlowButton variant="primary" className="w-full" onClick={handleSubmit}>
                    {submitting ? "Đang xử lý..." : "✓ Xác Nhận Nhập Hàng"}
                  </GlowButton>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== TAB: YÊU CẦU CHUYỂN KHO ===== */}
      {activeTab === "transfer" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Cột trái: Chọn kho nguồn & sản phẩm */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm">
              <h2 className="font-bold text-[#0f172a] mb-1">{isAdmin ? "Chuyển hàng giữa các kho" : "Yêu cầu chuyển hàng từ kho khác"}</h2>
              <p className="text-sm text-[#64748b] mb-4">
                {isAdmin
                  ? "Admin có thể chuyển hàng trực tiếp giữa các chi nhánh, tồn kho sẽ được cập nhật ngay lập tức."
                  : "Khi chi nhánh không đủ hàng, gửi yêu cầu lấy từ kho của chi nhánh khác. Admin sẽ duyệt và hàng sẽ được cộng vào kho của bạn."
                }
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-[#475569] block mb-1.5">{isAdmin ? "Kho xuất hàng (trừ tồn kho)" : "Kho nguồn (lấy hàng từ)"} <span className="text-red-500">*</span></label>
                  <select
                    value={transferFromStoreId}
                    onChange={e => { setTransferFromStoreId(Number(e.target.value)); setTransferCart([]); }}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:border-[#f59e0b]"
                  >
                    <option value="">-- Chọn kho nguồn --</option>
                    {stores.filter(s => s.id !== Number(selectedStoreId)).map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                {isAdmin && (
                  <div>
                    <label className="text-sm font-medium text-[#475569] block mb-1.5">Chi nhánh nhận hàng <span className="text-red-500">*</span></label>
                    <select
                      value={selectedStoreId}
                      onChange={e => setSelectedStoreId(Number(e.target.value))}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:border-[#f59e0b]"
                    >
                      <option value="">-- Chọn chi nhánh nhận --</option>
                      {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Sản phẩm cần chuyển */}
            <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm">
              <h2 className="font-bold text-[#0f172a] mb-4">Chọn sản phẩm cần bổ sung</h2>
              {!transferFromStoreId ? (
                <p className="text-sm text-[#64748b] text-center py-4">Vui lòng chọn kho nguồn để xem sản phẩm của kho đó.</p>
              ) : (
                <div className="space-y-3">
                  {transferProducts.map(product => (
                    <div key={product.id} className="border border-[#e2e8f0] rounded-xl overflow-hidden">
                      <button
                        onClick={() => setExpandedTransferProduct(expandedTransferProduct === product.id ? null : product.id!)}
                        className="w-full flex items-center justify-between p-4 hover:bg-[#fffbeb] transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-[#fffbeb] rounded-lg flex items-center justify-center border border-[#fde68a]">
                            <Package className="w-5 h-5 text-[#f59e0b]" />
                          </div>
                          <div className="text-left">
                            <p className="font-semibold text-[#0f172a]">{product.name}</p>
                            <p className="text-xs text-[#64748b]">{product.variants?.length || 0} biến thể</p>
                          </div>
                        </div>
                        {expandedTransferProduct === product.id ? <ChevronUp className="w-4 h-4 text-[#64748b]" /> : <ChevronDown className="w-4 h-4 text-[#64748b]" />}
                      </button>
                      {expandedTransferProduct === product.id && (
                        <div className="border-t border-[#f1f5f9] p-4 bg-[#fafafa]">
                          {product.variants && product.variants.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {product.variants.map(variant => {
                                const inCart = transferCart.find(c => c.variantId === variant.id);
                                const stock = transferInventoryMap.get(variant.id!) || 0;
                                const isOutOfStock = stock <= 0;

                                return (
                                  <div key={variant.id} className={`flex items-center justify-between p-3 rounded-lg border transition-all ${inCart ? "bg-[#fffbeb] border-[#f59e0b]/50" : "bg-white border-[#e2e8f0]"}`}>
                                    <div>
                                      <p className="text-sm font-semibold text-[#0f172a]">{variant.size} / {variant.color}</p>
                                      <p className="text-xs text-[#64748b] font-mono">{variant.sku}</p>
                                      <p className="text-xs text-[#f59e0b] font-semibold mt-1">Tồn kho nguồn: {stock}</p>
                                    </div>
                                    {inCart ? (
                                      <div className="flex items-center gap-1">
                                        <button onClick={() => updateTransferQty(variant.id!, -1)} className="w-6 h-6 bg-white border border-[#e2e8f0] rounded-md flex items-center justify-center">
                                          <Minus className="w-3 h-3" />
                                        </button>
                                        <span className="w-6 text-center font-bold text-sm">{inCart.quantity}</span>
                                        <button
                                          onClick={() => updateTransferQty(variant.id!, 1)}
                                          disabled={inCart.quantity >= stock}
                                          className="w-6 h-6 bg-[#f59e0b] text-white disabled:bg-[#fde68a] disabled:text-[#d97706]/50 rounded-md flex items-center justify-center"
                                        >
                                          <Plus className="w-3 h-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        onClick={() => addVariantToTransferCart(product, variant)}
                                        disabled={isOutOfStock}
                                        className="text-xs bg-[#f59e0b] hover:bg-[#d97706] disabled:bg-slate-200 disabled:text-slate-400 text-white px-3 py-1.5 rounded-lg font-medium transition-colors"
                                      >
                                        {isOutOfStock ? "Hết hàng" : "+ Thêm"}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-sm text-[#64748b] text-center py-2">Sản phẩm này chưa có biến thể.</p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {transferProducts.length === 0 && (
                    <p className="text-sm text-[#64748b] text-center py-4">Kho nguồn này chưa có sản phẩm nào.</p>
                  )}
                </div>
              )}
            </div>

            {/* Danh sách chờ duyệt (Admin) */}
            {isAdmin && (
              <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm">
                <h2 className="font-bold text-[#0f172a] mb-4">Phiếu chuyển kho đang chờ duyệt</h2>
                <div className="space-y-3">
                  {transferReceipts.map((r: ImportReceipt) => (
                    <div key={r.id} className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 p-4 bg-[#fffbeb] border border-[#fde68a] rounded-xl">
                      <div className="space-y-1">
                        <p className="font-semibold text-[#0f172a]">Phiếu #{r.id}</p>
                        <p className="text-sm text-[#64748b]">Loại: {getReceiptTypeLabel(r)}</p>
                        <p className="text-sm text-[#64748b]">Từ: {formatReceiptSource(r)}</p>
                        <p className="text-sm text-[#64748b]">Đến: {formatReceiptDestination(r)}</p>
                        <p className="text-sm text-[#64748b]">Người yêu cầu: {r.createdByUserName || "-"}</p>
                        <p className="text-sm text-[#64748b]">Hàng: {formatReceiptItems(r)}</p>
                        {r.notes && <p className="text-sm text-[#64748b]">Ghi chú: {r.notes}</p>}
                        <p className="text-sm text-[#64748b]">Ngày: {r.createdAt ? new Date(r.createdAt).toLocaleDateString('vi-VN') : "-"}</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => handleApproveTransfer(r.id)} className="flex items-center gap-1.5 bg-[#10b981] hover:bg-[#059669] text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors">
                          <Check className="w-4 h-4" /> Duyệt
                        </button>
                        <button onClick={() => handleRejectTransfer(r.id)} className="flex items-center gap-1.5 bg-[#ef4444] hover:bg-[#dc2626] text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors">
                          <X className="w-4 h-4" /> Từ chối
                        </button>
                      </div>
                    </div>
                  ))}
                  {transferReceipts.length === 0 && (
                    <p className="text-center text-[#64748b] py-4 text-sm">Không có phiếu chuyển kho nào đang chờ duyệt.</p>
                  )}
                </div>
              </div>
            )}

            {/* 2 Section cho STORE_ADMIN */}
            {!isAdmin && (() => {
              const csId = selectedStoreId ? Number(selectedStoreId) : null;
              const needsApproval = transferReceipts.filter(r => r.status === "PENDING" && csId && Number(r.fromStoreId) === csId);
              const sentRequests = transferReceipts.filter(r => csId && Number(r.storeId) === csId && r.fromStoreId != null);
              return (
                <>
                  <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm">
                    <h2 className="font-bold text-[#0f172a] mb-1">Phiếu chờ duyệt từ chi nhánh tôi</h2>
                    <p className="text-xs text-[#64748b] mb-4">Chi nhánh khác yêu cầu lấy hàng từ kho bạn – cần bạn duyệt.</p>
                    <div className="space-y-3">
                      {needsApproval.map((r: ImportReceipt) => (
                        <div key={r.id} className="p-4 bg-[#fffbeb] border border-[#fde68a] rounded-xl space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <p className="font-semibold text-[#0f172a]">Phiếu #{r.id} → <span className="font-normal text-[#64748b]">{r.storeName || `#${r.storeId}`}</span></p>
                            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#fffbeb] text-[#f59e0b]">Chờ duyệt</span>
                          </div>
                          <p className="text-sm text-[#64748b]">Hàng: <span className="font-medium text-[#0f172a]">{formatReceiptItems(r)}</span></p>
                          {r.notes && <p className="text-sm text-[#64748b]">Ghi chú: <span className="font-medium text-[#0f172a]">{r.notes}</span></p>}
                          <div className="flex gap-2 pt-1">
                            <button onClick={() => handleApproveTransfer(r.id)} className="flex items-center gap-1.5 bg-[#10b981] hover:bg-[#059669] text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"><Check className="w-4 h-4" /> Duyệt</button>
                            <button onClick={() => handleRejectTransfer(r.id)} className="flex items-center gap-1.5 bg-[#ef4444] hover:bg-[#dc2626] text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"><X className="w-4 h-4" /> Từ chối</button>
                          </div>
                        </div>
                      ))}
                      {needsApproval.length === 0 && <p className="text-center text-[#64748b] py-4 text-sm">Chưa có phiếu nào cần bạn duyệt.</p>}
                    </div>
                  </div>
                  <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-sm mt-4">
                    <h2 className="font-bold text-[#0f172a] mb-1">Phiếu tôi đã gửi yêu cầu</h2>
                    <p className="text-xs text-[#64748b] mb-4">Yêu cầu bổ sung hàng bạn đã gửi – theo dõi trạng thái.</p>
                    <div className="space-y-3">
                      {sentRequests.map((r: ImportReceipt) => (
                        <div key={`sent-${r.id}`} className="p-4 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <p className="font-semibold text-[#0f172a]">Phiếu #{r.id} ← <span className="font-normal text-[#64748b]">{r.fromStoreName || `#${r.fromStoreId}`}</span></p>
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${getStatusClass(r.status)}`}>{getStatusLabel(r.status)}</span>
                          </div>
                          <p className="text-sm text-[#64748b]">Ngày gửi: <span className="font-medium text-[#0f172a]">{r.createdAt ? new Date(r.createdAt).toLocaleDateString('vi-VN') : "-"}</span></p>
                          <p className="text-sm text-[#64748b]">Hàng: <span className="font-medium text-[#0f172a]">{formatReceiptItems(r)}</span></p>
                          {r.notes && <p className="text-sm text-[#64748b]">Ghi chú: <span className="font-medium text-[#0f172a]">{r.notes}</span></p>}
                          {r.rejectionReason && <p className="text-sm text-[#ef4444]">Lý do từ chối: {r.rejectionReason}</p>}
                        </div>
                      ))}
                      {sentRequests.length === 0 && <p className="text-center text-[#64748b] py-4 text-sm">Bạn chưa gửi yêu cầu bổ sung hàng nào.</p>}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Cột phải: Tóm tắt yêu cầu */}
          <div>
            <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 sticky top-6 shadow-sm">
              <h2 className="font-bold text-[#0f172a] mb-4">Tóm tắt yêu cầu</h2>
              {transferSuccess && (
                <div className="mb-4 p-3 bg-[#ecfdf5] border border-[#a7f3d0] text-[#10b981] rounded-xl text-sm flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  {transferSuccess}
                </div>
              )}
              {transferError && (
                <div className="mb-4 p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm flex items-start gap-2">
                  <X className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  {transferError}
                </div>
              )}
              {transferCart.length === 0 ? (
                <div className="text-center py-8">
                  <div className="w-16 h-16 bg-[#fffbeb] rounded-2xl flex items-center justify-center mx-auto mb-3 border border-[#fde68a]">
                    <ArrowLeftRight className="w-8 h-8 text-[#f59e0b]" />
                  </div>
                  <p className="text-[#64748b] text-sm">Chưa có sản phẩm nào được chọn</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="max-h-[350px] overflow-y-auto space-y-2 pr-1">
                    {transferCart.map(item => (
                      <div key={item.variantId} className="p-3 bg-[#fffbeb] rounded-xl border border-[#fde68a]">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-sm font-medium text-[#0f172a]">{item.productName}</p>
                            <p className="text-xs text-[#64748b]">{item.size} / {item.color}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button onClick={() => updateTransferQty(item.variantId, -1)} className="w-5 h-5 bg-white border border-[#e2e8f0] rounded text-[#475569] flex items-center justify-center">
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-bold text-sm">{item.quantity}</span>
                            <button onClick={() => updateTransferQty(item.variantId, 1)} className="w-5 h-5 bg-[#f59e0b] text-white rounded flex items-center justify-center">
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[#e2e8f0] pt-3">
                    <div className="flex justify-between text-sm text-[#64748b] mb-3">
                      <span>Tổng số lượng:</span>
                      <span className="font-bold text-[#0f172a]">{transferCart.reduce((s, c) => s + c.quantity, 0)} sản phẩm</span>
                    </div>
                  </div>
                  <button
                    onClick={handleTransferSubmit}
                    disabled={transferSubmitting}
                    className="w-full bg-[#f59e0b] hover:bg-[#d97706] disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                    {transferSubmitting
                      ? "Đang xử lý..."
                      : isAdmin
                        ? "⚡ Chuyển kho ngay"
                        : "📨 Gửi yêu cầu chuyển kho"
                    }
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ===== TAB: LỊCH SỬ NHẬP ===== */}
      {activeTab === "history" && (
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
          {isAdmin && (
            <div className="p-4 border-b border-[#e2e8f0] bg-[#f8fafc] flex items-center gap-3">
              <label className="text-sm font-medium text-[#475569] whitespace-nowrap">Xem lịch sử của:</label>
              <select
                value={historyStoreId}
                onChange={e => setHistoryStoreId(Number(e.target.value))}
                className="bg-white border border-[#e2e8f0] text-[#0f172a] font-medium rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-[#0ea5e9]"
              >
                {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Mã phiếu</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Loại</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Nguồn</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Đến</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Mặt hàng</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Người tạo</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Trạng thái</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Ngày tạo</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map(r => (
                  <tr key={r.id} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                    <td className="py-4 px-6 font-mono text-[#0ea5e9] font-semibold whitespace-nowrap">#{r.id}</td>
                    <td className="py-4 px-6 text-[#475569] whitespace-nowrap">
                      {getReceiptTypeLabel(r, historyStoreId ? Number(historyStoreId) : getCurrentStoreId())}
                    </td>
                    <td className={`py-4 px-6 whitespace-nowrap ${
                      historyStoreId && Number(r.fromStoreId) === Number(historyStoreId)
                        ? "text-[#0ea5e9] font-bold"
                        : "text-[#475569] font-medium"
                    }`}>
                      {formatReceiptSource(r)}
                    </td>
                    <td className={`py-4 px-6 whitespace-nowrap ${
                      historyStoreId && Number(r.storeId) === Number(historyStoreId)
                        ? "text-[#0ea5e9] font-bold"
                        : "text-[#475569]"
                    }`}>
                      {formatReceiptDestination(r)}
                    </td>
                    <td className="py-4 px-6 text-[#475569] min-w-[280px] whitespace-normal leading-relaxed">{formatReceiptItems(r)}</td>
                    <td className="py-4 px-6 text-[#475569] whitespace-nowrap">{r.createdByUserName || "-"}</td>
                    <td className="py-4 px-6 whitespace-nowrap">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${getStatusClass(r.status)}`}>
                        {getStatusLabel(r.status)}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-[#475569] text-sm whitespace-nowrap">
                      {r.createdAt ? new Date(r.createdAt).toLocaleDateString('vi-VN') : "-"}
                    </td>
                  </tr>
                ))}
                {receipts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center">
                      <p className="text-[#0f172a] font-medium text-lg mb-1">Chưa có dữ liệu</p>
                      <p className="text-[#64748b] text-sm">Hiện tại chưa có phiếu nhập hàng hoặc chuyển kho nào được ghi nhận.</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
