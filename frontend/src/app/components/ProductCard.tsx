import { Trash2, Eye, Edit } from "lucide-react";
import { Link, useNavigate } from "react-router";

interface ProductCardProps {
  id: string;
  name: string;
  category: string;
  image: string;
  status: "active" | "out_of_stock";
  price: number;
  storeId?: number;
  canEdit?: boolean;
  onDelete?: (id: string, name: string) => void;
}

export function ProductCard({ id, name, category, image, status, price, storeId, canEdit = true, onDelete }: ProductCardProps) {
  const navigate = useNavigate();
  const detailPath = storeId ? `/products/${id}?storeId=${storeId}` : `/products/${id}`;

  return (
    <div className="group relative bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden hover:border-[#0ea5e9]/40 transition-all duration-300 shadow-sm hover:shadow-md">
      <div className="aspect-[3/4] overflow-hidden bg-[#f0f9ff]">
        <img
          src={image}
          alt={name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between mb-2">
          <div>
            <h3 className="text-[#0f172a] font-semibold mb-1">{name}</h3>
            <p className="text-sm text-[#64748b]">{category}</p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              status === "active"
                ? "bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]"
                : "bg-[#fef2f2] text-[#ef4444] border border-[#fca5a5]"
            }`}
          >
            {status === "active" ? "Đang bán" : "Ngừng bán"}
          </span>
        </div>

        {/* Hiển thị giá bằng VNĐ */}
        <p className="text-[#0ea5e9] font-bold mb-4">{price.toLocaleString('vi-VN')}đ</p>

        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <Link
            to={detailPath}
            className="flex-1 flex items-center justify-center gap-2 bg-[#0ea5e9] hover:bg-[#0284c7] text-white py-2 rounded-xl transition-colors font-medium text-sm shadow-sm"
          >
            <Eye className="w-4 h-4" />
            <span>Xem</span>
          </Link>
          {canEdit && <button
            onClick={() => navigate(detailPath)}
            className="flex items-center justify-center gap-2 bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#475569] border border-[#e2e8f0] px-3 py-2 rounded-xl transition-colors"
            title="Chỉnh sửa sản phẩm"
          >
            <Edit className="w-4 h-4" />
          </button>}
          {onDelete && (
            <button
              onClick={() => onDelete(id, name)}
              className="flex items-center justify-center gap-2 bg-[#fef2f2] hover:bg-[#fee2e2] text-[#ef4444] border border-[#fecaca] px-3 py-2 rounded-xl transition-colors"
              title="Ngừng bán sản phẩm"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
