import { useState, useEffect } from "react";
import { useSearchParams } from "react-router";
import { Edit2, Plus, X, Lock, Unlock, KeyRound } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import employeeService from "../../services/employeeService";
import storeService, { Store } from "../../services/storeService";
import userService from "../../services/userService";
import { isAdminRole } from "../../utils/roleUtils";

export function Employees() {
  const [searchParams] = useSearchParams();
  const searchVal = (searchParams.get("search") || "").toLowerCase().trim();
  const [employees, setEmployees] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [stores, setStores] = useState<Store[]>([]);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, string>>({});

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);

  // Phân trang & bộ lọc
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [selectedStore, setSelectedStore] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<string>("");

  // Add Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formData, setFormData] = useState({ fullName: "", position: "", email: "", phone: "", storeId: 0, createAccount: true, password: "123456" });
  const [addError, setAddError] = useState("");

  // Edit Modal states
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({ id: 0, fullName: "", position: "", email: "", phone: "", storeId: 0, userId: 0 as number | undefined });
  const [editError, setEditError] = useState("");

  // Reset Password Modal states
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [resetPasswordEmployee, setResetPasswordEmployee] = useState<any>(null);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [resetPasswordError, setResetPasswordError] = useState("");

  // Toggle Status Confirm Modal states
  const [isToggleStatusModalOpen, setIsToggleStatusModalOpen] = useState(false);
  const [employeeToToggle, setEmployeeToToggle] = useState<any>(null);

  const fetchEmployees = async () => {
    setIsLoading(true);
    try {
      const data = await employeeService.getAllEmployees();
      setEmployees(data);
    } catch (err: any) {
      console.error("Lỗi khi tải nhân viên:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchStores = async () => {
    try {
      const data = await storeService.getAllStores();
      setStores(data);
      // Set default storeId khi form mở
      if (data.length > 0) {
        setFormData(prev => ({ ...prev, storeId: data[0].id! }));
      }
    } catch (err) {
      console.error("Lỗi khi tải danh sách cửa hàng:", err);
    }
  };

  useEffect(() => {
    fetchEmployees();
    fetchStores();
  }, []);

  // Handlers for Add
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Kiểm tra số điện thoại nếu có nhập
    const phoneRegex = /^0[0-9]{9}$/;
    if (formData.phone && !phoneRegex.test(formData.phone)) {
      setAddError("Số điện thoại phải bắt đầu bằng số 0 và có đúng 10 chữ số");
      return;
    }
    // Kiểm tra email nếu có nhập
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (formData.email && !emailRegex.test(formData.email)) {
      setAddError("Email không đúng định dạng (ví dụ: nhanvien@gmail.com)");
      return;
    }
    try {
      setAddError("");
      await employeeService.createEmployee(formData);
      setIsAddModalOpen(false);
      setFormData({ fullName: "", position: "", email: "", phone: "", storeId: stores[0]?.id || 0, createAccount: true, password: "123456" });
      fetchEmployees();
    } catch (err: any) {
      console.error("Lỗi khi thêm nhân viên:", err);
      const backendError = err.response?.data?.message || err.response?.data || "Không thể thêm nhân viên. Vui lòng kiểm tra lại thông tin.";
      setAddError(typeof backendError === "string" ? backendError : JSON.stringify(backendError));
    }
  };

  // Handlers for Edit
  const openEditModal = (emp: any) => {
    setEditFormData({
      id: emp.id,
      fullName: emp.fullName || "",
      position: emp.position || "",
      email: emp.email || "",
      phone: emp.phone || "",
      storeId: emp.storeId || 1,
      userId: emp.userId
    });
    setEditError("");
    setIsEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Kiểm tra số điện thoại nếu có nhập
    const phoneRegex = /^0[0-9]{9}$/;
    if (editFormData.phone && !phoneRegex.test(editFormData.phone)) {
      setEditError("Số điện thoại phải bắt đầu bằng số 0 và có đúng 10 chữ số");
      return;
    }
    // Kiểm tra email nếu có nhập
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (editFormData.email && !emailRegex.test(editFormData.email)) {
      setEditError("Email không đúng định dạng (ví dụ: nhanvien@gmail.com)");
      return;
    }
    try {
      setEditError("");
      await employeeService.updateEmployee(editFormData.id, {
        fullName: editFormData.fullName,
        position: editFormData.position,
        email: editFormData.email,
        phone: editFormData.phone,
        storeId: editFormData.storeId
      });
      setIsEditModalOpen(false);

      // Nếu người dùng vừa đổi email của chính mình, bắt buộc đăng xuất
      if (editFormData.userId === user?.id && editFormData.email !== user?.email) {
        alert("Bạn đã thay đổi Email đăng nhập. Vui lòng đăng nhập lại với Email mới!");
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        window.location.href = "/login";
        return;
      }

      fetchEmployees();
    } catch (err: any) {
      console.error("Lỗi khi sửa nhân viên:", err);
      const backendError = err.response?.data?.message || err.response?.data || "Không thể cập nhật nhân viên.";
      setEditError(typeof backendError === "string" ? backendError : JSON.stringify(backendError));
    }
  };

  // Handlers for Reset Password Modal
  const openResetPasswordModal = (emp: any) => {
    if (!emp.userId) {
      alert("Nhân viên này chưa có tài khoản đăng nhập để đặt lại mật khẩu.");
      return;
    }
    setResetPasswordEmployee(emp);
    setNewPasswordInput("");
    setResetPasswordError("");
    setIsResetPasswordModalOpen(true);
  };

  const confirmResetPassword = async () => {
    if (!resetPasswordEmployee) return;
    if (!newPasswordInput.trim()) {
      setResetPasswordError("Vui lòng nhập mật khẩu mới.");
      return;
    }
    try {
      setResetPasswordError("");
      const changedPassword = newPasswordInput.trim();
      await userService.resetPassword(resetPasswordEmployee.userId, changedPassword);
      setVisiblePasswords((prev) => ({ ...prev, [resetPasswordEmployee.id]: changedPassword }));
      setIsResetPasswordModalOpen(false);
      setNewPasswordInput("");
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data || "Không thể đặt lại mật khẩu nhân viên.";
      setResetPasswordError(typeof msg === "string" ? msg : JSON.stringify(msg));
    }
  };

  // Handler mở Modal xác nhận khóa / mở khóa nhân viên
  const openToggleStatusModal = (emp: any) => {
    setEmployeeToToggle(emp);
    setIsToggleStatusModalOpen(true);
  };

  const confirmToggleStatus = async () => {
    if (!employeeToToggle) return;
    const newStatus = employeeToToggle.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const label = newStatus === "ACTIVE" ? "mở khóa" : "khóa";
    try {
      await employeeService.changeEmployeeStatus(employeeToToggle.id, newStatus);
      setIsToggleStatusModalOpen(false);
      setEmployeeToToggle(null);
      fetchEmployees();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data || `Không thể ${label} nhân viên.`;
      alert(typeof msg === "string" ? msg : JSON.stringify(msg));
    }
  };

  // Lọc + tìm kiếm + phân trang
  const filteredEmployees = employees.filter((emp) => {
    if (searchVal && !emp.fullName?.toLowerCase().includes(searchVal) && !emp.email?.toLowerCase().includes(searchVal) && !emp.phone?.includes(searchVal)) return false;
    if (selectedStore && String(emp.storeId) !== selectedStore) return false;
    if (selectedStatus && emp.status !== selectedStatus) return false;
    return true;
  });
  const totalPages = Math.ceil(filteredEmployees.length / itemsPerPage);
  const paginatedEmployees = filteredEmployees.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Nhân Viên</h1>
          <p className="text-[#64748b]">Quản lý thành viên nhóm</p>
        </div>
        <GlowButton variant="primary" onClick={() => setIsAddModalOpen(true)}>
          <Plus className="w-5 h-5 inline mr-2" />
          Thêm Nhân Viên
        </GlowButton>
      </div>

      {/* Bộ lọc Chi nhánh & Trạng thái */}
      <div className="flex flex-wrap items-center gap-4 bg-white border border-[#e2e8f0] p-4 rounded-2xl shadow-sm">
        {isAdmin && (
          <div className="flex flex-col min-w-[200px]">
            <label className="text-xs font-semibold text-[#64748b] mb-1.5">Chi nhánh</label>
            <select
              value={selectedStore}
              onChange={(e) => { setSelectedStore(e.target.value); setCurrentPage(1); }}
              className="bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] rounded-xl py-2 px-3 text-[#0f172a] text-sm outline-none transition-all cursor-pointer"
            >
              <option value="">Tất cả chi nhánh</option>
              {stores.map(s => (
                <option key={s.id} value={String(s.id)}>{s.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-col min-w-[200px]">
          <label className="text-xs font-semibold text-[#64748b] mb-1.5">Trạng thái</label>
          <select
            value={selectedStatus}
            onChange={(e) => { setSelectedStatus(e.target.value); setCurrentPage(1); }}
            className="bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] rounded-xl py-2 px-3 text-[#0f172a] text-sm outline-none transition-all cursor-pointer"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Hoạt động</option>
            <option value="SUSPENDED">Đã khóa</option>
          </select>
        </div>
        {(selectedStore || selectedStatus) && (
          <button
            onClick={() => { setSelectedStore(""); setSelectedStatus(""); setCurrentPage(1); }}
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
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Nhân viên</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Chức vụ</th>
                {isAdmin && <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Vai trò</th>}
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Chi nhánh</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Liên hệ</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Ngày vào</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Trạng thái</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748b]">Đang tải dữ liệu...</td>
                </tr>
              ) : paginatedEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748b]">Chưa có dữ liệu nhân viên</td>
                </tr>
              ) : (
                paginatedEmployees.map((employee) => (
                  <tr key={employee.id} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <span className="text-[#0f172a] font-medium">{employee.fullName}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-[#0ea5e9] font-medium">{employee.position || 'Nhân viên'}</td>
                    {isAdmin && (
                      <td className="py-4 px-6">
                        <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${employee.role === 'ROLE_STORE_ADMIN' ? 'bg-[#fef2f2] text-[#ef4444]' : 'bg-[#f0f9ff] text-[#0ea5e9]'}`}>
                          {employee.role === 'ROLE_STORE_ADMIN' ? 'Quản lý CN' : (employee.role === 'ROLE_ADMIN' ? 'Admin Tổng' : 'Nhân viên')}
                        </span>
                      </td>
                    )}
                    <td className="py-4 px-6 text-[#475569]">{employee.storeName || `CH ${employee.storeId}`}</td>
                    <td className="py-4 px-6">
                      <div className="text-sm text-[#475569]">
                        <div>{employee.email || '—'}</div>
                        <div>{employee.phone || '—'}</div>
                        {visiblePasswords[employee.id] && (
                          <div className="mt-1 text-[#0f172a]">
                            MK vừa đặt: <span className="font-semibold">{visiblePasswords[employee.id]}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-6 text-[#475569]">{employee.hireDate || '—'}</td>
                    <td className="py-4 px-6">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${employee.status === 'ACTIVE' ? "bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]" : "bg-[#fef2f2] text-[#ef4444] border border-[#fca5a5]"}`}>
                        {employee.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex gap-3">
                        <button onClick={() => openEditModal(employee)} className="text-[#0ea5e9] hover:text-[#0284c7] transition-colors p-1 bg-[#f0f9ff] hover:bg-[#e0f2fe] rounded" title="Sửa">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {employee.userId !== user?.id && (
                          <button
                            onClick={() => openToggleStatusModal(employee)}
                            title={employee.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa'}
                            className={`transition-colors p-1 rounded ${
                              employee.status === 'ACTIVE'
                                ? 'text-[#f59e0b] bg-[#fffbeb] hover:bg-[#fef3c7]'
                                : 'text-[#10b981] bg-[#ecfdf5] hover:bg-[#d1fae5]'
                            }`}
                          >
                            {employee.status === 'ACTIVE' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                          </button>
                        )}
                        <button onClick={() => openResetPasswordModal(employee)} className="text-[#0f172a] hover:text-[#334155] transition-colors p-1 bg-[#f8fafc] hover:bg-[#f1f5f9] rounded" title="Đặt lại mật khẩu">
                          <KeyRound className="w-4 h-4" />
                        </button>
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

      {/* Modal Thêm Nhân Viên */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Thêm Nhân Viên Mới</h2>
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
                <label className="text-sm font-semibold text-[#475569]">Họ và tên <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#475569]">Số điện thoại</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#475569]">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({...formData, email: e.target.value})}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#475569]">Chức vụ</label>
                  <input
                    type="text"
                    value={formData.position}
                    onChange={(e) => setFormData({...formData, position: e.target.value})}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                    placeholder="Ví dụ: Thu ngân, Bán hàng..."
                  />
                </div>
                {isAdmin && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#475569]">Chi nhánh <span className="text-red-500">*</span></label>
                    <select
                      value={formData.storeId}
                      onChange={(e) => setFormData({...formData, storeId: Number(e.target.value)})}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all"
                      required
                    >
                      {stores.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-[#475569]">
                <input
                  type="checkbox"
                  checked={formData.createAccount}
                  onChange={(e) => setFormData({ ...formData, createAccount: e.target.checked })}
                  className="h-4 w-4 rounded border-[#cbd5e1]"
                />
                Cấp tài khoản đăng nhập cho nhân viên
              </label>
              {formData.createAccount && (
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#475569]">Mật khẩu đăng nhập</label>
                  <input
                    type="text"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                    placeholder="123456"
                  />
                </div>
              )}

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

      {/* Modal Sửa Nhân Viên */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-lg shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-xl font-bold text-[#0f172a]">Sửa Thông Tin Nhân Viên</h2>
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
                <label className="text-sm font-semibold text-[#475569]">Họ và tên <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={editFormData.fullName}
                  onChange={(e) => setEditFormData({...editFormData, fullName: e.target.value})}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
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
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#475569]">Chức vụ</label>
                  <input
                    type="text"
                    value={editFormData.position}
                    onChange={(e) => setEditFormData({...editFormData, position: e.target.value})}
                    className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all placeholder-[#94a3b8]"
                  />
                </div>
                {isAdmin && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#475569]">Chi nhánh <span className="text-red-500">*</span></label>
                    <select
                      value={editFormData.storeId}
                      onChange={(e) => setEditFormData({...editFormData, storeId: Number(e.target.value)})}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/20 rounded-xl py-2.5 px-4 text-[#0f172a] outline-none transition-all"
                      required
                    >
                      {stores.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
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

      {/* Modal Đặt Lại Mật Khẩu */}
      {isResetPasswordModalOpen && resetPasswordEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-[#e2e8f0]">
              <h2 className="text-lg font-bold text-[#0f172a]">Đặt Lại Mật Khẩu</h2>
              <button onClick={() => { setIsResetPasswordModalOpen(false); setNewPasswordInput(""); setResetPasswordError(""); }} className="text-[#64748b] hover:text-[#0f172a] transition-colors bg-[#f1f5f9] hover:bg-[#e2e8f0] p-1.5 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-[#64748b]">
                Đặt mật khẩu mới cho nhân viên <span className="font-semibold text-[#0f172a]">{resetPasswordEmployee.fullName}</span>.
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
      {/* Modal Xác nhận Khóa/Mở khóa Nhân Viên */}
      {isToggleStatusModalOpen && employeeToToggle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.1)] overflow-hidden text-center p-6">
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
              employeeToToggle.status === 'ACTIVE' ? 'bg-[#fffbeb]' : 'bg-[#ecfdf5]'
            }`}>
              {employeeToToggle.status === 'ACTIVE' ? (
                <Lock className="w-8 h-8 text-[#f59e0b]" />
              ) : (
                <Unlock className="w-8 h-8 text-[#10b981]" />
              )}
            </div>
            <h2 className="text-xl font-bold text-[#0f172a] mb-2">
              {employeeToToggle.status === 'ACTIVE' ? 'Khóa Nhân Viên?' : 'Mở Khóa Nhân Viên?'}
            </h2>
            <p className="text-[#64748b] mb-6">
              {employeeToToggle.status === 'ACTIVE' ? (
                <>Bạn có chắc chắn muốn khóa nhân viên <span className="font-semibold text-[#0f172a]">{employeeToToggle.fullName}</span>? Họ sẽ không thể đăng nhập vào hệ thống.</>  
              ) : (
                <>Bạn có chắc chắn muốn mở khóa cho nhân viên <span className="font-semibold text-[#0f172a]">{employeeToToggle.fullName}</span>?
                </>
              )}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => { setIsToggleStatusModalOpen(false); setEmployeeToToggle(null); }}
                className="flex-1 px-5 py-2.5 rounded-xl font-medium text-[#64748b] hover:text-[#0f172a] bg-[#f1f5f9] hover:bg-[#e2e8f0] transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={confirmToggleStatus}
                className={`flex-1 px-5 py-2.5 rounded-xl font-medium text-white shadow-sm hover:shadow transition-all ${
                  employeeToToggle.status === 'ACTIVE'
                    ? 'bg-[#f59e0b] hover:bg-[#d97706]'
                    : 'bg-[#10b981] hover:bg-[#059669]'
                }`}
              >
                {employeeToToggle.status === 'ACTIVE' ? 'Khóa ngay' : 'Mở khóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
