import { useState, useEffect } from "react";
import { Edit2, Trash2, Plus, Tag, Box, X, Folder } from "lucide-react";
import { GlowButton } from "../components/GlowButton";
import categoryService, { Category } from "../../services/categoryService";
import brandService, { Brand } from "../../services/brandService";
import { isAdminRole } from "../../utils/roleUtils";

export function Categories() {
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);
  const canManageCatalog = isAdmin;

  const [activeTab, setActiveTab] = useState<"categories" | "brands">("categories");
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);

  // Category Modal State
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [categoryFormData, setCategoryFormData] = useState<Category>({ name: "", description: "" });
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);

  // Brand Modal State
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [brandFormData, setBrandFormData] = useState<Brand>({ name: "" });
  const [editingBrandId, setEditingBrandId] = useState<number | null>(null);

  const [error, setError] = useState("");

  const fetchData = async () => {
    try {
      if (activeTab === "categories") {
        const data = await categoryService.getAllCategories();
        setCategories(data);
      } else {
        const data = await brandService.getAllBrands();
        setBrands(data);
      }
    } catch (err) {
      console.error("Lỗi khi tải dữ liệu:", err);
    }
  };

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  // CATEGORY HANDLERS
  const handleSaveCategory = async () => {
    if (!canManageCatalog) return;
    try {
      setError("");
      if (editingCategoryId) {
        await categoryService.updateCategory(editingCategoryId, categoryFormData);
      } else {
        await categoryService.createCategory(categoryFormData);
      }
      setShowCategoryModal(false);
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.message || err.response?.data || "Có lỗi xảy ra");
    }
  };

  const handleDeleteCategory = async (id: number) => {
    if (!canManageCatalog) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa danh mục này?")) return;
    try {
      await categoryService.deleteCategory(id);
      fetchData();
    } catch (err) {
      console.error(err);
      alert("Lỗi khi xóa danh mục.");
    }
  };

  // BRAND HANDLERS
  const handleSaveBrand = async () => {
    if (!canManageCatalog) return;
    try {
      setError("");
      if (editingBrandId) {
        await brandService.updateBrand(editingBrandId, brandFormData);
      } else {
        await brandService.createBrand(brandFormData);
      }
      setShowBrandModal(false);
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.message || err.response?.data || "Có lỗi xảy ra");
    }
  };

  const handleDeleteBrand = async (id: number) => {
    if (!canManageCatalog) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa thương hiệu này?")) return;
    try {
      await brandService.deleteBrand(id);
      fetchData();
    } catch (err) {
      console.error(err);
      alert("Lỗi khi xóa thương hiệu.");
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-6 relative pb-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Danh Mục & Thương Hiệu</h1>
          <p className="text-[#64748b]">Tổ chức danh mục sản phẩm của bạn</p>
        </div>
        {canManageCatalog && (
          <GlowButton
            variant="primary"
            onClick={() => {
              if (activeTab === "categories") {
                setCategoryFormData({ name: "", description: "" });
                setEditingCategoryId(null);
                setShowCategoryModal(true);
              } else {
                setBrandFormData({ name: "" });
                setEditingBrandId(null);
                setShowBrandModal(true);
              }
            }}
          >
            <Plus className="w-5 h-5 inline mr-2" />
            Thêm {activeTab === "categories" ? "Danh Mục" : "Thương Hiệu"}
          </GlowButton>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-[#e2e8f0] bg-white">
        <button
          onClick={() => setActiveTab("categories")}
          className={`flex items-center gap-2 px-6 py-3.5 border-b-2 font-medium transition-all text-sm ${
            activeTab === "categories"
              ? "border-[#0ea5e9] text-[#0ea5e9] bg-[#f0f9ff]"
              : "border-transparent text-[#64748b] hover:text-[#0f172a] hover:bg-[#f8fafc]"
          }`}
        >
          <Box className="w-4 h-4" />
          Danh Mục
        </button>
        <button
          onClick={() => setActiveTab("brands")}
          className={`flex items-center gap-2 px-6 py-3.5 border-b-2 font-medium transition-all text-sm ${
            activeTab === "brands"
              ? "border-[#0ea5e9] text-[#0ea5e9] bg-[#f0f9ff]"
              : "border-transparent text-[#64748b] hover:text-[#0f172a] hover:bg-[#f8fafc]"
          }`}
        >
          <Tag className="w-4 h-4" />
          Thương Hiệu
        </button>
      </div>

      {/* Danh sách */}
      {activeTab === "categories" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {categories.length === 0 && <p className="text-[#64748b]">Chưa có danh mục nào.</p>}
          {categories.map((category) => (
            <div
              key={category.id}
              className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden hover:border-[#0ea5e9]/40 transition-all duration-300 shadow-sm hover:shadow-md group flex flex-col"
            >
              <div className="h-32 bg-gradient-to-br from-[#e0f2fe] to-[#bae6fd] flex items-center justify-center">
                <Folder className="w-12 h-12 text-[#0ea5e9] opacity-80 group-hover:scale-110 transition-transform duration-500" />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div className="mb-4">
                  <h3 className="text-[#0f172a] font-semibold mb-1 text-lg">{category.name}</h3>
                  {category.parentName && (
                    <p className="text-sm text-[#64748b]">Thuộc: {category.parentName}</p>
                  )}
                  {category.description && (
                    <p className="text-sm text-[#475569] mt-2 line-clamp-2">{category.description}</p>
                  )}
                </div>
                {canManageCatalog && (
                  <div className="flex gap-2 mt-auto">
                    <button
                      onClick={() => {
                        setCategoryFormData({ name: category.name, description: category.description || "", parentId: category.parentId });
                        setEditingCategoryId(category.id!);
                        setShowCategoryModal(true);
                      }}
                      className="flex-1 flex items-center justify-center gap-2 bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#0f172a] border border-[#e2e8f0] py-2 rounded-xl transition-colors font-medium text-sm"
                    >
                      <Edit2 className="w-4 h-4" />
                      Sửa
                    </button>
                    <button
                      onClick={() => handleDeleteCategory(category.id!)}
                      className="flex items-center justify-center gap-2 bg-[#fef2f2] hover:bg-[#fee2e2] text-[#ef4444] border border-[#fecaca] px-3 py-2 rounded-xl transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
          {brands.length === 0 && <p className="text-[#64748b]">Chưa có thương hiệu nào.</p>}
          {brands.map((brand) => (
            <div
              key={brand.id}
              className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden hover:border-[#0ea5e9]/40 transition-all duration-300 shadow-sm hover:shadow-md group flex flex-col"
            >
              <div className="h-24 bg-gradient-to-tr from-[#f1f5f9] to-[#e2e8f0] flex items-center justify-center p-6">
                <span className="text-3xl font-black text-[#94a3b8] tracking-widest uppercase">{brand.name.substring(0, 2)}</span>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div className="mb-4 text-center">
                  <h3 className="text-[#0f172a] font-semibold text-lg">{brand.name}</h3>
                </div>
                {canManageCatalog && <div className="flex gap-2 mt-auto">
                  <button
                    onClick={() => {
                      setBrandFormData({ name: brand.name });
                      setEditingBrandId(brand.id!);
                      setShowBrandModal(true);
                    }}
                    className="flex-1 flex items-center justify-center gap-2 bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#0f172a] border border-[#e2e8f0] py-2 rounded-xl transition-colors font-medium text-sm"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteBrand(brand.id!)}
                    className="flex-1 flex items-center justify-center gap-2 bg-[#fef2f2] hover:bg-[#fee2e2] text-[#ef4444] border border-[#fecaca] py-2 rounded-xl transition-colors font-medium text-sm"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Category Modal */}
      {canManageCatalog && showCategoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f172a]/20 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-[#e2e8f0] animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-[#f1f5f9] flex items-center justify-between bg-[#f8fafc]">
              <h3 className="text-lg font-semibold text-[#0f172a]">
                {editingCategoryId ? "Cập nhật Danh mục" : "Thêm Danh mục mới"}
              </h3>
              <button
                onClick={() => setShowCategoryModal(false)}
                className="p-2 text-[#64748b] hover:bg-[#e2e8f0] rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {error && (
                <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm">
                  {error}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#475569]">Tên danh mục <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={categoryFormData.name}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, name: e.target.value })}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
                  placeholder="Ví dụ: Áo khoác"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#475569]">Mô tả</label>
                <textarea
                  value={categoryFormData.description}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, description: e.target.value })}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
                  placeholder="Mô tả danh mục..."
                  rows={3}
                />
              </div>
              {/* Optional Parent Category Select could go here */}
            </div>
            <div className="px-6 py-4 bg-[#f8fafc] border-t border-[#f1f5f9] flex justify-end gap-3">
              <button
                onClick={() => setShowCategoryModal(false)}
                className="px-5 py-2.5 text-sm font-medium text-[#64748b] bg-white border border-[#e2e8f0] rounded-xl hover:bg-[#f1f5f9] transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={handleSaveCategory}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#0ea5e9] rounded-xl hover:bg-[#0284c7] transition-all shadow-sm shadow-[#0ea5e9]/20"
              >
                Lưu Thông Tin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Brand Modal */}
      {canManageCatalog && showBrandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f172a]/20 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-[#e2e8f0] animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-[#f1f5f9] flex items-center justify-between bg-[#f8fafc]">
              <h3 className="text-lg font-semibold text-[#0f172a]">
                {editingBrandId ? "Cập nhật Thương hiệu" : "Thêm Thương hiệu mới"}
              </h3>
              <button
                onClick={() => setShowBrandModal(false)}
                className="p-2 text-[#64748b] hover:bg-[#e2e8f0] rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {error && (
                <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm">
                  {error}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#475569]">Tên thương hiệu <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={brandFormData.name}
                  onChange={(e) => setBrandFormData({ ...brandFormData, name: e.target.value })}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
                  placeholder="Ví dụ: Chanel, Gucci..."
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-[#f8fafc] border-t border-[#f1f5f9] flex justify-end gap-3">
              <button
                onClick={() => setShowBrandModal(false)}
                className="px-5 py-2.5 text-sm font-medium text-[#64748b] bg-white border border-[#e2e8f0] rounded-xl hover:bg-[#f1f5f9] transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={handleSaveBrand}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#0ea5e9] rounded-xl hover:bg-[#0284c7] transition-all shadow-sm shadow-[#0ea5e9]/20"
              >
                Lưu Thông Tin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
