import { useEffect, useState } from "react";
import { Mail, Phone, MapPin, Package, Plus, Edit2, Trash2, X, Loader2, AlertTriangle, RotateCcw } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import supplierService from "../../services/supplierService";
import { isAdminRole, isStoreAdminRole } from "../../utils/roleUtils";

export function Suppliers() {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Add Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [formData, setFormData] = useState({ name: "", phone: "", email: "", address: "" });
  const [addError, setAddError] = useState("");

  // Edit Modal states
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editFormData, setEditFormData] = useState({ id: 0, name: "", phone: "", email: "", address: "" });
  const [editError, setEditError] = useState("");

  // Delete Modal states
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletingSupplier, setDeletingSupplier] = useState<any>(null);
  const [deleteError, setDeleteError] = useState("");
  const [activatingSupplierId, setActivatingSupplierId] = useState<number | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);
  const canViewSuppliers = isAdmin || isStoreAdminRole(user?.role);

  const normalizeStatus = (status?: string) => (status || "active").toLowerCase();
  const isSupplierActive = (status?: string) => normalizeStatus(status) === "active";

  useEffect(() => {
    if (!canViewSuppliers) {
      setLoading(false);
      return;
    }
    fetchSuppliers();
  }, [canViewSuppliers]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterStatus]);

  const fetchSuppliers = async () => {
    try {
      setLoading(true);
      const data = await supplierService.getAllSuppliers();
      const formattedData = data.map((item: any) => ({
        ...item,
        totalProducts: item.totalProducts || 0,
        status: item.status || "active",
        image: `https://ui-avatars.com/api/?name=${encodeURIComponent(item.name || "S")}&background=f0f9ff&color=0ea5e9`
      }));
      setSuppliers(formattedData);
    } catch (err: any) {
      console.error("Lỗi khi gọi API:", err);
      setError("Không thể tải danh sách nhà cung cấp. Vui lòng kiểm tra lại kết nối.");
    } finally {
      setLoading(false);
    }
  };

  // --- ADD ---
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) {
      setAddError("Vui lòng nhập tên nhà cung cấp");
      return;
    }
    if (formData.phone && !/^(0[3|5|7|8|9])+([0-9]{8})$/.test(formData.phone.trim())) {
      setAddError("Số điện thoại không hợp lệ (Phải bắt đầu bằng 0 và có 10 chữ số)");
      return;
    }
    try {
      setIsAdding(true);
      setAddError("");
      await supplierService.createSupplier(formData);
      setIsAddModalOpen(false);
      setFormData({ name: "", phone: "", email: "", address: "" });
      fetchSuppliers(); 
    } catch (err: any) {
      console.error("Lỗi khi thêm:", err);
      setAddError(err.response?.data?.message || "Không thể thêm nhà cung cấp");
    } finally {
      setIsAdding(false);
    }
  };

  // --- EDIT ---
  const openEditModal = (supplier: any) => {
    setEditFormData({
      id: supplier.id,
      name: supplier.name || "",
      phone: supplier.phone || "",
      email: supplier.email || "",
      address: supplier.address || "",
    });
    setEditError("");
    setIsEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFormData.name) {
      setEditError("Vui lòng nhập tên nhà cung cấp");
      return;
    }
    if (editFormData.phone && !/^(0[3|5|7|8|9])+([0-9]{8})$/.test(editFormData.phone.trim())) {
      setEditError("Số điện thoại không hợp lệ (Phải bắt đầu bằng 0 và có 10 chữ số)");
      return;
    }
    try {
      setIsEditing(true);
      setEditError("");
      await supplierService.updateSupplier(editFormData.id, editFormData);
      setIsEditModalOpen(false);
      fetchSuppliers();
    } catch (err: any) {
      console.error("Lỗi khi sửa:", err);
      setEditError(err.response?.data?.message || "Không thể cập nhật nhà cung cấp");
    } finally {
      setIsEditing(false);
    }
  };

  // --- DELETE ---
  const openDeleteModal = (supplier: any) => {
    setDeletingSupplier(supplier);
    setDeleteError("");
    setIsDeleteModalOpen(true);
  };

  const handleDeleteSubmit = async () => {
    if (!deletingSupplier) return;
    try {
      setIsDeleting(true);
      setDeleteError("");
      await supplierService.deleteSupplier(deletingSupplier.id);
      setIsDeleteModalOpen(false);
      fetchSuppliers();
    } catch (err: any) {
      console.error("Lỗi khi xóa:", err);
      setDeleteError(err.response?.data?.message || "Không thể xóa nhà cung cấp");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleActivateSupplier = async (supplier: any) => {
    if (!supplier?.id) return;
    try {
      setActivatingSupplierId(supplier.id);
      await supplierService.activateSupplier(supplier.id);
      fetchSuppliers();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data || "Không thể khôi phục nhà cung cấp.";
      alert(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setActivatingSupplierId(null);
    }
  };

  if (loading) {
    return <div className="text-[#0ea5e9] font-medium text-center py-10 flex items-center justify-center gap-2"><Loader2 className="w-5 h-5 animate-spin" /> Đang tải dữ liệu...</div>;
  }

  if (!canViewSuppliers) {
    return <div className="text-[#ef4444] text-center py-10 font-medium">Bạn không có quyền xem nhà cung cấp.</div>;
  }

  if (error) {
    return <div className="text-red-500 text-center py-10 font-medium">{error}</div>;
  }

  const getStatusLabel = (status?: string) => normalizeStatus(status) === "active" ? "Hoạt động" : "Ngừng sử dụng";
  const getStatusClass = (status?: string) => normalizeStatus(status) === "active"
    ? "bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]"
    : "bg-[#f1f5f9] text-[#64748b] border border-[#e2e8f0]";

  const filteredSuppliers = suppliers.filter((supplier) => {
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !query ||
      supplier.name?.toLowerCase().includes(query) ||
      supplier.email?.toLowerCase().includes(query) ||
      supplier.phone?.toLowerCase().includes(query) ||
      supplier.address?.toLowerCase().includes(query);
    const supplierStatus = normalizeStatus(supplier.status);
    const matchesStatus =
      !filterStatus ||
      (filterStatus === "active" ? supplierStatus === "active" : supplierStatus !== "active");
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.ceil(filteredSuppliers.length / itemsPerPage) || 1;
  const paginatedSuppliers = filteredSuppliers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Nhà Cung Cấp</h1>
          <p className="text-[#64748b]">Quản lý mạng lưới đối tác ({filteredSuppliers.length} nhà cung cấp)</p>
        </div>
        {isAdmin && (
          <GlowButton variant="primary" onClick={() => setIsAddModalOpen(true)}>
            <Plus className="w-5 h-5 inline mr-2" />
            Thêm Nhà Cung Cấp
          </GlowButton>
        )}
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#e2e8f0] flex flex-wrap gap-4 items-center justify-between shadow-sm">
        <div className="flex-1 min-w-[220px]">
          <input
            type="text"
            placeholder="Tìm kiếm theo tên, email, SĐT hoặc địa chỉ..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
          />
        </div>
        <div className="w-full sm:w-auto">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full sm:w-48 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="active">Hoạt động</option>
            <option value="inactive">Ngừng sử dụng</option>
          </select>
        </div>
        {(searchQuery || filterStatus) && (
          <button
            type="button"
            onClick={() => { setSearchQuery(""); setFilterStatus(""); }}
            className="px-4 py-2 text-sm font-medium text-[#ef4444] hover:bg-[#fef2f2] rounded-xl transition-colors"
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
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 min-w-[200px]">Nhà cung cấp</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 min-w-[150px]">Liên hệ</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 min-w-[200px]">Địa chỉ</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 whitespace-nowrap">Mặt hàng đã nhập</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Trạng thái</th>
                {isAdmin && <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {paginatedSuppliers.map((supplier) => (
                <tr key={supplier.id} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <span className="text-[#0f172a] font-medium">{supplier.name}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <div className="text-sm text-[#475569]">
                      <div className="truncate max-w-[200px]">{supplier.email || 'Chưa có email'}</div>
                      <div>{supplier.phone || 'Chưa có SĐT'}</div>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-[#475569]">
                    <div className="truncate max-w-[250px]" title={supplier.address}>
                      {supplier.address || 'Chưa có địa chỉ'}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-[#0ea5e9] font-medium">{supplier.totalProducts}</td>
                  <td className="py-4 px-6">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${getStatusClass(supplier.status)}`}>
                      {getStatusLabel(supplier.status)}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="py-4 px-6">
                      <div className="flex gap-3">
                        {isSupplierActive(supplier.status) && (
                          <button onClick={() => openEditModal(supplier)} className="text-[#0ea5e9] hover:text-[#0284c7] transition-colors p-1 bg-[#f0f9ff] hover:bg-[#e0f2fe] rounded" title="Sửa">
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {isSupplierActive(supplier.status) ? (
                          <button onClick={() => openDeleteModal(supplier)} className="text-[#ef4444] hover:text-[#dc2626] transition-colors p-1 bg-[#fef2f2] hover:bg-[#fee2e2] rounded" title="Ngừng sử dụng">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleActivateSupplier(supplier)}
                            disabled={activatingSupplierId === supplier.id}
                            className="text-[#10b981] hover:text-[#059669] transition-colors p-1 bg-[#ecfdf5] hover:bg-[#d1fae5] rounded disabled:opacity-50"
                            title="Khôi phục hoạt động"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {filteredSuppliers.length === 0 && (
                <tr>
                    <td colSpan={isAdmin ? 6 : 5} className="py-8 text-center text-[#64748b]">
                    Không tìm thấy nhà cung cấp phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-6">
          <button
            onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
            disabled={currentPage === 1}
            className="px-4 py-2 rounded-xl text-sm font-medium transition-all bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] border border-[#e2e8f0] disabled:opacity-50"
          >
            Trước
          </button>
          {[...Array(totalPages)].map((_, idx) => (
            <button
              key={idx + 1}
              onClick={() => setCurrentPage(idx + 1)}
              className={`w-10 h-10 rounded-xl text-sm font-medium transition-all ${
                currentPage === idx + 1
                  ? "bg-[#0ea5e9] text-white shadow-sm"
                  : "bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] border border-[#e2e8f0]"
              }`}
            >
              {idx + 1}
            </button>
          ))}
          <button
            onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
            disabled={currentPage === totalPages}
            className="px-4 py-2 rounded-xl text-sm font-medium transition-all bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] border border-[#e2e8f0] disabled:opacity-50"
          >
            Sau
          </button>
        </div>
      )}

      {/* Modal Thêm Nhà Cung Cấp */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Thêm Nhà Cung Cấp Mới</h2>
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
                <label className="text-sm font-semibold text-[#475569]">Tên nhà cung cấp <span className="text-red-500">*</span></label>
                <input 
                  type="text" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="Ví dụ: Công ty Cổ phần dệt may..."
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Số điện thoại</label>
                <input 
                  type="text" 
                  value={formData.phone}
                  onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="0912345678"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Email</label>
                <input 
                  type="email" 
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="contact@company.com"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Địa chỉ</label>
                <input 
                  type="text" 
                  value={formData.address}
                  onChange={(e) => setFormData({...formData, address: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="123 Đường ABC, Quận XYZ..."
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
                  disabled={isAdding}
                  className="px-5 py-2.5 bg-[#0ea5e9] hover:bg-[#0284c7] text-white font-medium rounded-xl transition-all flex items-center gap-2 disabled:opacity-70 shadow-sm"
                >
                  {isAdding && <Loader2 className="w-4 h-4 animate-spin" />}
                  Lưu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Sửa Nhà Cung Cấp */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Cập Nhật Nhà Cung Cấp</h2>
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
                <label className="text-sm font-semibold text-[#475569]">Tên nhà cung cấp <span className="text-red-500">*</span></label>
                <input 
                  type="text" 
                  value={editFormData.name}
                  onChange={(e) => setEditFormData({...editFormData, name: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                  placeholder="Ví dụ: Công ty Cổ phần dệt may..."
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Số điện thoại</label>
                <input 
                  type="text" 
                  value={editFormData.phone}
                  onChange={(e) => setEditFormData({...editFormData, phone: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Email</label>
                <input 
                  type="email" 
                  value={editFormData.email}
                  onChange={(e) => setEditFormData({...editFormData, email: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Địa chỉ</label>
                <input 
                  type="text" 
                  value={editFormData.address}
                  onChange={(e) => setEditFormData({...editFormData, address: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]" 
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
                  disabled={isEditing}
                  className="px-5 py-2.5 bg-[#0ea5e9] hover:bg-[#0284c7] text-white font-medium rounded-xl transition-all flex items-center gap-2 disabled:opacity-70 shadow-sm"
                >
                  {isEditing && <Loader2 className="w-4 h-4 animate-spin" />}
                  Cập nhật
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Xóa Nhà Cung Cấp */}
      {isDeleteModalOpen && deletingSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#fecaca] rounded-2xl w-full max-w-md shadow-[0_20px_60px_rgba(239,68,68,0.15)] overflow-hidden">
            <div className="flex flex-col items-center p-8 text-center">
              <div className="w-16 h-16 bg-[#fef2f2] rounded-full flex items-center justify-center mb-4 border border-[#fecaca]">
                <AlertTriangle className="w-8 h-8 text-[#ef4444]" />
              </div>
              <h2 className="text-xl font-bold text-[#0f172a] mb-2">Xóa nhà cung cấp?</h2>
              <p className="text-[#64748b] mb-6">
                Bạn có chắc chắn muốn xóa nhà cung cấp <span className="font-semibold text-[#0f172a]">"{deletingSupplier.name}"</span> không? Hành động này không thể hoàn tác.
              </p>

              {deleteError && (
                <div className="w-full p-3 bg-[#fef2f2] border border-[#fca5a5] text-[#ef4444] rounded-xl text-sm mb-4 font-medium">
                  {deleteError}
                </div>
              )}

              <div className="flex w-full gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="flex-1 px-5 py-3 rounded-xl text-[#475569] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors font-semibold"
                >
                  Hủy bỏ
                </button>
                <button 
                  type="button" 
                  onClick={handleDeleteSubmit}
                  disabled={isDeleting}
                  className="flex-1 px-5 py-3 bg-[#ef4444] hover:bg-[#dc2626] text-white rounded-xl transition-colors font-semibold flex items-center justify-center gap-2 disabled:opacity-70 shadow-sm"
                >
                  {isDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Xóa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
