import { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: { value: string; isPositive: boolean };
}

export function StatCard({ title, value, icon: Icon, trend }: StatCardProps) {
  return (
    <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 hover:border-[#0ea5e9]/40 transition-all duration-300 shadow-sm hover:shadow-md">
      <div className="flex items-start justify-between mb-4">
        <div>
          <p className="text-[#64748b] text-sm mb-1 font-medium">{title}</p>
          <p className="text-3xl font-bold text-[#0f172a]">{value}</p>
        </div>
        <div className="w-12 h-12 bg-[#f0f9ff] rounded-xl flex items-center justify-center border border-[#bae6fd]">
          <Icon className="w-6 h-6 text-[#0ea5e9]" />
        </div>
      </div>

      {trend && (
        <div className="flex items-center gap-1">
          <span
            className={`text-sm font-semibold px-2 py-0.5 rounded-full ${
              trend.isPositive
                ? "text-[#10b981] bg-[#ecfdf5]"
                : "text-[#ef4444] bg-[#fef2f2]"
            }`}
          >
            {trend.isPositive ? "↑" : "↓"} {trend.value}
          </span>
          <span className="text-sm text-[#94a3b8]">so với tháng trước</span>
        </div>
      )}
    </div>
  );
}
