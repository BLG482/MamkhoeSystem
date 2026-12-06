import { useState, useEffect } from "react";
import { MapPin, Phone, Users, Plus, Edit2, Store as StoreIcon, X, KeyRound, Lock, Unlock } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import storeService, { Store } from "../../services/storeService";
import userService from "../../services/userService";

export function Stores() {
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [visibleStoreAdminPasswords, setVisibleStoreAdminPasswords] = useState<Record<number, string>>({});

  // States bộ lọc & phân trang
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;

  // Modal xác nhận xóa
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [storeToDelete, setStoreToDelete] = useState<Store | null>(null);

  // Modal xác nhận đổi trạng thái
  const [isToggleStatusModalOpen, setIsToggleStatusModalOpen] = useState(false);
  const [storeToToggle, setStoreToToggle] = useState<Store | null>(null);

  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formData, setFormData] = useState<Store>({
    name: "",
    description: "",
    storeType: "RETAIL",
    contact: { address: "", phone: "", email: "" },
    storeAdminId: { fullName: "", email: "", phone: "", password: "123456" }
  });

  // Reset Password Modal states
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [resetPasswordStore, setResetPasswordStore] = useState<Store | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [resetPasswordError, setResetPasswordError] = useState("");
  const [error, setError] = useState("");

  const fetchStores = async () => {
    try {
      setLoading(true);
      const data = await storeService.getAllStores();
      setStores(data);
    } catch (err) {
      console.error("Lỗi tải chi nhánh:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStores();
  }, []);

  const handleOpenAddModal = () => {
    setEditingId(null);
    setFormData({
      name: "",
      description: "",
      storeType: "RETAIL",
      contact: { address: "", phone: "", email: "" },
      storeAdminId: { fullName: "", email: "", phone: "", password: "123456" }
    });
    setError("");
    setShowModal(true);
  };

  const handleOpenEditModal = (store: Store) => {
    setEditingId(store.id!);
    setFormData({
      name: store.name,
      description: store.description || "",
      storeType: store.storeType || "RETAIL",
      contact: { 
        address: store.contact?.address || "", 
        phone: store.contact?.phone || "", 
        email: store.contact?.email || "" 
      },
      storeAdminId: {
        id: store.storeAdminId?.id,
        fullName: store.storeAdminId?.fullName || "",
        email: store.storeAdminId?.email || "",
        phone: store.storeAdminId?.phone || "",
        password: ""
      }
    });
    setError("");
    setShowModal(true);
  };

  const handleSave = async () => {
    try {
      setError("");
      if (!formData.name || !formData.contact?.address || !formData.contact?.phone) {
        setError("Vui lòng nhập tên, địa chỉ và số điện thoại.");
        return;
      }
      // Validate SĐT chi nhánh
      const phoneRegex = /^0[0-9]{9}$/;
      if (!phoneRegex.test(formData.contact.phone)) {
        setError("Số điện thoại chi nhánh phải bắt đầu bằng số 0 và có đúng 10 chữ số.");
        return;
      }
      // Validate SĐT quản lý (nếu có nhập)
      if (formData.storeAdminId?.phone && !phoneRegex.test(formData.storeAdminId.phone)) {
        setError("SĐT quản lý phải bắt đầu bằng số 0 và có đúng 10 chữ số.");
        return;
      }
      // Validate Email quản lý (nếu có nhập)
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (formData.storeAdminId?.email && !emailRegex.test(formData.storeAdminId.email)) {
        setError("Email quản lý không đúng định dạng.");
        return;
      }

      if (editingId) {
        await storeService.updateStore(editingId, formData);
      } else {
        await storeService.createStore(formData);
      }
      setShowModal(false);
      fetchStores();
    } catch (err: any) {
      setError(err.response?.data?.message || err.response?.data || "Lỗi khi lưu chi nhánh");
    }
  };

  const openDeleteModal = (store: Store) => {
    setStoreToDelete(store);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!storeToDelete?.id) return;
    try {
      await storeService.deleteStore(storeToDelete.id);
      setIsDeleteModalOpen(false);
      setStoreToDelete(null);
      fetchStores();
    } catch (err: any) {
      alert(err.response?.data?.message || "Không thể xóa chi nhánh này");
    }
  };

  const openToggleStatusModal = (store: Store) => {
    setStoreToToggle(store);
    setIsToggleStatusModalOpen(true);
  };

  const confirmToggleStatus = async () => {
    if (!storeToToggle?.id) return;
    const newStatus = storeToToggle.status === "ACTIVE" ? "BLOCKED" : "ACTIVE";
    try {
      await storeService.moderateStore(storeToToggle.id, newStatus);
      setIsToggleStatusModalOpen(false);
      setStoreToToggle(null);
      fetchStores();
    } catch (err: any) {
      alert(err.response?.data?.message || "Không thể thay đổi trạng thái chi nhánh");
    }
  };

  const openResetPasswordModal = (store: Store) => {
    const adminId = store.storeAdminId?.id;
    if (!adminId) {
      alert("Chi nhánh này chưa có tài khoản quản lý để đặt lại mật khẩu.");
      return;
    }
    setResetPasswordStore(store);
    setNewPasswordInput("");
    setResetPasswordError("");
    setIsResetPasswordModalOpen(true);
  };

  const confirmResetPassword = async () => {
    if (!resetPasswordStore) return;
    const adminId = resetPasswordStore.storeAdminId?.id;
    if (!adminId) return;

    if (!newPasswordInput.trim()) {
      setResetPasswordError("Vui lòng nhập mật khẩu mới.");
      return;
    }
    try {
      setResetPasswordError("");
      const changedPassword = newPasswordInput.trim();
      await userService.resetPassword(adminId, changedPassword);
      if (resetPasswordStore.id) {
        setVisibleStoreAdminPasswords((prev) => ({ ...prev, [resetPasswordStore.id!]: changedPassword }));
      }
      setIsResetPasswordModalOpen(false);
      setNewPasswordInput("");
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data || "Không thể đặt lại mật khẩu quản lý chi nhánh.";
      setResetPasswordError(typeof msg === "string" ? msg : JSON.stringify(msg));
    }
  };

  // Đặt lại trang 1 khi đổi bộ lọc
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterStatus]);

  if (loading) {
    return <div className="p-8 text-center text-[#64748b]">Đang tải dữ liệu chi nhánh...</div>;
  }

  // Xử lý Lọc dữ liệu
  const filteredStores = stores.filter((store) => {
    const matchSearch =
      !searchQuery ||
      store.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      store.contact?.address?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = !filterStatus || store.status === filterStatus;
    return matchSearch && matchStatus;
  });

  // Xử lý Phân trang
  const totalPages = Math.ceil(filteredStores.length / itemsPerPage);
  const paginatedStores = filteredStores.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="max-w-[1600px] mx-auto space-y-6 relative pb-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Chi Nhánh</h1>
          <p className="text-[#64748b]">Quản lý các chi nhánh bán lẻ ({filteredStores.length} chi nhánh)</p>
        </div>
        <GlowButton variant="primary" onClick={handleOpenAddModal}>
          <Plus className="w-5 h-5 inline mr-2" />
          Thêm Chi Nhánh
        </GlowButton>
      </div>

      {/* Thanh bộ lọc (Filter Bar) */}
      <div className="bg-white p-4 rounded-2xl border border-[#e2e8f0] flex flex-wrap gap-4 items-center justify-between shadow-sm">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            placeholder="Tìm kiếm theo Tên hoặc Địa chỉ chi nhánh..."
            className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-auto">
          <select
            className="w-full sm:w-48 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Hoạt động</option>
            <option value="BLOCKED">Tạm ngưng</option>
          </select>
        </div>
      </div>

      {/* Dạng lưới thẻ */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {paginatedStores.map((store) => (
          <div
            key={store.id}
            className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden hover:border-[#0ea5e9]/40 transition-all duration-300 shadow-sm hover:shadow-md group flex flex-row h-full"
          >
            <div className="w-40 bg-gradient-to-br from-[#e0f2fe] to-[#bae6fd] flex items-center justify-center flex-shrink-0">
               <StoreIcon className="w-16 h-16 text-[#0ea5e9] opacity-80 group-hover:scale-110 transition-transform duration-500" />
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <h3 className="text-xl font-bold text-[#0f172a]">{store.name}</h3>
                  <button
                    onClick={() => openToggleStatusModal(store)}
                    title="Click để đổi trạng thái"
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer hover:opacity-80 transition-all ${
                      store.status === 'ACTIVE'
                        ? 'bg-[#ecfdf5] text-[#10b981] hover:bg-[#d1fae5]'
                        : 'bg-[#fef2f2] text-[#ef4444] hover:bg-[#fee2e2]'
                    }`}
                  >
                    {store.status === 'ACTIVE' ? 'Hoạt động' : 'Tạm ngưng'}
                  </button>
                </div>
                <div className="space-y-2 mt-4">
                  <div className="flex items-start gap-2 text-sm">
                    <MapPin className="w-4 h-4 text-[#0ea5e9] mt-0.5 flex-shrink-0" />
                    <span className="text-[#475569]">{store.contact?.address}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="w-4 h-4 text-[#0ea5e9] flex-shrink-0" />
                    <span className="text-[#475569]">{store.contact?.phone}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Users className="w-4 h-4 text-[#0ea5e9] flex-shrink-0" />
                    <span className="text-[#475569]">
                      Quản lý: <span className="font-medium text-[#0f172a]">{store.storeAdminId?.fullName || "Chưa bổ nhiệm"}</span>
                    </span>
                  </div>
                  {store.id && visibleStoreAdminPasswords[store.id] && (
                    <div className="text-xs text-[#0f172a] bg-[#f8fafc] border border-[#e2e8f0] rounded-lg px-3 py-2">
                      Mật khẩu quản lý vừa đặt: <span className="font-semibold">{visibleStoreAdminPasswords[store.id]}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-2 mt-6">
                <GlowButton variant="secondary" className="flex-1" onClick={() => handleOpenEditModal(store)}>
                  <Edit2 className="w-4 h-4 inline mr-2" />
                  Sửa
                </GlowButton>
                <button
                    onClick={() => openResetPasswordModal(store)}
                    className="flex items-center justify-center gap-2 bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#0f172a] border border-[#e2e8f0] px-4 py-2 rounded-xl transition-colors"
                    title="Đặt lại mật khẩu quản lý"
                >
                    <KeyRound className="w-4 h-4" />
                </button>
                <button
                    onClick={() => openToggleStatusModal(store)}
                    className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl border transition-colors ${
                      store.status === 'ACTIVE'
                        ? 'bg-[#fef2f2] hover:bg-[#fee2e2] text-[#ef4444] border-[#fecaca]'
                        : 'bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#10b981] border-[#a7f3d0]'
                    }`}
                    title={store.status === 'ACTIVE' ? "Khóa chi nhánh" : "Mở khóa chi nhánh"}
                >
                    {store.status === 'ACTIVE' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        ))}
        {paginatedStores.length === 0 && (
          <div className="col-span-full p-8 text-center text-[#64748b] bg-white border border-[#e2e8f0] rounded-2xl">
            Không tìm thấy chi nhánh nào phù hợp.
          </div>
        )}
      </div>

      {/* Điều khiển Phân trang */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-8">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#0f172a] font-medium hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            Trang trước
          </button>
          <div className="flex items-center gap-1 mx-2">
            {Array.from({ length: totalPages }).map((_, idx) => {
              const pageNum = idx + 1;
              return (
                <button
                  key={pageNum}
                  onClick={() => setCurrentPage(pageNum)}
                  className={`w-10 h-10 rounded-xl font-medium transition-all ${
                    currentPage === pageNum
                      ? "bg-[#0ea5e9] text-white shadow-sm shadow-[#0ea5e9]/20"
                      : "bg-white text-[#64748b] border border-[#e2e8f0] hover:bg-[#f8fafc]"
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>
          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#0f172a] font-medium hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            Trang sau
          </button>
        </div>
      )}

      {/* Modal Thêm/Sửa */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f172a]/20 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-[#e2e8f0] animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-[#f1f5f9] flex items-center justify-between bg-[#f8fafc]">
              <h3 className="text-lg font-semibold text-[#0f172a]">
                {editingId ? "Cập nhật Chi nhánh" : "Thêm Chi nhánh mới"}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-2 text-[#64748b] hover:bg-[#e2e8f0] rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {error && (
                <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm">
                  {error}
                </div>
              )}
              
              <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5 col-span-2">
                    <label className="block text-sm font-medium text-[#475569]">Tên chi nhánh <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                      placeholder="VD: NBH Shop - Quận 1"
                    />
                  </div>

                  <div className="space-y-1.5 col-span-2">
                    <label className="block text-sm font-medium text-[#475569]">Địa chỉ <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={formData.contact?.address}
                      onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact!, address: e.target.value }})}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                      placeholder="VD: 123 Lê Lợi, Q.1"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#475569]">Số điện thoại <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={formData.contact?.phone}
                      onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact!, phone: e.target.value }})}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#475569]">Loại cửa hàng</label>
                    <select
                      value={formData.storeType}
                      onChange={(e) => setFormData({ ...formData, storeType: e.target.value })}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                    >
                      <option value="RETAIL">Bán lẻ (Retail)</option>
                      <option value="WHOLESALE">Bán sỉ (Wholesale)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#475569]">Tên quản lý</label>
                    <input
                      type="text"
                      value={formData.storeAdminId?.fullName || ""}
                      onChange={(e) => setFormData({
                        ...formData,
                        storeAdminId: { ...formData.storeAdminId, fullName: e.target.value }
                      })}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                      placeholder="Tên tài khoản quản lý"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#475569]">Email quản lý</label>
                    <input
                      type="email"
                      value={formData.storeAdminId?.email || ""}
                      onChange={(e) => setFormData({
                        ...formData,
                        storeAdminId: { ...formData.storeAdminId, email: e.target.value }
                      })}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                      placeholder="Nhập email của tài khoản quản lý (tùy chọn)"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#475569]">SĐT quản lý</label>
                    <input
                      type="text"
                      value={formData.storeAdminId?.phone || ""}
                      onChange={(e) => setFormData({
                        ...formData,
                        storeAdminId: { ...formData.storeAdminId, phone: e.target.value }
                      })}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                      placeholder="Số điện thoại quản lý"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-[#475569]">
                      {editingId ? "Mật khẩu mới" : "Mật khẩu quản lý"}
                    </label>
                    <input
                      type="text"
                      value={formData.storeAdminId?.password || ""}
                      onChange={(e) => setFormData({
                        ...formData,
                        storeAdminId: { ...formData.storeAdminId, password: e.target.value }
                      })}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9]"
                      placeholder={editingId ? "Nhập mật khẩu mới" : "123456"}
                    />
                  </div>

                  <div className="col-span-2">
                    <p className="text-xs text-[#64748b]">
                      Nếu email đã tồn tại, hệ thống sẽ gán tài khoản đó làm Store Admin. Nếu chưa tồn tại, hệ thống sẽ tạo tài khoản Store Admin mới với mật khẩu trên.
                    </p>
                  </div>
              </div>
            </div>
            <div className="px-6 py-4 bg-[#f8fafc] border-t border-[#f1f5f9] flex justify-end gap-3">
              <button
                onClick={() => setShowModal(false)}
                className="px-5 py-2.5 text-sm font-medium text-[#64748b] bg-white border border-[#e2e8f0] rounded-xl hover:bg-[#f1f5f9] transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={handleSave}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#0ea5e9] rounded-xl hover:bg-[#0284c7] transition-all shadow-sm shadow-[#0ea5e9]/20"
              >
                Lưu Thông Tin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Đặt Lại Mật Khẩu Quản Lý */}
      {isResetPasswordModalOpen && resetPasswordStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-lg font-bold text-[#0f172a]">Đặt Lại Mật Khẩu Quản Lý</h2>
              <button onClick={() => { setIsResetPasswordModalOpen(false); setNewPasswordInput(""); setResetPasswordError(""); }} className="text-[#64748b] hover:text-[#0f172a] transition-colors bg-[#f1f5f9] hover:bg-[#e2e8f0] p-1.5 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-[#64748b]">
                Đặt mật khẩu mới cho quản lý <span className="font-semibold text-[#0f172a]">{resetPasswordStore.storeAdminId?.fullName || resetPasswordStore.storeAdminId?.email}</span>.
              </p>

              {resetPasswordError && (
                <div className="p-3 bg-[#fef2f2] border border-[#fca5a5] text-[#ef4444] rounded-xl text-sm font-medium">
                  {resetPasswordError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#475569]">Mật khẩu mới</label>
                <input
                  type="text"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                  placeholder="Nhập mật khẩu..."
                  required
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => { setIsResetPasswordModalOpen(false); setNewPasswordInput(""); setResetPasswordError(""); }}
                  className="flex-1 px-4 py-2 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors text-sm"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={confirmResetPassword}
                  className="flex-1 px-4 py-2 rounded-xl font-medium text-white bg-[#0ea5e9] hover:bg-[#0284c7] shadow-sm hover:shadow transition-all text-sm"
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Xác nhận Xóa Chi Nhánh */}
      {isDeleteModalOpen && storeToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden text-center p-6">
            <div className="w-16 h-16 rounded-full bg-[#fef2f2] flex items-center justify-center mx-auto mb-4">
              <X className="w-8 h-8 text-[#ef4444]" />
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mb-2">Xóa Chi Nhánh?</h2>
            <p className="text-[#64748b] mb-6">
              Bạn có chắc chắn muốn xóa chi nhánh <span className="font-semibold text-[#0f172a]">{storeToDelete.name}</span>? Mọi dữ liệu tồn kho liên quan có thể bị ảnh hưởng!
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => { setIsDeleteModalOpen(false); setStoreToDelete(null); }}
                className="flex-1 px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 px-5 py-2.5 rounded-xl font-medium text-white bg-[#ef4444] hover:bg-[#dc2626] shadow-sm hover:shadow transition-all"
              >
                Xóa ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận Đổi Trạng Thái */}
      {isToggleStatusModalOpen && storeToToggle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden text-center p-6">
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
              storeToToggle.status === 'ACTIVE' ? 'bg-[#fef2f2]' : 'bg-[#ecfdf5]'
            }`}>
              {storeToToggle.status === 'ACTIVE' ? (
                <Lock className="w-8 h-8 text-[#ef4444]" />
              ) : (
                <Unlock className="w-8 h-8 text-[#10b981]" />
              )}
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mb-2">
              {storeToToggle.status === 'ACTIVE' ? 'Tạm Ngưng Chi Nhánh?' : 'Mở Lại Chi Nhánh?'}
            </h2>
            <p className="text-[#64748b] mb-6">
              {storeToToggle.status === 'ACTIVE' ? (
                <>Bạn có chắc chắn muốn tạm ngưng chi nhánh <span className="font-semibold text-[#0f172a]">{storeToToggle.name}</span>?</>
              ) : (
                <>Bạn có chắc chắn muốn mở lại chi nhánh <span className="font-semibold text-[#0f172a]">{storeToToggle.name}</span>?</>
              )}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => { setIsToggleStatusModalOpen(false); setStoreToToggle(null); }}
                className="flex-1 px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={confirmToggleStatus}
                className={`flex-1 px-5 py-2.5 rounded-xl font-medium text-white shadow-sm hover:shadow transition-all ${
                  storeToToggle.status === 'ACTIVE'
                    ? 'bg-[#ef4444] hover:bg-[#dc2626]'
                    : 'bg-[#10b981] hover:bg-[#059669]'
                }`}
              >
                {storeToToggle.status === 'ACTIVE' ? 'Tạm ngưng' : 'Mở lại'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
