import { useState } from "react";
import { GlowButton } from "../components/GlowButton";
import { Plus, Edit2, Trash2, Folder, Tag } from "lucide-react";

const categories = [
  { id: 1, name: "Váy", parent: null, productCount: 324 },
  { id: 2, name: "Váy Dạ Hội", parent: "Váy", productCount: 145 },
  { id: 3, name: "Váy Thường Ngày", parent: "Váy", productCount: 179 },
  { id: 4, name: "Áo", parent: null, productCount: 456 },
  { id: 5, name: "Áo Blouse", parent: "Áo", productCount: 198 },
  { id: 6, name: "Áo T-Shirt", parent: "Áo", productCount: 258 },
  { id: 7, name: "Quần", parent: null, productCount: 389 },
  { id: 8, name: "Áo Khoác", parent: null, productCount: 234 },
];

const brands = [
  { id: 1, name: "NBH Collection", country: "Việt Nam", productCount: 234, logo: "https://placehold.co/100x100/e0f2fe/0ea5e9?text=NBH" },
  { id: 2, name: "Urban Elite", country: "Ý", productCount: 189, logo: "https://placehold.co/100x100/e0f2fe/0ea5e9?text=UE" },
  { id: 3, name: "Modern Chic", country: "Mỹ", productCount: 312, logo: "https://placehold.co/100x100/e0f2fe/0ea5e9?text=MC" },
  { id: 4, name: "Classic Heritage", country: "Anh", productCount: 156, logo: "https://placehold.co/100x100/e0f2fe/0ea5e9?text=CH" },
];

export function CategoriesBrands() {
  const [activeTab, setActiveTab] = useState<"categories" | "brands">("categories");

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#0f172a] mb-2 tracking-tight">Danh Mục & Thương Hiệu</h1>
          <p className="text-[#64748b]">Quản lý danh mục và thương hiệu sản phẩm</p>
        </div>
        <GlowButton variant="primary">
          <Plus className="w-5 h-5 inline mr-2" />
          Thêm {activeTab === "categories" ? "Danh Mục" : "Thương Hiệu"}
        </GlowButton>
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
          <Folder className="w-4 h-4" />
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

      {activeTab === "categories" ? (
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full">
            <thead>
              <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Tên danh mục</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Danh mục cha</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Số sản phẩm</th>
                <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr
                  key={category.id}
                  className={`border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors ${
                    !category.parent ? "bg-[#f0f9ff]" : ""
                  }`}
                >
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-2">
                      {!category.parent && <Folder className="w-4 h-4 text-[#0ea5e9]" />}
                      <span className={`${category.parent ? "text-[#475569] pl-6" : "text-[#0f172a] font-semibold"}`}>
                        {category.name}
                      </span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-[#64748b]">{category.parent || "—"}</td>
                  <td className="py-4 px-6 text-[#0ea5e9] font-semibold">{category.productCount}</td>
                  <td className="py-4 px-6">
                    <div className="flex gap-3">
                      <button className="flex items-center gap-1.5 text-[#0ea5e9] hover:text-[#0284c7] transition-colors text-sm font-medium">
                        <Edit2 className="w-4 h-4" />
                        Sửa
                      </button>
                      <button className="flex items-center gap-1.5 text-[#ef4444] hover:text-[#dc2626] transition-colors text-sm font-medium">
                        <Trash2 className="w-4 h-4" />
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {brands.map((brand) => (
            <div
              key={brand.id}
              className="bg-white border border-[#e2e8f0] rounded-2xl p-6 hover:border-[#0ea5e9]/40 transition-all duration-300 shadow-sm hover:shadow-md"
            >
              <div className="flex items-center gap-4 mb-4">
                <div className="w-16 h-16 bg-[#f0f9ff] rounded-xl overflow-hidden ring-2 ring-[#bae6fd] flex-shrink-0">
                  <img src={brand.logo} alt={brand.name} className="w-full h-full object-cover" />
                </div>
                <div>
                  <h3 className="text-[#0f172a] font-semibold">{brand.name}</h3>
                  <p className="text-sm text-[#64748b]">{brand.country}</p>
                </div>
              </div>

              <div className="mb-4 pb-4 border-b border-[#f1f5f9]">
                <p className="text-sm text-[#64748b] mb-1 font-medium">Số sản phẩm</p>
                <p className="text-2xl font-bold text-[#0ea5e9]">{brand.productCount}</p>
              </div>

              <div className="flex gap-2">
                <button className="flex-1 flex items-center justify-center gap-2 bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#0f172a] border border-[#e2e8f0] py-2 rounded-xl transition-colors font-medium text-sm">
                  <Edit2 className="w-4 h-4" />
                  Sửa
                </button>
                <button className="flex items-center justify-center gap-2 bg-[#fef2f2] hover:bg-[#fee2e2] text-[#ef4444] border border-[#fecaca] px-3 py-2 rounded-xl transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
