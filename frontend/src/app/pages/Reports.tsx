import { TrendingUp, Package, Users, DollarSign, Download } from "lucide-react";
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { GlowButton } from "../components/GlowButton";

const revenueData = [
  { month: "Jan", revenue: 42000, cost: 28000, profit: 14000 },
  { month: "Feb", revenue: 51000, cost: 32000, profit: 19000 },
  { month: "Mar", revenue: 48000, cost: 30000, profit: 18000 },
  { month: "Apr", revenue: 62000, cost: 38000, profit: 24000 },
  { month: "May", revenue: 75000, cost: 45000, profit: 30000 },
  { month: "Jun", revenue: 68000, cost: 42000, profit: 26000 },
];

const topProducts = [
  { name: "Silk Evening Dress", sold: 234, revenue: 70166 },
  { name: "Leather Jacket", sold: 189, revenue: 85031 },
  { name: "Cashmere Sweater", sold: 312, revenue: 59277 },
  { name: "Tailored Blazer", sold: 156, revenue: 51474 },
  { name: "Denim Jeans", sold: 445, revenue: 57846 },
];

const categoryDistribution = [
  { name: "Dresses", value: 35, color: "#0ea5e9" },
  { name: "Tops", value: 25, color: "#06b6d4" },
  { name: "Bottoms", value: 20, color: "#3b82f6" },
  { name: "Outerwear", value: 12, color: "#8b5cf6" },
  { name: "Accessories", value: 8, color: "#ec4899" },
];

const inventoryStatus = [
  { category: "Dresses", inStock: 1245, lowStock: 34, outOfStock: 12 },
  { category: "Tops", inStock: 1567, lowStock: 45, outOfStock: 8 },
  { category: "Bottoms", inStock: 1089, lowStock: 23, outOfStock: 15 },
  { category: "Outerwear", inStock: 892, lowStock: 18, outOfStock: 6 },
  { category: "Accessories", inStock: 734, lowStock: 29, outOfStock: 4 },
];

export function Reports() {
  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl text-[#e8edf5] mb-2">Reports & Analytics</h1>
          <p className="text-[#94a3b8]">Business intelligence and performance metrics</p>
        </div>
        <GlowButton variant="primary">
          <Download className="w-5 h-5 inline mr-2" />
          Export All Reports
        </GlowButton>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6 hover:border-[#0ea5e9]/30 transition-all">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5e9]/20 to-[#06b6d4]/20 rounded-lg flex items-center justify-center border border-[#0ea5e9]/30">
              <DollarSign className="w-6 h-6 text-[#0ea5e9]" />
            </div>
            <span className="text-sm text-[#10b981]">↑ 24%</span>
          </div>
          <p className="text-[#94a3b8] text-sm mb-1">Total Revenue</p>
          <p className="text-3xl text-[#e8edf5]">$346K</p>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6 hover:border-[#0ea5e9]/30 transition-all">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5e9]/20 to-[#06b6d4]/20 rounded-lg flex items-center justify-center border border-[#0ea5e9]/30">
              <Package className="w-6 h-6 text-[#0ea5e9]" />
            </div>
            <span className="text-sm text-[#10b981]">↑ 12%</span>
          </div>
          <p className="text-[#94a3b8] text-sm mb-1">Products Sold</p>
          <p className="text-3xl text-[#e8edf5]">1,336</p>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6 hover:border-[#0ea5e9]/30 transition-all">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5e9]/20 to-[#06b6d4]/20 rounded-lg flex items-center justify-center border border-[#0ea5e9]/30">
              <Users className="w-6 h-6 text-[#0ea5e9]" />
            </div>
            <span className="text-sm text-[#10b981]">↑ 18%</span>
          </div>
          <p className="text-[#94a3b8] text-sm mb-1">New Customers</p>
          <p className="text-3xl text-[#e8edf5]">423</p>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6 hover:border-[#0ea5e9]/30 transition-all">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5e9]/20 to-[#06b6d4]/20 rounded-lg flex items-center justify-center border border-[#0ea5e9]/30">
              <TrendingUp className="w-6 h-6 text-[#0ea5e9]" />
            </div>
            <span className="text-sm text-[#10b981]">↑ 32%</span>
          </div>
          <p className="text-[#94a3b8] text-sm mb-1">Profit Margin</p>
          <p className="text-3xl text-[#e8edf5]">28.5%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-[#e8edf5]">Revenue & Profit Analysis</h3>
            <button className="text-[#0ea5e9] hover:text-[#0284c7] text-sm">View Details</button>
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={revenueData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="month" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f1420",
                  border: "1px solid rgba(14, 165, 233, 0.2)",
                  borderRadius: "8px",
                  color: "#e8edf5",
                }}
              />
              <Legend />
              <Line type="monotone" dataKey="revenue" stroke="#0ea5e9" strokeWidth={3} name="Revenue" />
              <Line type="monotone" dataKey="profit" stroke="#10b981" strokeWidth={3} name="Profit" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-[#e8edf5]">Sales by Category</h3>
            <button className="text-[#0ea5e9] hover:text-[#0284c7] text-sm">View Details</button>
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={categoryDistribution}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, value }) => `${name}: ${value}%`}
                outerRadius={100}
                fill="#8884d8"
                dataKey="value"
              >
                {categoryDistribution.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f1420",
                  border: "1px solid rgba(14, 165, 233, 0.2)",
                  borderRadius: "8px",
                  color: "#e8edf5",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <h3 className="text-[#e8edf5] mb-6">Top Selling Products</h3>
          <div className="space-y-4">
            {topProducts.map((product, index) => (
              <div key={index} className="flex items-center justify-between p-4 bg-[#1a2332]/50 rounded-lg">
                <div className="flex items-center gap-4">
                  <div className="w-8 h-8 bg-gradient-to-br from-[#0ea5e9]/20 to-[#06b6d4]/20 rounded flex items-center justify-center border border-[#0ea5e9]/30">
                    <span className="text-[#0ea5e9]">#{index + 1}</span>
                  </div>
                  <div>
                    <p className="text-[#e8edf5]">{product.name}</p>
                    <p className="text-sm text-[#94a3b8]">{product.sold} units sold</p>
                  </div>
                </div>
                <p className="text-[#0ea5e9]">${product.revenue.toLocaleString()}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <h3 className="text-[#e8edf5] mb-6">Inventory Status by Category</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={inventoryStatus}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="category" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f1420",
                  border: "1px solid rgba(14, 165, 233, 0.2)",
                  borderRadius: "8px",
                  color: "#e8edf5",
                }}
              />
              <Legend />
              <Bar dataKey="inStock" fill="#10b981" name="In Stock" />
              <Bar dataKey="lowStock" fill="#f59e0b" name="Low Stock" />
              <Bar dataKey="outOfStock" fill="#ef4444" name="Out of Stock" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
