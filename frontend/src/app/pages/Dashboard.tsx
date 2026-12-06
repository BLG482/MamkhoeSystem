import { useState, useEffect } from "react";
import { StatCard } from "../components/StatCard";
import { Package, AlertTriangle, ShoppingCart, TrendingUp, Users, Loader2, Coins, Percent, Award, UserCheck, Store as StoreIcon } from "lucide-react";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import dashboardService, {
  CategoryPerformanceData,
  DashboardActivity,
  DashboardStats,
  TopProduct,
  StoreRevenue,
  TopCustomer,
  TopEmployee,
} from "../../services/dashboardService";
import { normalizeRole } from "../../utils/roleUtils";
import storeService, { Store } from "../../services/storeService";

interface RevenuePoint {
  date: string;
  sales: number;
}

const toNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatCurrency = (value: unknown): string =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(toNumber(value));

const formatNumber = (value: unknown): string =>
  new Intl.NumberFormat("vi-VN").format(toNumber(value));

const formatRelativeTime = (createdAt: string | null): string => {
  if (!createdAt) return "";

  const timestamp = new Date(createdAt).getTime();
  if (Number.isNaN(timestamp)) return "";

  const diffMs = Date.now() - timestamp;
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return "Vừa xong";
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ngày trước`;

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(timestamp);
};

const getActivityColor = (type: string): string => {
  if (type === "order") return "bg-[#10b981]";
  if (type === "import") return "bg-[#0ea5e9]";
  if (type === "alert") return "bg-[#ef4444]";
  return "bg-[#64748b]";
};

const COLORS = ["#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#f43f5e", "#14b8a6", "#64748b"];

export function Dashboard() {
  const [filterDays, setFilterDays] = useState<number>(7);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [chartData, setChartData] = useState<RevenuePoint[]>([]);
  const [categoryData, setCategoryData] = useState<CategoryPerformanceData[]>([]);
  const [recentActivity, setRecentActivity] = useState<DashboardActivity[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [topCustomers, setTopCustomers] = useState<TopCustomer[]>([]);
  const [topEmployees, setTopEmployees] = useState<TopEmployee[]>([]);
  const [storeRevenue, setStoreRevenue] = useState<StoreRevenue[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<number | "">("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const isAdmin = normalizeRole(user?.role) === "ROLE_ADMIN";

  useEffect(() => {
    if (!isAdmin) return;
    const fetchStores = async () => {
      try {
        const data = await storeService.getAllStores();
        setStores(data);
      } catch (err) {
        console.warn("Không tải được danh sách chi nhánh dashboard:", err);
      }
    };
    fetchStores();
  }, [isAdmin]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setErrorMsg(null);
        const dashboardStoreId = isAdmin && selectedStoreId ? Number(selectedStoreId) : undefined;
        const [statsData, revenueData] = await Promise.all([
          dashboardService.getStats(filterDays, dashboardStoreId),
          dashboardService.getRevenueChart(filterDays, dashboardStoreId),
        ]);

        const [categoryPerformance, activityData, topProductsData, storeRevenueData, topCustomersData, topEmployeesData] = await Promise.all([
          dashboardService.getCategoryPerformance(filterDays, dashboardStoreId).catch((err) => {
            console.warn("Không tải được dữ liệu doanh thu theo danh mục:", err);
            return [];
          }),
          dashboardService.getRecentActivity(8, dashboardStoreId).catch((err) => {
            console.warn("Không tải được dữ liệu hoạt động gần đây:", err);
            return [];
          }),
          dashboardService.getTopSellingProducts(filterDays, 5, dashboardStoreId).catch((err) => {
            console.warn("Không tải được dữ liệu sản phẩm bán chạy:", err);
            return [];
          }),
          isAdmin
            ? dashboardService.getStoreRevenue(filterDays).catch((err) => {
                console.warn("Không tải được dữ liệu doanh thu chi nhánh:", err);
                return [];
              })
            : Promise.resolve([]),
          dashboardService.getTopCustomers(filterDays, 5, dashboardStoreId).catch((err) => {
            console.warn("Không tải được dữ liệu khách hàng tiêu dùng hàng đầu:", err);
            return [];
          }),
          dashboardService.getTopEmployees(filterDays, 5, dashboardStoreId).catch((err) => {
            console.warn("Không tải được dữ liệu nhân viên xuất sắc:", err);
            return [];
          }),
        ]);

        setStats(statsData);
        setChartData(
          revenueData.map((item) => ({
            date: item.date,
            sales: toNumber(item.revenue),
          }))
        );
        setCategoryData(
          categoryPerformance.map((item) => ({
            name: item.name || "Chưa phân loại",
            value: toNumber(item.value),
          }))
        );
        setRecentActivity(activityData);
        setTopProducts(topProductsData);
        if (dashboardStoreId) {
          const selectedStore = stores.find((store) => Number(store.id) === dashboardStoreId);
          setStoreRevenue(selectedStore
            ? storeRevenueData.filter((item) => item.storeName === selectedStore.name)
            : storeRevenueData
          );
        } else {
          setStoreRevenue(storeRevenueData);
        }
        setTopCustomers(topCustomersData);
        setTopEmployees(topEmployeesData);
      } catch (err: any) {
        console.error("Lỗi tải dữ liệu dashboard:", err);
        const backendError = typeof err.response?.data === "string" ? err.response.data : err.response?.data?.message;
        setErrorMsg(backendError || err.message || "Không thể tải dữ liệu dashboard.");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [filterDays, selectedStoreId, isAdmin, stores]);

  if (loading) {
    return (
      <div className="p-10 flex justify-center text-[#0ea5e9]">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (errorMsg) {
    return <div className="p-10 text-center text-red-500 font-medium">Lỗi: {errorMsg}</div>;
  }

  if (!stats) return null;

  const totalCategoryRevenue = categoryData.reduce((sum, item) => sum + item.value, 0);
  const selectedStore = isAdmin && selectedStoreId
    ? stores.find((store) => Number(store.id) === Number(selectedStoreId))
    : null;
  const dashboardScopeLabel = selectedStore?.name || "toàn hệ thống";

  return (
    <div className="max-w-[1600px] mx-auto space-y-8">
      <div className="relative h-[220px] bg-gradient-to-br from-[#0ea5e9] via-[#38bdf8] to-[#7dd3fc] rounded-2xl overflow-hidden shadow-md">
        <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-8">
          <h1 className="text-4xl font-extrabold text-white mb-3 drop-shadow-sm tracking-tight">
            NBH Shop - Hệ thống quản lý
          </h1>
          <p className="text-white/85 text-lg font-medium">Tổng quan dữ liệu vận hành theo quyền tài khoản</p>
        </div>
      </div>

      <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-[#e2e8f0] shadow-sm flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a]">Báo cáo phân tích</h2>
          <p className="text-[#64748b] text-sm">Xem chi tiết kết quả kinh doanh và tồn kho {isAdmin ? `(${dashboardScopeLabel})` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center justify-end">
          {isAdmin && (
            <div className="flex items-center gap-2 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-3 py-2">
              <StoreIcon className="w-4 h-4 text-[#64748b]" />
              <select
                value={selectedStoreId}
                onChange={(e) => setSelectedStoreId(e.target.value ? Number(e.target.value) : "")}
                className="bg-transparent text-[#0f172a] text-sm font-medium focus:outline-none cursor-pointer max-w-[220px]"
              >
                <option value="">Tất cả chi nhánh</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>{store.name}</option>
                ))}
              </select>
            </div>
          )}
          {[
            { label: "7 ngày qua", value: 7 },
            { label: "30 ngày qua", value: 30 },
            { label: "6 tháng qua", value: 180 },
            { label: "1 năm qua", value: 365 },
          ].map((opt) => (
            <button
              key={opt.value}
              onClick={() => setFilterDays(opt.value)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                filterDays === opt.value
                  ? "bg-[#0ea5e9] text-white shadow-sm"
                  : "bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] border border-[#e2e8f0]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
        <StatCard title="Doanh thu" value={formatCurrency(stats.totalRevenue)} icon={TrendingUp} />
        <StatCard 
          title="Lợi nhuận gộp" 
          value={formatCurrency(stats.totalProfit)} 
          icon={Coins} 
          trend={{ value: `Tỷ suất: ${(stats.profitMargin || 0).toFixed(1)}%`, isPositive: true }}
        />
        <StatCard title="Đơn trung bình (AOV)" value={formatCurrency(stats.averageOrderValue)} icon={ShoppingCart} />
        <StatCard title="Tổng đơn hàng" value={formatNumber(stats.totalOrders)} icon={Package} />
        <StatCard title="Tỷ lệ hủy đơn" value={`${(stats.cancellationRate || 0).toFixed(1)}%`} icon={Percent} />
        <StatCard title="Khách đã mua" value={formatNumber(stats.totalCustomers)} icon={Users} />
        <StatCard title="Sản phẩm đang theo dõi" value={formatNumber(stats.totalProducts)} icon={Package} />
        <StatCard title="Cảnh báo cao" value={formatNumber(stats.highStockCount)} icon={Package} />
        <StatCard title="Cảnh báo thấp" value={formatNumber(stats.lowStockCount)} icon={AlertTriangle} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <h3 className="text-[#0f172a] font-bold text-lg mb-6">
            Doanh số {filterDays === 7 ? "7 ngày qua" : filterDays === 30 ? "30 ngày qua" : filterDays === 180 ? "6 tháng qua" : "1 năm qua"}
          </h3>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={13} />
              <YAxis stroke="#94a3b8" fontSize={13} tickFormatter={(value) => formatNumber(value)} />
              <Tooltip
                formatter={(value) => [formatCurrency(value), "Doanh thu"]}
                contentStyle={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  color: "#0f172a",
                  boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
                }}
              />
              <Line
                type="monotone"
                dataKey="sales"
                stroke="#0ea5e9"
                strokeWidth={3}
                dot={{ fill: "#0ea5e9", r: 5, strokeWidth: 2, stroke: "#fff" }}
                activeDot={{ r: 7, fill: "#0ea5e9", stroke: "#fff", strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <h3 className="text-[#0f172a] font-bold text-lg mb-6">
            Doanh thu theo danh mục {filterDays === 7 ? "7 ngày qua" : filterDays === 30 ? "30 ngày qua" : filterDays === 180 ? "6 tháng qua" : "1 năm qua"}
          </h3>
          {categoryData.length > 0 ? (
            <div className="flex flex-col md:flex-row items-center justify-between gap-6 h-[280px]">
              {/* Left Side: Centered Donut with Total inside */}
              <div className="relative w-full md:w-1/2 h-[240px] flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={85}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {categoryData.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => [formatCurrency(value), "Doanh thu"]}
                      contentStyle={{
                        backgroundColor: "#ffffff",
                        border: "1px solid #e2e8f0",
                        borderRadius: "12px",
                        color: "#0f172a",
                        boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                
                {/* Center text of the Donut */}
                <div className="absolute flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="text-[10px] text-[#64748b] font-bold uppercase tracking-wider">Tổng cộng</span>
                  <span className="text-base font-extrabold text-[#0f172a] mt-0.5">
                    {new Intl.NumberFormat("vi-VN", {
                      notation: "compact",
                      maximumFractionDigits: 1
                    }).format(totalCategoryRevenue)}đ
                  </span>
                </div>
              </div>

              {/* Right Side: Custom Premium Legend */}
              <div className="w-full md:w-1/2 overflow-y-auto max-h-[240px] pr-2 space-y-2 scrollbar-thin">
                {categoryData.map((item, index) => {
                  const pct = totalCategoryRevenue > 0 ? (item.value / totalCategoryRevenue) * 100 : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between p-2 rounded-xl hover:bg-[#f8fafc] transition-colors">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: COLORS[index % COLORS.length] }}
                        />
                        <span className="text-sm font-semibold text-[#475569] truncate">{item.name}</span>
                      </div>
                      <div className="text-right ml-4 flex-shrink-0">
                        <span className="text-sm font-bold text-[#0f172a]">{formatCurrency(item.value)}</span>
                        <span className="text-xs text-[#94a3b8] block font-medium">{pct.toFixed(1)}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="h-[280px] flex items-center justify-center text-[#64748b] text-sm">
              Chưa có doanh thu theo danh mục trong khoảng thời gian này.
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
        <h3 className="text-[#0f172a] font-bold text-lg mb-6">
          Top 5 Sản Phẩm Bán Chạy Nhất ({filterDays === 7 ? "7 ngày qua" : filterDays === 30 ? "30 ngày qua" : filterDays === 180 ? "6 tháng qua" : "1 năm qua"})
        </h3>
        {topProducts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Sản phẩm</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">SKU</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Thuộc tính</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Đã bán</th>
                  <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.map((prod, idx) => (
                  <tr key={`${prod.sku}-${idx}`} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        {prod.imageUrl ? (
                          <img src={prod.imageUrl} alt={prod.productName} className="w-10 h-10 object-cover rounded-lg border border-[#e2e8f0]" />
                        ) : (
                          <div className="w-10 h-10 bg-[#f1f5f9] rounded-lg border border-[#e2e8f0] flex items-center justify-center text-xs text-[#94a3b8]">
                            No image
                          </div>
                        )}
                        <span className="text-[#0f172a] font-medium">{prod.productName}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-[#475569] font-mono text-sm">{prod.sku}</td>
                    <td className="py-4 px-6 text-[#475569] text-sm">
                      {prod.color || prod.size ? (
                        <div className="flex gap-2">
                          {prod.color && <span className="px-2 py-0.5 bg-[#f1f5f9] border border-[#e2e8f0] rounded text-xs">Màu: {prod.color}</span>}
                          {prod.size && <span className="px-2 py-0.5 bg-[#f1f5f9] border border-[#e2e8f0] rounded text-xs">Size: {prod.size}</span>}
                        </div>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="py-4 px-6 text-[#0f172a] font-semibold">{prod.quantitySold}</td>
                    <td className="py-4 px-6 text-[#0ea5e9] font-bold">{formatCurrency(prod.totalRevenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-[#64748b] text-sm border border-dashed border-[#cbd5e1] rounded-xl">
            Chưa có sản phẩm bán chạy trong khoảng thời gian này.
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isAdmin && (
          <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
            <h3 className="text-[#0f172a] font-bold text-lg mb-6">
              Doanh thu theo chi nhánh ({filterDays === 7 ? "7 ngày qua" : filterDays === 30 ? "30 ngày qua" : filterDays === 180 ? "6 tháng qua" : "1 năm qua"})
            </h3>
            {storeRevenue.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={storeRevenue}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="storeName" stroke="#94a3b8" fontSize={13} />
                  <YAxis stroke="#94a3b8" fontSize={13} tickFormatter={(value) => formatNumber(value)} />
                  <Tooltip
                    formatter={(value) => [formatCurrency(value), "Doanh thu"]}
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "12px",
                      color: "#0f172a",
                      boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
                    }}
                  />
                  <Bar dataKey="revenue" fill="#10b981" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[280px] flex items-center justify-center text-[#64748b] text-sm">
                Chưa có dữ liệu doanh thu của các chi nhánh.
              </div>
            )}
          </div>
        )}

        <div className={`bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm ${!isAdmin && "lg:col-span-2"}`}>
          <h3 className="text-[#0f172a] font-bold text-lg mb-4">Hoạt động gần đây</h3>
          {recentActivity.length > 0 ? (
            <div className="space-y-3">
              {recentActivity.map((activity, index) => (
                <div
                  key={`${activity.type}-${activity.createdAt}-${index}`}
                  className="flex items-center justify-between p-4 bg-[#f8fafc] rounded-xl border border-[#e2e8f0] hover:border-[#0ea5e9]/30 hover:bg-[#f0f9ff] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${getActivityColor(activity.type)}`} />
                    <span className="text-[#0f172a] font-medium truncate">{activity.action}</span>
                  </div>
                  <span className="text-[#94a3b8] text-sm whitespace-nowrap ml-4">
                    {formatRelativeTime(activity.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-center text-[#64748b] text-sm border border-dashed border-[#cbd5e1] rounded-xl">
              Chưa có hoạt động gần đây.
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 5 Customers */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <h3 className="text-[#0f172a] font-bold text-lg mb-6 flex items-center gap-2">
            <Award className="w-5 h-5 text-[#f59e0b]" />
            Top 5 Khách Hàng Thân Thiết ({filterDays === 7 ? "7 ngày qua" : filterDays === 30 ? "30 ngày qua" : filterDays === 180 ? "6 tháng qua" : "1 năm qua"})
          </h3>
          {topCustomers.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 w-12">Hạng</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Khách hàng</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Số điện thoại</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Số đơn mua</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Tổng chi tiêu</th>
                  </tr>
                </thead>
                <tbody>
                  {topCustomers.map((cust, idx) => (
                    <tr key={`${cust.phone}-${idx}`} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                      <td className="py-4 px-6 font-bold text-center">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold ${
                          idx === 0 ? "bg-[#fef08a] text-[#a16207]" : idx === 1 ? "bg-[#e2e8f0] text-[#475569]" : idx === 2 ? "bg-[#ffedd5] text-[#c2410c]" : "bg-[#f1f5f9] text-[#64748b]"
                        }`}>
                          {idx + 1}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-[#0f172a] font-medium">{cust.fullName}</td>
                      <td className="py-4 px-6 text-[#475569]">{cust.phone || "-"}</td>
                      <td className="py-4 px-6 text-[#0f172a] font-semibold">{cust.orderCount}</td>
                      <td className="py-4 px-6 text-[#10b981] font-bold">{formatCurrency(cust.totalSpent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-[#64748b] text-sm border border-dashed border-[#cbd5e1] rounded-xl">
              Chưa có dữ liệu khách hàng trong khoảng thời gian này.
            </div>
          )}
        </div>

        {/* Top 5 Employees */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-sm">
          <h3 className="text-[#0f172a] font-bold text-lg mb-6 flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#0ea5e9]" />
            Top 5 Nhân Viên Doanh Số Tốt ({filterDays === 7 ? "7 ngày qua" : filterDays === 30 ? "30 ngày qua" : filterDays === 180 ? "6 tháng qua" : "1 năm qua"})
          </h3>
          {topEmployees.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6 w-12">Hạng</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Nhân viên</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Email</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Số đơn bán</th>
                    <th className="text-left text-[#64748b] text-sm font-semibold py-4 px-6">Doanh số</th>
                  </tr>
                </thead>
                <tbody>
                  {topEmployees.map((emp, idx) => (
                    <tr key={`${emp.email}-${idx}`} className="border-b border-[#e2e8f0] hover:bg-[#f8fafc] transition-colors">
                      <td className="py-4 px-6 font-bold text-center">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold ${
                          idx === 0 ? "bg-[#fef08a] text-[#a16207]" : idx === 1 ? "bg-[#e2e8f0] text-[#475569]" : idx === 2 ? "bg-[#ffedd5] text-[#c2410c]" : "bg-[#f1f5f9] text-[#64748b]"
                        }`}>
                          {idx + 1}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-[#0f172a] font-medium">{emp.fullName}</td>
                      <td className="py-4 px-6 text-[#475569]">{emp.email}</td>
                      <td className="py-4 px-6 text-[#0f172a] font-semibold">{emp.orderCount}</td>
                      <td className="py-4 px-6 text-[#0ea5e9] font-bold">{formatCurrency(emp.totalRevenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-[#64748b] text-sm border border-dashed border-[#cbd5e1] rounded-xl">
              Chưa có dữ liệu nhân viên bán hàng trong khoảng thời gian này.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
