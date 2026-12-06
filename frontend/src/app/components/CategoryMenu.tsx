import { Link, useLocation } from "react-router";
import {
  LayoutDashboard,
  MonitorSmartphone, // for POS
  Package,
  Archive,
  PackagePlus,
  ShoppingCart,
  Users,
  UserCog,
  FolderTree,
  Truck,
  Store
} from "lucide-react";
import { normalizeRole } from "../../utils/roleUtils";

const ALL_MENUS = [
  { name: "Dashboard", path: "/", icon: LayoutDashboard, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN"] },
  { name: "POS", path: "/pos", icon: MonitorSmartphone, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN", "ROLE_EMPLOYEE"] },
  { name: "Orders", path: "/orders", icon: ShoppingCart, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN", "ROLE_EMPLOYEE"] },
  { name: "Products", path: "/products", icon: Package, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN"] },
  { name: "Categories & Brands", path: "/categories", icon: FolderTree, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN"] },
  { name: "Inventory", path: "/inventory", icon: Archive, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN", "ROLE_EMPLOYEE"] },
  { name: "Import Goods", path: "/import", icon: PackagePlus, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN"] },
  { name: "Suppliers", path: "/suppliers", icon: Truck, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN"] },
  { name: "Customers", path: "/customers", icon: Users, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN", "ROLE_EMPLOYEE"] },
  { name: "Employees", path: "/employees", icon: UserCog, roles: ["ROLE_ADMIN", "ROLE_STORE_ADMIN"] },
  { name: "Stores", path: "/stores", icon: Store, roles: ["ROLE_ADMIN"] },
];

export function CategoryMenu() {
  const location = useLocation();

  // Lấy thông tin user hiện tại từ localStorage
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const userRole = normalizeRole(user?.role);

  // Lọc menu theo quyền
  const allowedMenus = ALL_MENUS.filter(menu => menu.roles.includes(userRole) || userRole === "ROLE_ADMIN");

  return (
    <div className="bg-white border-b border-[#e2e8f0] shadow-sm relative z-10">
      <div className="max-w-[1600px] mx-auto px-6">
        <div className="flex gap-1 overflow-x-auto scrollbar-thin scrollbar-thumb-[#cbd5e1] scrollbar-track-transparent">
          {allowedMenus.map((category) => {
            const Icon = category.icon;
            const isActive = location.pathname === category.path;

            return (
              <Link
                key={category.path}
                to={category.path}
                className={`flex items-center gap-2 px-4 py-4 border-b-2 transition-all whitespace-nowrap font-medium ${isActive
                    ? "border-[#0ea5e9] text-[#0ea5e9] bg-[#f0f9ff]"
                    : "border-transparent text-[#64748b] hover:text-[#0f172a] hover:bg-[#f8fafc]"
                  }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-sm">{category.name}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
