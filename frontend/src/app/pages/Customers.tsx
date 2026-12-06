import { useState, useEffect } from "react";
import { useSearchParams } from "react-router";
import { Phone, Edit2, Plus, Star, X, Lock, Unlock, History } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import customerService from "../../services/customerService";
import { isEmployeeRole, isAdminRole } from "../../utils/roleUtils";

export function Customers() {
  const [searchParams] = useSearchParams();
  const searchVal = (searchParams.get("search") || "").toLowerCase().trim();
  const [customers, setCustomers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Khai báo state phân trang & bộ lọc
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [selectedTier, setSelectedTier] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<string>("");

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isEmployee = isEmployeeRole(user?.role);

  const filteredCustomers = customers.filter(c => {
    const matchesSearch = !searchVal || 
      (c.fullName && c.fullName.toLowerCase().includes(searchVal)) ||
      (c.phone && c.phone.includes(searchVal));
      
    const matchesTier = !selectedTier || c.tier === selectedTier;
    
    const matchesStatus = !selectedStatus || 
      (selectedStatus === "ACTIVE" ? c.isActive : !c.isActive);
      
    return matchesSearch && matchesTier && matchesStatus;
  });

  // Reset trang về 1 khi từ khóa tìm kiếm hoặc bộ lọc thay đổi
  useEffect(() => {
    setCurrentPage(1);
  }, [searchVal, selectedTier, selectedStatus]);

  const totalPages = Math.ceil(filteredCustomers.length / itemsPerPage);
  const paginatedCustomers = filteredCustomers.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Add Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formData, setFormData] = useState({ fullName: "", phone: "" });
  const [addError, setAddError] = useState("");

  // Edit Modal states
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({ id: 0, fullName: "", phone: "" });
  const [editError, setEditError] = useState("");

  // Delete Modal states
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<any>(null);

  // Adjust Points Modal states
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustFormData, setAdjustFormData] = useState({ id: 0, fullName: "", points: 0, reason: "" });
  const [adjustError, setAdjustError] = useState("");

  // Point History Modal states
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [selectedCustomerHistory, setSelectedCustomerHistory] = useState<any>(null);
  const [pointHistoryList, setPointHistoryList] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fetchCustomers = async () => {
    setIsLoading(true);
    try {
      const data = await customerService.getAllCustomers();
      setCustomers(data);
    } catch (err: any) {
      console.error("Lỗi khi tải khách hàng:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  // Handlers for Add
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneRegex = /^0[0-9]{9}$/;
    if (!phoneRegex.test(formData.phone)) {
      setAddError("Số điện thoại phải bắt đầu bằng số 0 và có đúng 10 chữ số");
      return;
    }
    try {
      setAddError("");
      await customerService.createCustomer(formData);
      setIsAddModalOpen(false);
      setFormData({ fullName: "", phone: "" });
      fetchCustomers();
    } catch (err: any) {
      console.error("Lỗi khi thêm khách hàng:", err);
      setAddError("Không thể thêm khách hàng. Vui lòng kiểm tra lại thông tin.");
    }
  };

  // Handlers for Edit
  const openEditModal = (customer: any) => {
    setEditFormData({
      id: customer.id,
      fullName: customer.fullName || "",
      phone: customer.phone || "",
    });
    setEditError("");
    setIsEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneRegex = /^0[0-9]{9}$/;
    if (!phoneRegex.test(editFormData.phone)) {
      setEditError("Số điện thoại phải bắt đầu bằng số 0 và có đúng 10 chữ số");
      return;
    }
    try {
      setEditError("");
      await customerService.updateCustomer(editFormData.id, {
        fullName: editFormData.fullName,
        phone: editFormData.phone
      });
      setIsEditModalOpen(false);
      fetchCustomers();
    } catch (err: any) {
      console.error("Lỗi khi sửa khách hàng:", err);
      setEditError("Không thể cập nhật khách hàng.");
    }
  };

  // Handlers for Delete
  const openDeleteModal = (customer: any) => {
    if (isEmployee) return;
    setCustomerToDelete(customer);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!customerToDelete || isEmployee) return;
    try {
      await customerService.toggleCustomerStatus(customerToDelete.id);
      setIsDeleteModalOpen(false);
      setCustomerToDelete(null);
      fetchCustomers();
    } catch (err: any) {
      console.error("Lỗi khi thay đổi trạng thái khách hàng:", err);
      alert(`Không thể ${customerToDelete?.isActive ? "khóa" : "mở khóa"} khách hàng này.`);
    }
  };

  // Handlers for Adjust Points
  const openAdjustModal = (customer: any) => {
    if (!isAdminRole(user?.role)) return;
    setAdjustFormData({
      id: customer.id,
      fullName: customer.fullName || "",
      points: 0,
      reason: "",
    });
    setAdjustError("");
    setIsAdjustModalOpen(true);
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setAdjustError("");
      await customerService.adjustPoints(adjustFormData.id, {
        points: Number(adjustFormData.points),
        reason: adjustFormData.reason
      });
      setIsAdjustModalOpen(false);
      fetchCustomers();
    } catch (err: any) {
      console.error("Lỗi khi điều chỉnh điểm:", err);
      setAdjustError(err.response?.data || "Không thể điều chỉnh điểm. Hãy kiểm tra lại số điểm.");
    }
  };

  const openHistoryModal = async (customer: any) => {
    setSelectedCustomerHistory(customer);
    setIsHistoryModalOpen(true);
    setLoadingHistory(true);
    try {
      const history = await customerService.getPointHistory(customer.id);
      setPointHistoryList(history);
    } catch (err) {
      console.error("Lỗi khi tải lịch sử điểm:", err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const getTierColor = (tier: string) => {
    switch (tier) {
      case "REGULAR": return "bg-[#f1f5f9] text-[#64748b] border-[#e2e8f0]";
      case "SILVER": return "bg-[#e2e8f0] text-[#475569] border-[#cbd5e1]";
      case "GOLD": return "bg-[#fef9c3] text-[#ca8a04] border-[#fde047]";
      case "PLATINUM": return "bg-[#e0f2fe] text-[#0284c7] border-[#bae6fd]";
      default: return "bg-[#f1f5f9] text-[#64748b] border-[#e2e8f0]";
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Khách Hàng</h1>
          <p className="text-[#64748b]">Quản lý thông tin khách hàng</p>
        </div>
        <GlowButton variant="primary" onClick={() => setIsAddModalOpen(true)}>
          <Plus className="w-5 h-5 inline mr-2" />
          Thêm Khách Hàng
        </GlowButton>
      </div>

      {/* Bộ lọc Hạng & Trạng thái */}
      <div className="flex flex-wrap items-center gap-4 bg-white border border-[#e2e8f0] p-4 rounded-2xl shadow-sm">
        <div className="flex flex-col min-w-[200px]">
          <label className="text-xs font-semibold text-[#64748b] mb-1.5">Hạng thành viên</label>
          <select
            value={selectedTier}
            onChange={(e) => setSelectedTier(e.target.value)}
            className="bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] rounded-xl py-2 px-3 text-[#0f172a] text-sm outline-none transition-all cursor-pointer"
          >
            <option value="">Tất cả hạng</option>
            <option value="REGULAR">REGULAR</option>
            <option value="SILVER">SILVER</option>
            <option value="GOLD">GOLD</option>
            <option value="PLATINUM">PLATINUM</option>
          </select>
        </div>

        <div className="flex flex-col min-w-[200px]">
          <label className="text-xs font-semibold text-[#64748b] mb-1.5">Trạng thái</label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] rounded-xl py-2 px-3 text-[#0f172a] text-sm outline-none transition-all cursor-pointer"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Hoạt động</option>
            <option value="INACTIVE">Tạm khóa</option>
          </select>
        </div>

        {(selectedTier || selectedStatus) && (
          <button
            onClick={() => {
              setSelectedTier("");
              setSelectedStatus("");
            }}
            className="self-end px-4 py-2 text-sm font-medium text-[#ef4444] hover:bg-[#fef2f2] rounded-xl transition-colors mt-auto"
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Khách hàng</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Liên hệ (SĐT)</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Hạng thành viên</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Điểm thưởng</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Đã chi</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Trạng thái</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748b]">Đang tải dữ liệu...</td>
                </tr>
              ) : paginatedCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748b]">Chưa có dữ liệu khách hàng</td>
                </tr>
              ) : (
                paginatedCustomers.map((customer) => (
                  <tr key={customer.id} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <span className="text-[#0f172a] font-medium">{customer.fullName}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-[#475569]">{customer.phone}</td>
                    <td className="py-4 px-6">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${getTierColor(customer.tier)}`}>
                        {customer.tier}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-[#0f172a] font-medium">{customer.loyaltyPoints || 0}</td>
                    <td className="py-4 px-6 text-[#0ea5e9] font-semibold">{(customer.totalSpent || 0).toLocaleString('vi-VN')}đ</td>
                    <td className="py-4 px-6">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${customer.isActive ? "bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]" : "bg-[#f1f5f9] text-[#64748b] border border-[#e2e8f0]"}`}>
                        {customer.isActive ? "Hoạt động" : "Tạm khóa"}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex gap-3">
                        <button onClick={() => openEditModal(customer)} className="text-[#0ea5e9] hover:text-[#0284c7] transition-colors p-1 bg-[#f0f9ff] hover:bg-[#e0f2fe] rounded" title="Sửa">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {!isEmployee && (
                          <button
                            onClick={() => openDeleteModal(customer)}
                            className={`transition-colors p-1 rounded ${
                              customer.isActive
                                ? "text-[#ef4444] hover:text-[#dc2626] bg-[#fef2f2] hover:bg-[#fee2e2]"
                                : "text-[#10b981] hover:text-[#059669] bg-[#ecfdf5] hover:bg-[#d1fae5]"
                            }`}
                            title={customer.isActive ? "Khóa" : "Mở khóa"}
                          >
                            {customer.isActive ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                          </button>
                        )}
                        {isAdminRole(user?.role) && (
                          <>
                            <button
                              onClick={() => openAdjustModal(customer)}
                              className="text-[#d97706] hover:text-[#b45309] transition-colors p-1 bg-[#fffbeb] hover:bg-[#fef3c7] rounded"
                              title="Cộng/Trừ Điểm"
                            >
                              <Star className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => openHistoryModal(customer)}
                              className="text-[#6366f1] hover:text-[#4f46e5] transition-colors p-1 bg-[#e0e7ff] hover:bg-[#c7d2fe] rounded"
                              title="Lịch sử điểm"
                            >
                              <History className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Phân trang */}
        {totalPages > 1 && (
          <div className="flex justify-center px-6 py-4 bg-white border-t border-[#e2e8f0]">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg border border-[#e2e8f0] text-sm font-medium text-[#475569] hover:bg-[#f8fafc] disabled:opacity-50 disabled:hover:bg-transparent transition-colors"
              >
                Trước
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors ${
                    currentPage === page
                      ? "bg-[#0ea5e9] text-white"
                      : "border border-[#e2e8f0] text-[#475569] hover:bg-[#f8fafc]"
                  }`}
                >
                  {page}
                </button>
              ))}
              <button
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-[#e2e8f0] text-sm font-medium text-[#475569] hover:bg-[#f8fafc] disabled:opacity-50 disabled:hover:bg-transparent transition-colors"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Thêm Khách Hàng */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Thêm Khách Hàng Mới</h2>
              <button onClick={() => setIsAddModalOpen(false)} className="text-[#64748b] hover:text-[#0f172a] transition-colors bg-[#f1f5f9] hover:bg-[#e2e8f0] p-1.5 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
              {addError && (
                <div className="p-3 bg-[#fef2f2] border border-[#fca5a5] text-[#ef4444] rounded-xl text-sm font-medium">
                  {addError}
                </div>
              )}
              
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Tên khách hàng <span className="text-red-500">*</span></label>
                <input 
                  type="text" 
                  value={formData.fullName}
                  onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="Ví dụ: Nguyễn Văn A..."
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Số điện thoại <span className="text-red-500">*</span></label>
                <input 
                  type="text" 
                  value={formData.phone}
                  onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="0912345678"
                  pattern="^0[0-9]{9}$"
                  title="Số điện thoại phải bắt đầu bằng số 0 và có đúng 10 chữ số"
                  required
                />
              </div>
              
              <div className="pt-4 flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
                >
                  Hủy
                </button>
                <button 
                  type="submit"
                  className="px-5 py-2.5 rounded-xl font-medium text-white bg-[#0ea5e9] hover:bg-[#0284c7] shadow-sm hover:shadow transition-all"
                >
                  Lưu Thông Tin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Sửa Khách Hàng */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Sửa Thông Tin Khách Hàng</h2>
              <button onClick={() => setIsEditModalOpen(false)} className="text-[#64748b] hover:text-[#0f172a] transition-colors bg-[#f1f5f9] hover:bg-[#e2e8f0] p-1.5 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              {editError && (
                <div className="p-3 bg-[#fef2f2] border border-[#fca5a5] text-[#ef4444] rounded-xl text-sm font-medium">
                  {editError}
                </div>
              )}
              
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Tên khách hàng <span className="text-red-500">*</span></label>
                <input 
                  type="text" 
                  value={editFormData.fullName}
                  onChange={(e) => setEditFormData({...editFormData, fullName: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Số điện thoại <span className="text-red-500">*</span></label>
                <input 
                  type="text" 
                  value={editFormData.phone}
                  onChange={(e) => setEditFormData({...editFormData, phone: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  pattern="^0[0-9]{9}$"
                  title="Số điện thoại phải bắt đầu bằng số 0 và có đúng 10 chữ số"
                  required
                />
              </div>
              
              <div className="pt-4 flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
                >
                  Hủy
                </button>
                <button 
                  type="submit"
                  className="px-5 py-2.5 rounded-xl font-medium text-white bg-[#0ea5e9] hover:bg-[#0284c7] shadow-sm hover:shadow transition-all"
                >
                  Cập Nhật
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Khóa/Mở Khóa Khách Hàng */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden text-center p-6">
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${customerToDelete?.isActive ? "bg-[#fef2f2]" : "bg-[#ecfdf5]"}`}>
              {customerToDelete?.isActive ? (
                <Lock className="w-8 h-8 text-[#ef4444]" />
              ) : (
                <Unlock className="w-8 h-8 text-[#10b981]" />
              )}
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mb-2">
              {customerToDelete?.isActive ? "Khóa Khách Hàng?" : "Mở Khóa Khách Hàng?"}
            </h2>
            <p className="text-[#64748b] mb-6">
              {customerToDelete?.isActive ? (
                <>Bạn có chắc chắn muốn khóa khách hàng <span className="font-semibold text-[#0f172a]">{customerToDelete?.fullName}</span>? Họ sẽ không thể tham gia giao dịch mới.</>
              ) : (
                <>Bạn có chắc chắn muốn mở khóa cho khách hàng <span className="font-semibold text-[#0f172a]">{customerToDelete?.fullName}</span>?</>
              )}
            </p>
            <div className="flex gap-3">
              <button 
                onClick={() => setIsDeleteModalOpen(false)}
                className="flex-1 px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
              >
                Hủy
              </button>
              <button 
                onClick={confirmDelete}
                className={`flex-1 px-5 py-2.5 rounded-xl font-medium text-white shadow-sm hover:shadow transition-all ${
                  customerToDelete?.isActive
                    ? "bg-[#ef4444] hover:bg-[#dc2626]"
                    : "bg-[#10b981] hover:bg-[#059669]"
                }`}
              >
                {customerToDelete?.isActive ? "Khóa ngay" : "Mở khóa"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cộng/Trừ Điểm */}
      {isAdjustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Cộng/Trừ Điểm - {adjustFormData.fullName}</h2>
              <button onClick={() => setIsAdjustModalOpen(false)} className="text-[#64748b] hover:text-[#0f172a] transition-colors bg-[#f1f5f9] hover:bg-[#e2e8f0] p-1.5 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleAdjustSubmit} className="p-6 space-y-4">
              {adjustError && (
                <div className="p-3 bg-[#fef2f2] border border-[#fca5a5] text-[#ef4444] rounded-xl text-sm font-medium">
                  {adjustError}
                </div>
              )}
              
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Số điểm (Nhập số âm để trừ) <span className="text-red-500">*</span></label>
                <input 
                  type="number" 
                  value={adjustFormData.points}
                  onChange={(e) => setAdjustFormData({...adjustFormData, points: Number(e.target.value)})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all" 
                  placeholder="Ví dụ: 100 hoặc -50"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Lý do điều chỉnh <span className="text-red-500">*</span></label>
                <textarea 
                  value={adjustFormData.reason}
                  onChange={(e) => setAdjustFormData({...adjustFormData, reason: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8] min-h-[100px]" 
                  placeholder="Lý do điều chỉnh điểm..."
                  required
                />
              </div>
              
              <div className="pt-4 flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsAdjustModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
                >
                  Hủy
                </button>
                <button 
                  type="submit"
                  className="px-5 py-2.5 rounded-xl font-medium text-white bg-[#0ea5e9] hover:bg-[#0284c7] shadow-sm hover:shadow transition-all"
                >
                  Xác Nhận
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lịch sử điểm */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-4xl shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden flex flex-col max-h-[80vh]">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0] shrink-0">
              <h2 className="text-xl font-bold text-[#0f172a]">Lịch sử điểm - {selectedCustomerHistory?.fullName}</h2>
              <button onClick={() => setIsHistoryModalOpen(false)} className="text-[#64748b] hover:text-[#0f172a] transition-colors bg-[#f1f5f9] hover:bg-[#e2e8f0] p-1.5 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1 bg-[#f8fafc]">
              {loadingHistory ? (
                <div className="py-8 text-center text-[#64748b]">Đang tải dữ liệu...</div>
              ) : pointHistoryList.length === 0 ? (
                <div className="py-8 text-center text-[#64748b] bg-white rounded-xl border border-[#e2e8f0]">Khách hàng chưa có lịch sử điểm nào.</div>
              ) : (
                <div className="bg-white border border-[#e2e8f0] rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#f1f5f9] border-b border-[#e2e8f0]">
                        <th className="py-3 px-4 text-sm font-semibold text-[#475569]">Thời gian</th>
                        <th className="py-3 px-4 text-sm font-semibold text-[#475569]">Loại</th>
                        <th className="py-3 px-4 text-sm font-semibold text-[#475569] text-right">Số điểm</th>
                        <th className="py-3 px-4 text-sm font-semibold text-[#475569]">Lý do / Mã ĐH</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pointHistoryList.map((history, idx) => (
                        <tr key={idx} className="border-b border-[#f1f5f9] hover:bg-[#f8fafc]">
                          <td className="py-3 px-4 text-sm text-[#0f172a]">
                            {new Date(history.createdAt).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-4 text-sm">
                            {history.type === 'EARN' && <span className="text-[#10b981] font-medium bg-[#ecfdf5] px-2 py-0.5 rounded">Tích điểm</span>}
                            {history.type === 'USE' && <span className="text-[#ef4444] font-medium bg-[#fef2f2] px-2 py-0.5 rounded">Tiêu điểm</span>}
                            {history.type === 'REFUND' && <span className="text-[#0ea5e9] font-medium bg-[#f0f9ff] px-2 py-0.5 rounded">Hoàn điểm</span>}
                            {history.type === 'MANUAL' && <span className="text-[#d97706] font-medium bg-[#fffbeb] px-2 py-0.5 rounded">Thủ công</span>}
                          </td>
                          <td className={`py-3 px-4 text-sm font-semibold text-right ${history.changePoints > 0 ? 'text-[#10b981]' : history.changePoints < 0 ? 'text-[#ef4444]' : 'text-[#64748b]'}`}>
                            {history.changePoints > 0 ? `+${history.changePoints}` : history.changePoints}
                          </td>
                          <td className="py-3 px-4 text-sm text-[#475569]">
                            {history.reason || (history.orderId ? `Đơn hàng #${history.orderId}` : "-")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="p-4 border-t border-[#e2e8f0] bg-white text-right shrink-0">
              <button 
                onClick={() => setIsHistoryModalOpen(false)}
                className="px-5 py-2 rounded-xl font-medium text-[#0f172a] bg-[#e2e8f0] hover:bg-[#cbd5e1] transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
