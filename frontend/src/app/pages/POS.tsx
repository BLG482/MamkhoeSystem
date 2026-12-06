import { useState, useEffect, useMemo } from "react";
import { Search, ShoppingCart, Plus, Minus, X, CheckCircle, CreditCard, Banknote, User as UserIcon, QrCode } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import { SepayQRModal } from "../components/SepayQRModal";
import productService, { Product } from "../../services/productService";
import inventoryService from "../../services/inventoryService";
import customerService from "../../services/customerService";
import orderService, { OrderRequest } from "../../services/orderService";
import paymentService from "../../services/paymentService";
import { resolveStoreId } from "../../utils/storeResolver";

interface PosVariant {
  id: number;
  productId: number;
  productName: string;
  sku: string;
  size: string;
  color: string;
  price: number;
  stockQuantity: number;
  imageUrl: string;
}

interface CartItem extends PosVariant {
  cartQuantity: number;
}

export function POS() {
  const [storeId, setStoreId] = useState<number | undefined>();
  const [posVariants, setPosVariants] = useState<PosVariant[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Cart state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "BANK_TRANSFER">("CASH");
  const [pointsToUse, setPointsToUse] = useState<number>(0);

  // UI state
  const [searchQuery, setSearchQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // State cho QR modal
  const [qrOrderId, setQrOrderId] = useState<number | null>(null);
  const [qrAmount, setQrAmount] = useState<number>(0);

  const parseError = (err: any, fallback: string): string => {
    const data = err?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (typeof data === 'object') return data.message || data.error || fallback;
    return fallback;
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const currentStoreId = await resolveStoreId();
      setStoreId(currentStoreId);

      if (!currentStoreId) {
        setLoading(false);
        return;
      }

      // Fetch products, inventory, and customers concurrently
      const [productsData, inventoryData, customersData] = await Promise.all([
        productService.getAvailableProducts(currentStoreId),
        inventoryService.getInventory(currentStoreId),
        customerService.getAllCustomers()
      ]);

      setCustomers(customersData);

      // Create a lookup for inventory quantity by variantId
      const inventoryMap = new Map<number, number>();
      inventoryData.forEach((inv: any) => {
        inventoryMap.set(inv.variantId, inv.quantity);
      });

      // Flatten products into sellable variants
      const variants: PosVariant[] = [];
      productsData.forEach((p: Product) => {
        const imageUrl = p.images && p.images.length > 0
          ? (p.images.find(img => img.isPrimary)?.imageUrl || p.images[0].imageUrl)
          : `https://placehold.co/100x100/e0f2fe/0ea5e9?text=${p.name.substring(0, 2)}`;

        p.variants?.forEach(v => {
          const stock = inventoryMap.get(v.id!) || 0;
          if (stock > 0) {
            variants.push({
              id: v.id!,
              productId: p.id!,
              productName: p.name,
              sku: v.sku,
              size: v.size,
              color: v.color,
              price: v.price,
              stockQuantity: stock,
              imageUrl: v.imageUrl || imageUrl
            });
          }
        });
      });

      setPosVariants(variants);
    } catch (err) {
      console.error("Lỗi khi tải dữ liệu POS:", err);
      setErrorMsg("Không thể tải dữ liệu bán hàng. Vui lòng thử lại sau.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredVariants = useMemo(() => {
    if (!searchQuery.trim()) return posVariants;
    const lowerQuery = searchQuery.toLowerCase();
    return posVariants.filter(v =>
      v.productName.toLowerCase().includes(lowerQuery) ||
      v.sku.toLowerCase().includes(lowerQuery)
    );
  }, [posVariants, searchQuery]);

  const filteredCustomers = useMemo(() => {
    const keyword = customerQuery.trim().toLowerCase();
    if (!keyword) return customers.slice(0, 8);

    return customers
      .filter(c => {
        const fullName = String(c.fullName || "").toLowerCase();
        const phone = String(c.phone || "").toLowerCase();
        const email = String(c.email || "").toLowerCase();
        return fullName.includes(keyword) || phone.includes(keyword) || email.includes(keyword);
      })
      .slice(0, 8);
  }, [customers, customerQuery]);

  const addToCart = (variant: PosVariant) => {
    setCart(prev => {
      const existing = prev.find(item => item.id === variant.id);
      if (existing) {
        if (existing.cartQuantity >= variant.stockQuantity) return prev; // Cannot exceed stock
        return prev.map(item => item.id === variant.id ? { ...item, cartQuantity: item.cartQuantity + 1 } : item);
      }
      return [...prev, { ...variant, cartQuantity: 1 }];
    });
  };

  const updateQuantity = (variantId: number, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === variantId) {
        const newQty = item.cartQuantity + delta;
        if (newQty > 0 && newQty <= item.stockQuantity) {
          return { ...item, cartQuantity: newQty };
        }
      }
      return item;
    }));
  };

  const removeFromCart = (variantId: number) => {
    setCart(prev => prev.filter(item => item.id !== variantId));
  };

  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.cartQuantity), 0);
  const discount = pointsToUse * 10000;
  const total = Math.max(0, subtotal - discount);

  const selectedCustomer = customers.find(c => c.id === Number(selectedCustomerId));
  const maxPointsAvailable = selectedCustomer ? selectedCustomer.loyaltyPoints : 0;

  const selectGuestCustomer = () => {
    setSelectedCustomerId("");
    setCustomerQuery("");
    setPointsToUse(0);
    setCustomerDropdownOpen(false);
  };

  const selectCustomer = (customer: any) => {
    setSelectedCustomerId(customer.id);
    setCustomerQuery(`${customer.fullName}${customer.phone ? ` - ${customer.phone}` : ""}`);
    setPointsToUse(0);
    setCustomerDropdownOpen(false);
  };

  const handleCheckout = async () => {
    if (!storeId) { setErrorMsg("Lỗi: Không tìm thấy ID chi nhánh."); return; }
    if (cart.length === 0) { setErrorMsg("Giỏ hàng đang trống."); return; }
    if (pointsToUse > maxPointsAvailable) { setErrorMsg("Số điểm sử dụng vượt quá điểm hiện có của khách."); return; }

    const req: OrderRequest = {
      storeId: storeId,
      customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
      paymentMethod: paymentMethod === "BANK_TRANSFER" ? "SEPAY" : paymentMethod,
      pointsToUse: pointsToUse,
      items: cart.map(item => ({
        variantId: item.id,
        quantity: item.cartQuantity
      }))
    };

    try {
      setSubmitting(true);
      setErrorMsg("");

      // 1. Tạo đơn hàng
      const order = await orderService.createOrder(req);

      if (paymentMethod === "BANK_TRANSFER") {
        // 2a. Thanh toán QR → mở modal, chờ webhook SePay xác nhận
        setQrOrderId(order.id);
        setQrAmount(order.finalAmount);
        setSubmitting(false);
        return;
      }

      // 2b. Tiền mặt → xác nhận ngay
      await paymentService.initiatePayment(order.id, "CASH");
      setSuccessMsg(`Thanh toán thành công đơn hàng #${order.id}!`);
      setCart([]);
      setSelectedCustomerId("");
      setCustomerQuery("");
      setPointsToUse(0);
      await loadData();
      setTimeout(() => setSuccessMsg(""), 5000);
    } catch (err) {
      setErrorMsg(parseError(err, "Thanh toán thất bại."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQrSuccess = async () => {
    setQrOrderId(null);
    setSuccessMsg(`Thanh toán QR thành công đơn hàng #${qrOrderId}!`);
    setCart([]);
    setSelectedCustomerId("");
    setCustomerQuery("");
    setPointsToUse(0);
    setPaymentMethod("CASH");
    await loadData();
    setTimeout(() => setSuccessMsg(""), 5000);
  };

  if (loading && posVariants.length === 0) {
    return <div className="p-8 text-center text-[#64748b]">Đang tải giao diện POS...</div>;
  }

  if (!storeId) {
    return <div className="p-8 text-center text-red-500">Lỗi: Tài khoản của bạn không thuộc chi nhánh nào hợp lệ.</div>;
  }

  return (
    <>
    <div className="max-w-[1600px] mx-auto h-[calc(100vh-6rem)] flex flex-col md:flex-row gap-6">

      {/* ===== CỘT TRÁI: SẢN PHẨM ===== */}
      <div className="flex-1 flex flex-col bg-white border border-[#e2e8f0] rounded-2xl shadow-sm overflow-hidden h-full">
        {/* Header & Search */}
        <div className="p-4 border-b border-[#e2e8f0] bg-[#f8fafc]">
          <h2 className="text-xl font-bold text-[#0f172a] mb-4">Bán Hàng (POS)</h2>
          <div className="relative">
            <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" />
            <input
              type="text"
              placeholder="Tìm theo tên sản phẩm hoặc mã SKU..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#e2e8f0] rounded-xl text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
            />
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto p-4 bg-[#f1f5f9]">
          {filteredVariants.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-[#64748b]">
              <ShoppingCart className="w-12 h-12 mb-3 text-[#cbd5e1]" />
              <p>Không tìm thấy sản phẩm nào trong kho.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredVariants.map(variant => (
                <button
                  key={variant.id}
                  onClick={() => addToCart(variant)}
                  disabled={variant.stockQuantity <= 0}
                  className="bg-white border border-[#e2e8f0] rounded-xl overflow-hidden hover:border-[#0ea5e9]/50 hover:shadow-md transition-all group flex flex-col text-left relative"
                >
                  <div className="aspect-square bg-[#f8fafc] w-full overflow-hidden">
                    <img src={variant.imageUrl} alt={variant.productName} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="font-semibold text-[#0f172a] line-clamp-2 text-sm mb-1">{variant.productName}</p>
                      <div className="flex flex-wrap gap-1 mb-2">
                        <span className="px-1.5 py-0.5 bg-[#f1f5f9] text-[#475569] text-[10px] font-medium rounded border border-[#e2e8f0]">{variant.size}</span>
                        <span className="px-1.5 py-0.5 bg-[#f1f5f9] text-[#475569] text-[10px] font-medium rounded border border-[#e2e8f0]">{variant.color}</span>
                        <span className="px-1.5 py-0.5 bg-[#f0f9ff] text-[#0ea5e9] text-[10px] font-medium rounded border border-[#bae6fd]">{variant.sku}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <p className="text-[#0ea5e9] font-bold text-sm">{variant.price.toLocaleString('vi-VN')}đ</p>
                      <p className="text-xs text-[#64748b] bg-[#f8fafc] px-2 py-1 rounded-md border border-[#e2e8f0]">Kho: {variant.stockQuantity}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ===== CỘT PHẢI: GIỎ HÀNG & THANH TOÁN ===== */}
      <div className="w-full md:w-[400px] xl:w-[450px] flex flex-col bg-white border border-[#e2e8f0] rounded-2xl shadow-sm h-full overflow-hidden">
        <div className="p-4 border-b border-[#e2e8f0] bg-[#f8fafc]">
          <h2 className="text-lg font-bold text-[#0f172a] flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-[#0ea5e9]" />
            Giỏ Hàng
            {cart.length > 0 && <span className="bg-[#0ea5e9] text-white text-xs px-2 py-0.5 rounded-full ml-auto">{cart.reduce((a, b) => a + b.cartQuantity, 0)}</span>}
          </h2>
        </div>

        {/* Notifications */}
        {errorMsg && (
          <div className="m-4 mb-0 p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm flex items-start gap-2">
            <X className="w-4 h-4 mt-0.5 shrink-0" onClick={() => setErrorMsg("")} />
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="m-4 mb-0 p-3 bg-[#ecfdf5] border border-[#a7f3d0] text-[#10b981] rounded-xl text-sm flex items-start gap-2">
            <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" />
            {successMsg}
          </div>
        )}

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-[#64748b]">
              <p>Chưa có sản phẩm trong giỏ</p>
            </div>
          ) : (
            cart.map(item => (
              <div key={item.id} className="flex gap-3 p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl">
                <div className="w-16 h-16 rounded-lg overflow-hidden border border-[#e2e8f0] flex-shrink-0">
                  <img src={item.imageUrl} alt={item.productName} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start mb-1">
                    <p className="font-semibold text-sm text-[#0f172a] truncate pr-2">{item.productName}</p>
                    <button onClick={() => removeFromCart(item.id)} className="text-[#94a3b8] hover:text-[#ef4444] transition-colors p-1 -mr-1 -mt-1">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="text-xs text-[#64748b] mb-2">{item.size} / {item.color}</div>
                  <div className="flex items-center justify-between">
                    <p className="text-[#0ea5e9] font-bold text-sm">{item.price.toLocaleString('vi-VN')}đ</p>
                    <div className="flex items-center gap-1 bg-white border border-[#e2e8f0] rounded-lg p-0.5">
                      <button onClick={() => updateQuantity(item.id, -1)} className="w-6 h-6 flex items-center justify-center hover:bg-[#f1f5f9] text-[#475569] rounded-md"><Minus className="w-3 h-3" /></button>
                      <span className="w-6 text-center text-sm font-bold text-[#0f172a]">{item.cartQuantity}</span>
                      <button onClick={() => updateQuantity(item.id, 1)} className="w-6 h-6 flex items-center justify-center hover:bg-[#f1f5f9] text-[#475569] rounded-md"><Plus className="w-3 h-3" /></button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Checkout Section */}
        <div className="border-t border-[#e2e8f0] bg-[#f8fafc] p-4 space-y-4">

          {/* Customer Selection */}
          <div>
            <label className="text-xs font-semibold text-[#475569] uppercase tracking-wider mb-2 flex items-center gap-1">
              <UserIcon className="w-3 h-3" /> Khách hàng
            </label>
            <div
              className="relative"
              onBlur={() => setTimeout(() => setCustomerDropdownOpen(false), 120)}
            >
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" />
              <input
                type="text"
                value={customerQuery}
                onChange={e => {
                  setCustomerQuery(e.target.value);
                  setSelectedCustomerId("");
                  setPointsToUse(0);
                  setCustomerDropdownOpen(true);
                }}
                onFocus={() => setCustomerDropdownOpen(true)}
                placeholder="Khách vãng lai hoặc tìm tên / SĐT..."
                className="w-full bg-white border border-[#e2e8f0] rounded-xl pl-9 pr-3 py-2.5 text-[#0f172a] text-sm placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
              />

              {customerDropdownOpen && (
                <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-[#e2e8f0] bg-white shadow-xl">
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); selectGuestCustomer(); }}
                    className={`w-full px-3 py-2.5 text-left text-sm transition-colors hover:bg-[#f0f9ff] ${
                      selectedCustomerId === "" ? "bg-[#f0f9ff] text-[#0ea5e9]" : "text-[#0f172a]"
                    }`}
                  >
                    <span className="block font-semibold">Khách vãng lai</span>
                    <span className="text-xs text-[#64748b]">Không tích điểm</span>
                  </button>

                  {filteredCustomers.length > 0 ? (
                    <div className="max-h-64 overflow-y-auto border-t border-[#f1f5f9]">
                      {filteredCustomers.map(c => (
                        <button
                          type="button"
                          key={c.id}
                          disabled={c.isActive === false}
                          onMouseDown={(e) => { 
                            e.preventDefault(); 
                            if (c.isActive !== false) selectCustomer(c); 
                          }}
                          className={`w-full px-3 py-2.5 text-left transition-colors ${
                            c.isActive === false 
                              ? "opacity-50 cursor-not-allowed bg-gray-50" 
                              : "hover:bg-[#f8fafc]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="block truncate text-sm font-semibold text-[#0f172a]">{c.fullName}</span>
                            {c.isActive === false && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-red-100 text-red-600">
                                Bị khóa
                              </span>
                            )}
                          </div>
                          <span className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[#64748b]">
                            <span className="truncate">{c.phone || c.email || "Chưa có SĐT"}</span>
                            <span className="shrink-0 font-semibold text-[#0ea5e9]">{c.loyaltyPoints || 0} điểm</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="border-t border-[#f1f5f9] px-3 py-3 text-sm text-[#64748b]">
                      Không tìm thấy khách hàng phù hợp.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Points Usage */}
          {selectedCustomer && selectedCustomer.loyaltyPoints > 0 && (
            <div className="flex items-center justify-between bg-white border border-[#e2e8f0] rounded-xl p-2.5">
              <span className="text-sm text-[#475569]">Dùng điểm (Max: {selectedCustomer.loyaltyPoints})</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  pattern="[0-9]*"
                  value={pointsToUse}
                  onChange={e => {
                    const valStr = e.target.value.replace(/[^0-9]/g, "");
                    const val = valStr ? Number(valStr) : 0;
                    if (val <= selectedCustomer.loyaltyPoints) {
                      setPointsToUse(val);
                    }
                  }}
                  className="w-24 text-center border border-[#e2e8f0] rounded-xl px-3 py-2 text-sm font-bold text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all bg-[#f8fafc]"
                />
              </div>
            </div>
          )}

          {/* Payment Method */}
          <div className="flex gap-2">
            <button
              onClick={() => setPaymentMethod("CASH")}
              className={`flex-1 py-2 rounded-xl text-sm font-medium border flex items-center justify-center gap-2 transition-all ${paymentMethod === "CASH" ? "bg-[#f0f9ff] border-[#0ea5e9] text-[#0ea5e9]" : "bg-white border-[#e2e8f0] text-[#64748b] hover:bg-[#f8fafc]"}`}
            >
              <Banknote className="w-4 h-4" /> Tiền mặt
            </button>
            <button
              onClick={() => setPaymentMethod("BANK_TRANSFER")}
              className={`flex-1 py-2 rounded-xl text-sm font-medium border flex items-center justify-center gap-2 transition-all ${paymentMethod === "BANK_TRANSFER" ? "bg-[#f0f9ff] border-[#0ea5e9] text-[#0ea5e9]" : "bg-white border-[#e2e8f0] text-[#64748b] hover:bg-[#f8fafc]"}`}
            >
              <QrCode className="w-4 h-4" /> Quét QR
            </button>
          </div>

          {/* Totals */}
          <div className="space-y-1.5 pt-2">
            <div className="flex justify-between text-sm text-[#64748b]">
              <span>Tạm tính:</span>
              <span className="font-semibold text-[#0f172a]">{subtotal.toLocaleString('vi-VN')}đ</span>
            </div>
            {pointsToUse > 0 && (
              <div className="flex justify-between text-sm text-[#10b981]">
                <span>Giảm giá (Điểm):</span>
                <span className="font-semibold">- {discount.toLocaleString('vi-VN')}đ</span>
              </div>
            )}
            <div className="flex justify-between text-base pt-2 border-t border-[#e2e8f0]">
              <span className="font-bold text-[#0f172a]">Tổng thanh toán:</span>
              <span className="font-bold text-[#0ea5e9] text-xl">{total.toLocaleString('vi-VN')}đ</span>
            </div>
          </div>

          <GlowButton
            className="w-full py-3.5 text-base"
            onClick={handleCheckout}
            disabled={cart.length === 0 || submitting}
          >
            {submitting ? "Đang xử lý..." : "Thanh Toán & Hoàn Tất"}
          </GlowButton>
        </div>
      </div>
    </div>

    {/* Modal QR SePay */}
    {qrOrderId !== null && (
      <SepayQRModal
        orderId={qrOrderId}
        amount={qrAmount}
        onSuccess={handleQrSuccess}
        onClose={() => setQrOrderId(null)}
      />
    )}
    </>
  );
}
