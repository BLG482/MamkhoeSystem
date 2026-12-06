import { useState, useEffect } from "react";
import { useSearchParams } from "react-router";
import { ProductCard } from "../components/ProductCard";
import { GlowButton } from "../components/GlowButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  Plus, Filter, X, Trash2, PackagePlus, ChevronDown, ChevronLeft, ChevronRight, Image as ImageIcon, Tag, Layers
} from "lucide-react";
import productService, { Product, ProductVariant } from "../../services/productService";
import categoryService, { Category } from "../../services/categoryService";
import brandService, { Brand } from "../../services/brandService";
import { isAdminRole } from "../../utils/roleUtils";

// ─── Blank variant helper ─────────────────────────────────────
const PRODUCT_PAGE_SIZE = 12;

const blankVariant = (): ProductVariant => ({ size: "", color: "", sku: "", price: 0 });

// ─── Add Product Modal ────────────────────────────────────────
interface AddProductModalProps {
  categories: Category[];
  brands: Brand[];
  storeId: number | undefined;
  onClose: () => void;
  onSuccess: () => void;
}

function AddProductModal({ categories, brands, storeId, onClose, onSuccess }: AddProductModalProps) {
  const [form, setForm] = useState<Product>({
    name: "",
    categoryId: categories[0]?.id ?? 0,
    brandId: brands[0]?.id ?? 0,
    description: "",
    status: "active",
    variants: [blankVariant()],
    images: [{ imageUrl: "", isPrimary: true }],
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setError("");
      const result = await productService.uploadImage(file, "inventory");
      if (result && result.url) {
        setImageUrl(result.url);
      } else {
        throw new Error("Không lấy được URL ảnh từ kết quả upload.");
      }
    } catch (err: any) {
      console.error(err);
      setError(err?.response?.data?.message || err?.message || "Tải ảnh lên thất bại.");
    } finally {
      setUploading(false);
    }
  };

  const [variantUploadingIndex, setVariantUploadingIndex] = useState<number | null>(null);

  const handleVariantImageUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setVariantUploadingIndex(index);
      setError("");
      const result = await productService.uploadImage(file, "inventory/variants");
      if (result && result.url) {
        setVariant(index, "imageUrl", result.url);
      } else {
        throw new Error("Không lấy được URL ảnh biến thể.");
      }
    } catch (err: any) {
      console.error(err);
      setError(err?.response?.data?.message || err?.message || "Tải ảnh biến thể thất bại.");
    } finally {
      setVariantUploadingIndex(null);
    }
  };

  const setField = (key: keyof Product, value: any) =>
    setForm(prev => ({ ...prev, [key]: value }));

  // Variant helpers
  const setVariant = (i: number, key: keyof ProductVariant, value: any) => {
    setForm(prev => {
      const variants = [...(prev.variants ?? [])];
      variants[i] = { ...variants[i], [key]: value };
      return { ...prev, variants };
    });
  };
  const addVariant = () =>
    setForm(prev => ({ ...prev, variants: [...(prev.variants ?? []), blankVariant()] }));
  const removeVariant = (i: number) =>
    setForm(prev => ({ ...prev, variants: (prev.variants ?? []).filter((_, idx) => idx !== i) }));

  // Image helper
  const setImageUrl = (url: string) =>
    setForm(prev => ({ ...prev, images: [{ imageUrl: url, isPrimary: true, isMain: true }] }));

  const handleSubmit = async () => {
    if (!form.name.trim()) { setError("Tên sản phẩm không được để trống."); return; }
    if (!form.categoryId) { setError("Vui lòng chọn danh mục."); return; }
    if (!form.brandId) { setError("Vui lòng chọn thương hiệu."); return; }
    const variants = form.variants ?? [];
    if (variants.length === 0) { setError("Cần ít nhất 1 biến thể sản phẩm."); return; }
    for (const v of variants) {
      if (!v.size.trim() || !v.color.trim() || !v.sku.trim() || v.price <= 0) {
        setError("Vui lòng điền đầy đủ thông tin tất cả biến thể (size, màu, SKU, giá > 0).");
        return;
      }
    }

    try {
      setSubmitting(true);
      setError("");
      const payload: Product = {
        ...form,
        images: form.images?.[0]?.imageUrl.trim()
          ? form.images.map(img => ({ ...img, isPrimary: true, isMain: true }))
          : [],
      };
      await productService.createProduct(payload, storeId);
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data || "Tạo sản phẩm thất bại.";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(15,23,42,0.6)", backdropFilter: "blur(6px)" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl flex flex-col"
        style={{ maxHeight: "92vh", animation: "slideUp .28s cubic-bezier(.34,1.56,.64,1)" }}
      >
        <style>{`
          @keyframes slideUp {
            from { opacity:0; transform:translateY(20px) scale(.97) }
            to   { opacity:1; transform:translateY(0) scale(1) }
          }
        `}</style>

        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-[#f1f5f9] flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0ea5e9] to-[#6366f1] flex items-center justify-center shadow">
              <PackagePlus className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0f172a]">Thêm Sản Phẩm Mới</h2>
              <p className="text-xs text-[#94a3b8]">Điền thông tin sản phẩm và các biến thể</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#f1f5f9] text-[#94a3b8] transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 px-7 py-6 space-y-6">

          {/* Error banner */}
          {error && (
            <div className="flex items-start gap-2 p-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm">
              <X className="w-4 h-4 mt-0.5 flex-shrink-0" onClick={() => setError("")} />
              {error}
            </div>
          )}

          {/* Thông tin cơ bản */}
          <section>
            <h3 className="text-sm font-semibold text-[#475569] uppercase tracking-wider mb-3 flex items-center gap-2">
              <Tag className="w-4 h-4" /> Thông tin cơ bản
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-[#374151] mb-1">
                  Tên sản phẩm <span className="text-[#ef4444]">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={e => setField("name", e.target.value)}
                  placeholder="VD: Áo Thun Basic Oversize"
                  className="w-full px-4 py-2.5 border border-[#e2e8f0] rounded-xl text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/30 focus:border-[#0ea5e9] transition-all"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#374151] mb-1">
                    Danh mục <span className="text-[#ef4444]">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={form.categoryId}
                      onChange={e => setField("categoryId", Number(e.target.value))}
                      className="w-full px-4 py-2.5 border border-[#e2e8f0] rounded-xl text-[#0f172a] appearance-none focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/30 focus:border-[#0ea5e9] transition-all"
                    >
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#94a3b8] pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#374151] mb-1">
                    Thương hiệu <span className="text-[#ef4444]">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={form.brandId}
                      onChange={e => setField("brandId", Number(e.target.value))}
                      className="w-full px-4 py-2.5 border border-[#e2e8f0] rounded-xl text-[#0f172a] appearance-none focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/30 focus:border-[#0ea5e9] transition-all"
                    >
                      {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#94a3b8] pointer-events-none" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#374151] mb-1">Mô tả</label>
                <textarea
                  value={form.description}
                  onChange={e => setField("description", e.target.value)}
                  placeholder="Mô tả ngắn về sản phẩm..."
                  rows={2}
                  className="w-full px-4 py-2.5 border border-[#e2e8f0] rounded-xl text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/30 focus:border-[#0ea5e9] transition-all resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#374151] mb-1 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#64748b]" />
                    Ảnh sản phẩm
                  </label>
                  {form.images?.[0]?.imageUrl ? (
                    <div className="relative group w-full h-32 border border-[#e2e8f0] rounded-xl overflow-hidden shadow-sm flex items-center justify-center bg-slate-50">
                      <img
                        src={form.images[0].imageUrl}
                        alt="preview"
                        className="h-full w-auto object-contain"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                        <button
                          type="button"
                          onClick={() => setImageUrl("")}
                          className="p-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-all"
                          title="Xóa ảnh"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full h-32 border-2 border-dashed border-[#e2e8f0] hover:border-[#0ea5e9] rounded-xl flex flex-col items-center justify-center bg-[#f8fafc] cursor-pointer hover:bg-[#f0f9ff] transition-all">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        disabled={uploading}
                      />
                      {uploading ? (
                        <div className="flex flex-col items-center gap-2">
                          <span className="w-5 h-5 border-2 border-[#0ea5e9]/30 border-t-[#0ea5e9] rounded-full animate-spin" />
                          <span className="text-[11px] font-semibold text-[#0ea5e9]">Đang tải lên...</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-[#64748b]">
                          <Plus className="w-5 h-5 text-[#94a3b8]" />
                          <span className="text-xs font-semibold">Tải ảnh từ máy</span>
                          <span className="text-[10px] text-[#94a3b8]">JPG, PNG, WEBP</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#374151] mb-1">Trạng thái</label>
                  <div className="relative">
                    <select
                      value={form.status}
                      onChange={e => setField("status", e.target.value)}
                      className="w-full px-4 py-2.5 border border-[#e2e8f0] rounded-xl text-[#0f172a] appearance-none focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/30 focus:border-[#0ea5e9] transition-all"
                    >
                      <option value="active">Đang bán (active)</option>
                      <option value="inactive">Ngừng bán (inactive)</option>
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#94a3b8] pointer-events-none" />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Biến thể */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[#475569] uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-4 h-4" /> Biến thể sản phẩm
                <span className="text-xs font-normal normal-case text-[#94a3b8]">(size, màu, giá)</span>
              </h3>
              <button
                type="button"
                onClick={addVariant}
                className="flex items-center gap-1.5 text-xs font-semibold text-[#0ea5e9] hover:text-[#0284c7] px-3 py-1.5 rounded-lg hover:bg-[#e0f2fe] transition-all"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm biến thể
              </button>
            </div>

            <div className="space-y-3">
              {(form.variants ?? []).map((v, i) => (
                <div key={i} className="grid grid-cols-[auto_1fr_1fr_1fr_1.4fr_auto] gap-2 items-center p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl">
                  <div>
                    <label className="block text-[10px] font-semibold text-[#94a3b8] uppercase mb-1">Ảnh</label>
                    <div className="relative w-11 h-11 border-2 border-dashed border-[#e2e8f0] hover:border-[#0ea5e9] rounded-lg overflow-hidden flex items-center justify-center bg-white cursor-pointer transition-all">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleVariantImageUpload(i, e)}
                        className="absolute inset-0 opacity-0 cursor-pointer z-10"
                        disabled={variantUploadingIndex === i}
                      />
                      {variantUploadingIndex === i ? (
                        <span className="w-4 h-4 border border-[#0ea5e9]/30 border-t-[#0ea5e9] rounded-full animate-spin" />
                      ) : v.imageUrl ? (
                        <img src={v.imageUrl} alt="variant" className="w-full h-full object-cover" />
                      ) : (
                        <Plus className="w-4 h-4 text-[#94a3b8]" />
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#94a3b8] uppercase mb-1">Size</label>
                    <input
                      type="text"
                      value={v.size}
                      onChange={e => setVariant(i, "size", e.target.value)}
                      placeholder="S, M, L..."
                      className="w-full px-2.5 py-2 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#94a3b8] uppercase mb-1">Màu</label>
                    <input
                      type="text"
                      value={v.color}
                      onChange={e => setVariant(i, "color", e.target.value)}
                      placeholder="Đen, Trắng..."
                      className="w-full px-2.5 py-2 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#94a3b8] uppercase mb-1">SKU</label>
                    <input
                      type="text"
                      value={v.sku}
                      onChange={e => setVariant(i, "sku", e.target.value)}
                      placeholder="SKU-001"
                      className="w-full px-2.5 py-2 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#94a3b8] uppercase mb-1">Giá (đ)</label>
                    <input
                      type="number"
                      min={0}
                      value={v.price || ""}
                      onChange={e => setVariant(i, "price", Number(e.target.value))}
                      placeholder="199000"
                      className="w-full px-2.5 py-2 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeVariant(i)}
                    disabled={(form.variants ?? []).length <= 1}
                    className="mt-5 w-8 h-8 flex items-center justify-center rounded-lg text-[#94a3b8] hover:text-[#ef4444] hover:bg-[#fef2f2] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                    title="Xoá biến thể"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-7 py-5 border-t border-[#f1f5f9] flex-shrink-0 bg-[#fafafa] rounded-b-3xl">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-[#e2e8f0] text-[#475569] font-medium hover:bg-[#f1f5f9] transition-all"
          >
            Hủy
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="px-6 py-2.5 rounded-xl font-semibold text-white transition-all disabled:opacity-60 flex items-center gap-2"
            style={{ background: "linear-gradient(135deg,#0ea5e9,#6366f1)", boxShadow: submitting ? "none" : "0 4px 16px rgba(14,165,233,0.35)" }}
          >
            {submitting
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Đang lưu...</>
              : <><Plus className="w-4 h-4" /> Tạo Sản Phẩm</>
            }
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────
export function ProductManagement() {
  const [searchParams] = useSearchParams();
  const searchVal = (searchParams.get("search") || "").toLowerCase().trim();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedStatus, setSelectedStatus] = useState("All");

  const [products, setProducts] = useState<Product[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = isAdminRole(user?.role);
  const canManageProducts = isAdmin;

  const fetchData = async (page = currentPage) => {
    try {
      setIsLoading(true);
      const filters = {
        search: searchVal || undefined,
        categoryId: selectedCategory === "All" ? undefined : Number(selectedCategory),
        status: selectedStatus === "All" ? undefined : selectedStatus,
      };
      const [productsData, categoriesData, brandsData] = await Promise.all([
        productService.getProductsPage(undefined, page, PRODUCT_PAGE_SIZE, filters),
        categoryService.getAllCategories(),
        brandService.getAllBrands(),
      ]);
      setProducts(productsData.content);
      setCurrentPage(productsData.number);
      setTotalPages(productsData.totalPages);
      setTotalElements(productsData.totalElements);
      setCategories(categoriesData);
      setBrands(brandsData);
    } catch (err) {
      console.error("Lỗi khi tải dữ liệu sản phẩm:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData(0);
  }, [searchVal, selectedCategory, selectedStatus]);
  const handleAddSuccess = () => {
    setSuccessMsg("Thêm sản phẩm thành công!");
    setCurrentPage(0);
    fetchData(0);
    setTimeout(() => setSuccessMsg(""), 4000);
  };

  const handleDelete = (productId: string, productName: string) => {
    setPendingDelete({ id: productId, name: productName });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      setDeletingProduct(true);
      setErrorMsg("");
      const message = await productService.deleteProduct(Number(pendingDelete.id));
      setSuccessMsg(typeof message === "string" ? message : "Đã cập nhật sản phẩm.");
      setPendingDelete(null);
      const nextPage = filteredProducts.length === 1 && currentPage > 0 ? currentPage - 1 : currentPage;
      setCurrentPage(nextPage);
      fetchData(nextPage);
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || "Không thể xóa sản phẩm này.");
    } finally {
      setDeletingProduct(false);
    }
  };

  const filteredProducts = products;

  const getProductImage = (p: Product) => {
    if (p.images && p.images.length > 0) {
      const primary = p.images.find(img => img.isPrimary || img.isMain);
      return primary ? primary.imageUrl : p.images[0].imageUrl;
    }
    return `https://placehold.co/400x600/e0f2fe/0ea5e9?text=${p.name.substring(0, 2)}`;
  };

  const getProductPrice = (p: Product) => {
    if (p.variants && p.variants.length > 0) return p.variants[0].price || 0;
    return 0;
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 0 || nextPage >= totalPages || nextPage === currentPage) return;
    fetchData(nextPage);
  };

  return (
    <>
    <div className="max-w-[1600px] mx-auto space-y-6 relative pb-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Sản Phẩm</h1>
          <p className="text-[#64748b]">Quản lý kho hàng thời trang của bạn</p>
        </div>
        {canManageProducts && <GlowButton variant="primary" onClick={() => setShowAddModal(true)}>
          <Plus className="w-5 h-5 inline mr-2" />
          Thêm Sản Phẩm
        </GlowButton>}
      </div>

      {/* Success banner */}
      {successMsg && (
        <div className="flex items-center gap-2 px-4 py-3 bg-[#ecfdf5] border border-[#a7f3d0] text-[#059669] rounded-xl text-sm font-medium">
          <span className="w-2 h-2 rounded-full bg-[#10b981]" />
          {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-3 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm font-medium">
          <X className="w-4 h-4" />
          {errorMsg}
        </div>
      )}

      <div className="flex items-center gap-4 p-4 bg-white border border-[#e2e8f0] rounded-2xl shadow-sm">
        <Filter className="w-5 h-5 text-[#64748b]" />


        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
        >
          <option value="All">Tất cả danh mục</option>
          {categories.map(c => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
        >
          <option value="All">Tất cả trạng thái</option>
          <option value="active">Đang bán (active)</option>
          <option value="inactive">Ngừng bán (inactive)</option>
        </select>

        <div className="ml-auto text-[#64748b] font-medium">
          {totalElements} sản phẩm
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-20 text-[#64748b]">Đang tải dữ liệu sản phẩm...</div>
      ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredProducts.length === 0 && (
            <div className="col-span-full flex flex-col items-center py-20 text-[#64748b]">
              <PackagePlus className="w-12 h-12 text-[#cbd5e1] mb-3" />
              <p>Chưa có sản phẩm nào.</p>
              {canManageProducts && <button
                onClick={() => setShowAddModal(true)}
                className="mt-4 px-5 py-2 rounded-xl bg-[#0ea5e9] text-white font-medium hover:bg-[#0284c7] transition-all flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> Thêm sản phẩm đầu tiên
              </button>}
            </div>
          )}
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              id={product.id!.toString()}
              name={product.name}
              category={product.categoryName || "Chưa phân loại"}
              image={getProductImage(product)}
              status={product.status === 'active' ? 'active' : 'out_of_stock'}
              price={getProductPrice(product)}
              canEdit={canManageProducts}
              onDelete={canManageProducts ? handleDelete : undefined}
            />
          ))}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 0}
              className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-[#e2e8f0] bg-white text-[#0f172a] hover:border-[#0ea5e9] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              title="Trang trước"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="min-w-[120px] text-center text-sm font-semibold text-[#475569]">
              Trang {currentPage + 1}/{totalPages}
            </span>
            <button
              type="button"
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage >= totalPages - 1}
              className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-[#e2e8f0] bg-white text-[#0f172a] hover:border-[#0ea5e9] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              title="Trang sau"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        )}
        </>
      )}
    </div>

    {/* Modal thêm sản phẩm */}
    {canManageProducts && showAddModal && (
      <AddProductModal
        categories={categories}
        brands={brands}
        storeId={undefined}
        onClose={() => setShowAddModal(false)}
        onSuccess={handleAddSuccess}
      />
    )}
    <ConfirmDialog
      open={Boolean(pendingDelete)}
      title="Ngừng bán sản phẩm?"
      description="Nếu sản phẩm chưa có kho, đơn hàng hoặc phiếu nhập, hệ thống sẽ xóa hẳn. Nếu đã có lịch sử, sản phẩm sẽ được chuyển sang trạng thái ngừng bán."
      itemName={pendingDelete?.name}
      confirmLabel="Ngừng bán"
      cancelLabel="Hủy"
      loading={deletingProduct}
      onCancel={() => setPendingDelete(null)}
      onConfirm={confirmDelete}
    />
    </>
  );
}
