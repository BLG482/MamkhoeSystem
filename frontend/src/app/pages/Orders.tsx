import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router";
import { Eye, CheckCircle, XCircle, Clock, QrCode, ChevronLeft, ChevronRight } from "lucide-react";
import orderService, { OrderDto } from "../../services/orderService";
import storeService, { Store } from "../../services/storeService";
import { resolveStoreId } from "../../utils/storeResolver";
import { SepayQRModal } from "../components/SepayQRModal";
import { isAdminRole } from "../../utils/roleUtils";

const statusMap: Record<string, { label: string; cls: string }> = {
  PENDING:   { label: "Chờ xử lý",   cls: "bg-[#fffbeb] text-[#f59e0b] border border-[#fcd34d]" },
  PAID:      { label: "Hoàn thành",  cls: "bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]" },
  CANCELLED: { label: "Đã hủy",      cls: "bg-[#fef2f2] text-[#ef4444] border border-[#fca5a5]" },
};

const ORDER_PAGE_SIZE = 10;

export function Orders() {
  const [searchParams] = useSearchParams();
  const searchVal = (searchParams.get("search") || "").toLowerCase().trim();
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<number | "">("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [stats, setStats] = useState({ pending: 0, paid: 0, cancelled: 0 });
  
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);

  // State cho QR modal
  const [qrOrder, setQrOrder] = useState<OrderDto | null>(null);

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);

  useEffect(() => {
    const init = async () => {
      try {
        setLoading(true);
        if (isAdmin) {
          const storesData = await storeService.getAllStores();
          setStores(storesData);
          if (storesData.length > 0) {
            setSelectedStoreId(storesData[0].id!);
          }
        } else {
          const currentStoreId = await resolveStoreId();
          if (currentStoreId) setSelectedStoreId(currentStoreId);
        }
      } catch (err) {
        console.error("Lỗi lấy thông tin chi nhánh:", err);
      }
    };
    init();
  }, []);

  const fetchOrders = async (page = currentPage) => {
    if (!selectedStoreId) return;
    try {
      setLoading(true);
      const [data, summary] = await Promise.all([
        orderService.getOrdersPageByStore(Number(selectedStoreId), page, ORDER_PAGE_SIZE, {
          search: searchVal,
          status: statusFilter,
        }),
        orderService.getOrderSummaryByStore(Number(selectedStoreId)),
      ]);
      setOrders(data.content);
      setCurrentPage(data.number);
      setTotalPages(data.totalPages);
      setTotalElements(data.totalElements);
      setStats({
        pending: summary.pending ?? 0,
        paid: summary.paid ?? 0,
        cancelled: summary.cancelled ?? 0,
      });
    } catch (err) {
      console.error("Lỗi lấy danh sách đơn hàng:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedStoreId) return;
    setExpandedOrderId(null);
    fetchOrders(0);
  }, [selectedStoreId, statusFilter, searchVal]);

  const handleConfirm = async (id: number) => {
    try {
      await orderService.confirmOrder(id);
      fetchOrders(currentPage);
    } catch (err: any) {
      alert(err.response?.data?.message || "Không thể xác nhận đơn hàng.");
    }
  };

  const handleQrSuccess = () => {
    setQrOrder(null);
    fetchOrders(currentPage);
  };

  const handleCancel = async (id: number) => {
    if (!window.confirm("Bạn có chắc chắn muốn hủy đơn hàng này?")) return;
    try {
      await orderService.cancelOrder(id);
      fetchOrders(currentPage);
    } catch (err: any) {
      alert(err.response?.data?.message || "Không thể hủy đơn hàng.");
    }
  };

  const filteredOrders = orders;

  const handlePageChange = (page: number) => {
    const nextPage = Math.min(Math.max(page, 0), Math.max(totalPages - 1, 0));
    if (nextPage === currentPage || loading) return;
    setExpandedOrderId(null);
    fetchOrders(nextPage);
  };

  if (loading && orders.length === 0) {
    return <div className="p-8 text-center text-[#64748b]">Đang tải danh sách đơn hàng...</div>;
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Đơn Hàng</h1>
          <p className="text-[#64748b]">Quản lý và theo dõi lịch sử bán hàng</p>
        </div>

        <div className="flex flex-wrap gap-4">
          {isAdmin && (
            <select 
              value={selectedStoreId}
              onChange={e => setSelectedStoreId(Number(e.target.value))}
              className="bg-white border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] shadow-sm"
            >
              {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}

          <select 
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-white border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] shadow-sm"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="PENDING">Chờ xử lý</option>
            <option value="PAID">Hoàn thành</option>
            <option value="CANCELLED">Đã hủy</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <Clock className="w-5 h-5 text-[#f59e0b]" />
            <span className="text-[#64748b] font-medium">Chờ xử lý</span>
          </div>
          <p className="text-3xl font-bold text-[#0f172a]">{stats.pending}</p>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <CheckCircle className="w-5 h-5 text-[#10b981]" />
            <span className="text-[#64748b] font-medium">Hoàn thành</span>
          </div>
          <p className="text-3xl font-bold text-[#0f172a]">{stats.paid}</p>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <XCircle className="w-5 h-5 text-[#ef4444]" />
            <span className="text-[#64748b] font-medium">Đã hủy</span>
          </div>
          <p className="text-3xl font-bold text-[#0f172a]">{stats.cancelled}</p>
        </div>
      </div>

      <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 w-[120px]">Mã đơn</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Khách hàng</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Ngày tạo</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Tổng tiền</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Trạng thái</th>
                <th className="text-right text-[#64748b] text-sm font-semibold py-4 px-6 w-[200px]">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#64748b]">Không có đơn hàng nào.</td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <React.Fragment key={order.id}>
                    <tr className={`border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors ${expandedOrderId === order.id ? 'bg-[#f8fafc]' : ''}`}>
                      <td className="py-4 px-6 text-[#0ea5e9] font-semibold">#{order.id}</td>
                      <td className="py-4 px-6 text-[#0f172a] font-medium">{order.customerName || "Khách vãng lai"}</td>
                      <td className="py-4 px-6 text-[#475569]">
                        {order.createdAt ? new Date(order.createdAt).toLocaleString('vi-VN') : "N/A"}
                      </td>
                      <td className="py-4 px-6 text-[#0f172a] font-semibold">
                        {(order.finalAmount ?? order.totalAmount ?? 0).toLocaleString('vi-VN')}đ
                      </td>
                      <td className="py-4 px-6">
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${statusMap[order.status]?.cls || ''}`}>
                          {statusMap[order.status]?.label || order.status}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <button 
                          onClick={() => setExpandedOrderId(expandedOrderId === order.id ? null : order.id)}
                          className="flex items-center gap-1.5 text-[#0ea5e9] hover:text-[#0284c7] font-medium transition-colors text-sm ml-auto"
                        >
                          <Eye className="w-4 h-4" />
                          {expandedOrderId === order.id ? "Đóng" : "Chi tiết"}
                        </button>
                      </td>
                    </tr>
                    {expandedOrderId === order.id && (
                      <tr className="bg-[#fafafa] border-b border-[#e2e8f0]">
                        <td colSpan={6} className="p-6">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                              <h4 className="font-semibold text-[#0f172a] mb-3">Chi tiết sản phẩm</h4>
                              <div className="space-y-3">
                                {order.items.map(item => (
                                  <div key={item.id} className="flex justify-between items-center bg-white p-3 rounded-xl border border-[#e2e8f0]">
                                    <div>
                                      <p className="font-medium text-[#0f172a] text-sm">SKU: {item.variantSku}</p>
                                      <p className="text-xs text-[#64748b]">Đơn giá: {(item.price ?? 0).toLocaleString('vi-VN')}đ</p>
                                    </div>
                                    <div className="text-right">
                                      <p className="text-sm font-semibold text-[#0f172a]">x{item.quantity ?? 0}</p>
                                      <p className="text-xs font-bold text-[#0ea5e9]">{(item.total ?? 0).toLocaleString('vi-VN')}đ</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                            
                            <div className="bg-white p-5 rounded-xl border border-[#e2e8f0] space-y-3">
                              <h4 className="font-semibold text-[#0f172a] mb-2">Thông tin thanh toán</h4>
                              <div className="flex justify-between text-sm">
                                <span className="text-[#64748b]">Phương thức:</span>
                                <span className="font-medium text-[#0f172a]">
                                  {order.payments && order.payments.length > 0 ? (order.payments[0].method === 'CASH' ? 'Tiền mặt' : order.payments[0].method === 'BANK_TRANSFER' ? 'Chuyển khoản' : order.payments[0].method) : 'N/A'}
                                </span>
                              </div>
                              <div className="flex justify-between text-sm">
                                <span className="text-[#64748b]">Người thu tiền:</span>
                                <span className="font-medium text-[#0f172a]">{order.cashierName || 'N/A'}</span>
                              </div>
                              <div className="flex justify-between text-sm">
                                <span className="text-[#64748b]">Điểm sử dụng:</span>
                                <span className="font-medium text-[#10b981]">- {(order.discountAmount ?? 0).toLocaleString('vi-VN')}đ ({order.pointsUsed ?? 0} điểm)</span>
                              </div>
                              <div className="flex justify-between text-sm">
                                <span className="text-[#64748b]">Điểm tích lũy thêm:</span>
                                <span className="font-medium text-[#0ea5e9]">+{order.pointsEarned ?? 0} điểm</span>
                              </div>
                              <div className="border-t border-[#e2e8f0] pt-2 mt-2 flex justify-between">
                                <span className="font-bold text-[#0f172a]">Tổng thanh toán:</span>
                                <span className="font-bold text-[#0ea5e9] text-lg">{(order.finalAmount ?? order.totalAmount ?? 0).toLocaleString('vi-VN')}đ</span>
                              </div>

                              {/* Hành động */}
                              {order.status === "PENDING" && (
                                <div className="flex gap-3 mt-6 pt-4 border-t border-[#e2e8f0] flex-wrap">
                                  <button
                                    onClick={() => handleConfirm(order.id)}
                                    className="flex-1 min-w-[120px] bg-[#10b981] hover:bg-[#059669] text-white py-2 rounded-lg font-medium transition-colors flex justify-center items-center gap-2"
                                  >
                                    <CheckCircle className="w-4 h-4" /> Xác nhận & Thu tiền
                                  </button>
                                  <button
                                    onClick={() => setQrOrder(order)}
                                    className="flex-1 min-w-[120px] bg-[#f0f9ff] border border-[#0ea5e9] text-[#0ea5e9] hover:bg-[#e0f2fe] py-2 rounded-lg font-medium transition-colors flex justify-center items-center gap-2"
                                  >
                                    <QrCode className="w-4 h-4" /> Tạo QR Thanh Toán
                                  </button>
                                  <button
                                    onClick={() => handleCancel(order.id)}
                                    className="flex-1 min-w-[120px] bg-white border border-[#ef4444] text-[#ef4444] hover:bg-[#fef2f2] py-2 rounded-lg font-medium transition-colors flex justify-center items-center gap-2"
                                  >
                                    <XCircle className="w-4 h-4" /> Hủy đơn
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <p className="text-sm text-[#64748b]">
          Hiển thị {filteredOrders.length} / {totalElements} đơn hàng
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage <= 0 || loading}
            className="w-10 h-10 rounded-lg border border-[#e2e8f0] bg-white text-[#475569] hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
            title="Trang trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-[96px] text-center text-sm font-semibold text-[#0f172a]">
            Trang {totalPages === 0 ? 0 : currentPage + 1} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage >= totalPages - 1 || loading}
            className="w-10 h-10 rounded-lg border border-[#e2e8f0] bg-white text-[#475569] hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
            title="Trang sau"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* QR Modal SePay */}
      {qrOrder && (
        <SepayQRModal
          orderId={qrOrder.id}
          amount={qrOrder.finalAmount ?? qrOrder.totalAmount ?? 0}
          onSuccess={handleQrSuccess}
          onClose={() => setQrOrder(null)}
        />
      )}
    </div>
  );
}
