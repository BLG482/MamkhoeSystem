import { useState, useEffect } from "react";
import { useParams, useNavigate, Link, useSearchParams } from "react-router";
import { ArrowLeft, Save, Trash2, Loader2, AlertCircle, Plus, Package, Image as ImageIcon } from "lucide-react";
import productService, { Product, ProductVariant } from "../../services/productService";
import categoryService, { Category } from "../../services/categoryService";
import brandService, { Brand } from "../../services/brandService";
import { resolveStoreId } from "../../utils/storeResolver";
import { ConfirmDialog } from "../components/ConfirmDialog";

export function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [product, setProduct] = useState<Product | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [storeId, setStoreId] = useState<number | undefined>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Form state (clone of product for editing)
  const [form, setForm] = useState<Product | null>(null);
  const [uploading, setUploading] = useState(false);
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isStoreInventoryOnly = user?.role !== "ROLE_ADMIN";

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setError("");
      const result = await productService.uploadImage(file, "inventory");
      if (result && result.url) {
        setForm(prev => {
          if (!prev) return null;
          return { ...prev, images: [{ imageUrl: result.url, isPrimary: true, isMain: true }] };
        });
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

  useEffect(() => {
    const init = async () => {
      if (!id) return;
      try {
        setLoading(true);
        const storeIdFromUrl = searchParams.get("storeId");
        const resolvedStoreId = storeIdFromUrl ? Number(storeIdFromUrl) : await resolveStoreId();
        setStoreId(resolvedStoreId);

        const [productData, categoriesData, brandsData] = await Promise.all([
          productService.getProductById(Number(id), resolvedStoreId),
          categoryService.getAllCategories(resolvedStoreId),
          brandService.getAllBrands(),
        ]);

        setProduct(productData);
        setForm(productData);
        setCategories(categoriesData);
        setBrands(brandsData);
      } catch (err: any) {
        setError(err.response?.data?.message || "Không thể tải thông tin sản phẩm.");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [id, searchParams]);

  const setField = (key: keyof Product, value: any) =>
    setForm(prev => prev ? { ...prev, [key]: value } : null);

  const setVariant = (i: number, key: keyof ProductVariant, value: any) => {
    setForm(prev => {
      if (!prev) return null;
      const variants = [...(prev.variants ?? [])];
      variants[i] = { ...variants[i], [key]: value };
      return { ...prev, variants };
    });
  };

  const addVariant = () => {
    setForm(prev => {
      if (!prev) return null;
      return { ...prev, variants: [...(prev.variants ?? []), { size: "", color: "", sku: "", price: 0 }] };
    });
  };

  const removeVariant = (i: number) => {
    setForm(prev => {
      if (!prev) return null;
      return { ...prev, variants: (prev.variants ?? []).filter((_, idx) => idx !== i) };
    });
  };

  const handleSave = async () => {
    if (!form || !id) return;
    if (isStoreInventoryOnly && form.status !== "inactive") {
      setError("Sản phẩm này chỉ có trong kho chi nhánh. Hãy chọn ngừng bán để xóa khỏi kho chi nhánh này.");
      return;
    }
    if (!form.name.trim()) { setError("Tên sản phẩm không được để trống."); return; }
    try {
      setSaving(true);
      setError("");
      await productService.updateProduct(Number(id), form, storeId);
      if (isStoreInventoryOnly && form.status === "inactive") {
        navigate("/products");
        return;
      }
      setProduct(form);
      setSuccessMsg("Cập nhật sản phẩm thành công!");
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (err: any) {
      setError(err.response?.data?.message || "Không thể cập nhật sản phẩm.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    try {
      setDeleting(true);
      await productService.deleteProduct(Number(id), storeId);
      navigate("/products");
    } catch (err: any) {
      setError(err.response?.data?.message || "Không thể xóa sản phẩm này.");
      setDeleting(false);
    }
  };

  const getProductImage = () => {
    const activeImages = form?.images || product?.images;
    if (activeImages && activeImages.length > 0) {
      const primary = activeImages.find(img => img.isPrimary || img.isMain);
      return primary ? primary.imageUrl : activeImages[0].imageUrl;
    }
    return `https://placehold.co/600x800/e0f2fe/0ea5e9?text=${encodeURIComponent(form?.name?.substring(0, 2) ?? product?.name?.substring(0, 2) ?? 'SP')}`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 gap-3 text-[#64748b]">
        <Loader2 className="w-6 h-6 animate-spin text-[#0ea5e9]" />
        <span>Đang tải thông tin sản phẩm...</span>
      </div>
    );
  }

  if (error && !form) {
    return (
      <div className="max-w-[1600px] mx-auto">
        <Link to="/products" className="inline-flex items-center gap-2 text-[#0ea5e9] hover:text-[#0284c7] transition-colors font-medium mb-6">
          <ArrowLeft className="w-4 h-4" /> Quay lại Sản Phẩm
        </Link>
        <div className="flex items-center gap-3 p-6 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-2xl">
          <AlertCircle className="w-6 h-6 flex-shrink-0" />
          <p className="font-medium">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-6 pb-10">
      <div className="flex items-center justify-between">
        <Link
          to="/products"
          className="inline-flex items-center gap-2 text-[#0ea5e9] hover:text-[#0284c7] transition-colors font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Sản Phẩm
        </Link>

        {!isStoreInventoryOnly && <div className="flex gap-3">
          <button
            onClick={() => setShowDeleteDialog(true)}
            disabled={deleting}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#fef2f2] hover:bg-[#fee2e2] text-[#ef4444] border border-[#fecaca] rounded-xl transition-colors font-medium text-sm disabled:opacity-60"
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            Xóa Sản Phẩm
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#0ea5e9] hover:bg-[#0284c7] text-white rounded-xl transition-colors font-semibold text-sm shadow-sm disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Lưu Thay Đổi
          </button>
        </div>}
      </div>

      {/* Success / Error banners */}
      {successMsg && (
        <div className="flex items-center gap-2 px-4 py-3 bg-[#ecfdf5] border border-[#a7f3d0] text-[#059669] rounded-xl text-sm font-medium">
          <span className="w-2 h-2 rounded-full bg-[#10b981]" />
          {successMsg}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-3 p-4 bg-[#fef2f2] border border-[#fecaca] text-[#ef4444] rounded-xl text-sm font-medium">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left: Image */}
        <div className="space-y-4">
          <div className="aspect-[3/4] bg-[#f8fafc] border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
            <img
              src={getProductImage()}
              alt={product?.name ?? "Sản phẩm"}
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).src = `https://placehold.co/600x800/e0f2fe/0ea5e9?text=No+Image`;
              }}
            />
          </div>
          <div className="bg-white border border-[#e2e8f0] rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#475569] flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#64748b]" />
                Ảnh đại diện sản phẩm
              </p>
              {!isStoreInventoryOnly && form?.images?.[0]?.imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setForm(prev => {
                      if (!prev) return null;
                      return { ...prev, images: [] };
                    });
                  }}
                  disabled={isStoreInventoryOnly}
                  className="text-xs font-semibold text-red-600 hover:text-red-800 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Xóa ảnh
                </button>
              )}
            </div>

            {form?.images?.[0]?.imageUrl ? (
              <div className="relative w-full h-32 border border-[#e2e8f0] rounded-xl overflow-hidden flex items-center justify-center bg-slate-50">
                <img
                  src={form.images[0].imageUrl}
                  alt="preview"
                  className="h-full w-auto object-contain"
                />
              </div>
            ) : (
              <div className="relative w-full h-32 border-2 border-dashed border-[#e2e8f0] hover:border-[#0ea5e9] rounded-xl flex flex-col items-center justify-center bg-[#f8fafc] cursor-pointer hover:bg-[#f0f9ff] transition-all">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  disabled={uploading || isStoreInventoryOnly}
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
        </div>

        {/* Right: Form */}
        <div className="space-y-6">
          {/* Basic Info */}
          <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0ea5e9] to-[#6366f1] flex items-center justify-center">
                <Package className="w-4 h-4 text-white" />
              </div>
              <h2 className="text-lg font-bold text-[#0f172a]">Thông Tin Sản Phẩm</h2>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#475569] mb-1">Tên sản phẩm <span className="text-red-500">*</span></label>
            <input
                type="text"
                value={form?.name ?? ""}
                onChange={(e) => setField("name", e.target.value)}
                disabled={isStoreInventoryOnly}
                className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-[#475569] mb-1">Danh mục</label>
                <select
                  value={form?.categoryId ?? ""}
                  onChange={(e) => setField("categoryId", Number(e.target.value))}
                  disabled={isStoreInventoryOnly}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
                >
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#475569] mb-1">Thương hiệu</label>
                <select
                  value={form?.brandId ?? ""}
                  onChange={(e) => setField("brandId", Number(e.target.value))}
                  disabled={isStoreInventoryOnly}
                  className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
                >
                  {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#475569] mb-1">Trạng thái</label>
              <select
                value={form?.status ?? "active"}
                onChange={(e) => setField("status", e.target.value)}
                disabled={isStoreInventoryOnly}
                className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
              >
                <option value="active">Đang bán (active)</option>
                <option value="inactive">Ngừng bán (inactive)</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#475569] mb-1">Mô tả</label>
              <textarea
                rows={3}
                value={form?.description ?? ""}
                onChange={(e) => setField("description", e.target.value)}
                disabled={isStoreInventoryOnly}
                className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all resize-none"
              />
            </div>
          </div>

          {/* Variants */}
          <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#0f172a]">Biến Thể Sản Phẩm</h3>
              <button
                onClick={addVariant}
                disabled={isStoreInventoryOnly}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#0ea5e9] hover:text-[#0284c7] px-3 py-1.5 rounded-lg hover:bg-[#e0f2fe] transition-all"
              >
                <Plus className="w-4 h-4" /> Thêm biến thể
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                    <th className="w-16 text-left text-[#64748b] text-sm font-semibold py-3 px-3">Ảnh</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-3 px-3">Size</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-3 px-3">Màu</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-3 px-3">Giá (đ)</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-3 px-3">SKU</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {(form?.variants ?? []).map((variant, i) => (
                    <tr key={i} className="border-b border-[#e2e8f0]">
                      <td className="py-2 px-2">
                        <div className="relative w-11 h-11 border-2 border-dashed border-[#e2e8f0] hover:border-[#0ea5e9] rounded-lg overflow-hidden flex items-center justify-center bg-[#f8fafc] cursor-pointer transition-all">
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleVariantImageUpload(i, e)}
                            className="absolute inset-0 opacity-0 cursor-pointer z-10"
                            disabled={variantUploadingIndex === i || isStoreInventoryOnly}
                          />
                          {variantUploadingIndex === i ? (
                            <span className="w-4 h-4 border border-[#0ea5e9]/30 border-t-[#0ea5e9] rounded-full animate-spin" />
                          ) : variant.imageUrl ? (
                            <img src={variant.imageUrl} alt="variant" className="w-full h-full object-cover" />
                          ) : (
                            <Plus className="w-4 h-4 text-[#94a3b8]" />
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={variant.size}
                          onChange={(e) => setVariant(i, "size", e.target.value)}
                          disabled={isStoreInventoryOnly}
                          placeholder="S, M, L..."
                          className="w-full px-2.5 py-1.5 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={variant.color}
                          onChange={(e) => setVariant(i, "color", e.target.value)}
                          disabled={isStoreInventoryOnly}
                          placeholder="Đen, Trắng..."
                          className="w-full px-2.5 py-1.5 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          value={variant.price || ""}
                          onChange={(e) => setVariant(i, "price", Number(e.target.value))}
                          disabled={isStoreInventoryOnly}
                          placeholder="199000"
                          className="w-full px-2.5 py-1.5 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={variant.sku}
                          onChange={(e) => setVariant(i, "sku", e.target.value)}
                          disabled={isStoreInventoryOnly}
                          placeholder="SKU-001"
                          className="w-full px-2.5 py-1.5 text-sm border border-[#e2e8f0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] text-[#0f172a]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <button
                          onClick={() => removeVariant(i)}
                          disabled={isStoreInventoryOnly || (form?.variants ?? []).length <= 1}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-[#94a3b8] hover:text-[#ef4444] hover:bg-[#fef2f2] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                          title="Xóa biến thể"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(form?.variants ?? []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#94a3b8] text-sm">
                        Chưa có biến thể nào. Thêm biến thể để bắt đầu.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={showDeleteDialog}
        title="Xóa hoặc ngừng bán sản phẩm?"
        description="Sản phẩm mới chưa có tồn kho, phiếu nhập hoặc đơn hàng sẽ được xóa hẳn. Nếu đã có lịch sử, hệ thống sẽ giữ lại dữ liệu và chuyển sang ngừng bán."
        itemName={product?.name}
        confirmLabel="Xác nhận"
        cancelLabel="Hủy"
        loading={deleting}
        onCancel={() => setShowDeleteDialog(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
