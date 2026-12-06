import { CreditCard, Wallet, Smartphone, Building2, CheckCircle, Clock, XCircle } from "lucide-react";

const paymentMethods = [
  { id: 1, name: "Credit Card", icon: CreditCard, count: 342, total: 145890.50 },
  { id: 2, name: "Cash", icon: Wallet, count: 156, total: 45230.00 },
  { id: 3, name: "Mobile Payment", icon: Smartphone, count: 289, total: 98760.25 },
  { id: 4, name: "Bank Transfer", icon: Building2, count: 98, total: 67340.75 },
];

const transactions = [
  { id: "#TXN-5423", order: "#5423", customer: "Emma Wilson", date: "2026-04-22 14:30", method: "Credit Card", amount: 589.97, status: "completed" },
  { id: "#TXN-5422", order: "#5422", customer: "James Smith", date: "2026-04-22 13:15", method: "Mobile Payment", amount: 299.99, status: "completed" },
  { id: "#TXN-5421", order: "#5421", customer: "Sophia Lee", date: "2026-04-21 18:45", method: "Cash", amount: 1249.95, status: "completed" },
  { id: "#TXN-5420", order: "#5420", customer: "Oliver Brown", date: "2026-04-21 16:20", method: "Bank Transfer", amount: 639.98, status: "pending" },
  { id: "#TXN-5419", order: "#5419", customer: "Ava Johnson", date: "2026-04-21 14:10", method: "Credit Card", amount: 189.99, status: "failed" },
  { id: "#TXN-5418", order: "#5418", customer: "Liam Davis", date: "2026-04-20 19:30", method: "Mobile Payment", amount: 879.96, status: "completed" },
  { id: "#TXN-5417", order: "#5417", customer: "Mia Garcia", date: "2026-04-20 15:25", method: "Cash", amount: 419.98, status: "completed" },
  { id: "#TXN-5416", order: "#5416", customer: "Noah Martinez", date: "2026-04-19 12:40", method: "Credit Card", amount: 729.97, status: "pending" },
];

export function Payments() {
  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div>
        <h1 className="text-3xl text-[#e8edf5] mb-2">Payments & Transactions</h1>
        <p className="text-[#94a3b8]">Track payment methods and transaction history</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {paymentMethods.map((method) => {
          const Icon = method.icon;
          return (
            <div
              key={method.id}
              className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6 hover:border-[#0ea5e9]/30 transition-all duration-300 hover:shadow-[0_0_30px_rgba(14,165,233,0.15)]"
            >
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5e9]/20 to-[#06b6d4]/20 rounded-lg flex items-center justify-center border border-[#0ea5e9]/30">
                  <Icon className="w-6 h-6 text-[#0ea5e9]" />
                </div>
                <div>
                  <p className="text-[#94a3b8] text-sm">{method.name}</p>
                  <p className="text-[#e8edf5] text-lg">{method.count} transactions</p>
                </div>
              </div>
              <div className="pt-4 border-t border-[#0ea5e9]/10">
                <p className="text-[#94a3b8] text-sm mb-1">Total Amount</p>
                <p className="text-2xl text-[#0ea5e9]">${method.total.toLocaleString()}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <div className="flex items-center gap-3 mb-2">
            <CheckCircle className="w-5 h-5 text-[#10b981]" />
            <span className="text-[#94a3b8]">Completed</span>
          </div>
          <p className="text-3xl text-[#e8edf5]">876</p>
          <p className="text-[#10b981] text-sm mt-1">$357,221.45</p>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <div className="flex items-center gap-3 mb-2">
            <Clock className="w-5 h-5 text-[#f59e0b]" />
            <span className="text-[#94a3b8]">Pending</span>
          </div>
          <p className="text-3xl text-[#e8edf5]">23</p>
          <p className="text-[#f59e0b] text-sm mt-1">$12,489.50</p>
        </div>

        <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
          <div className="flex items-center gap-3 mb-2">
            <XCircle className="w-5 h-5 text-[#ef4444]" />
            <span className="text-[#94a3b8]">Failed</span>
          </div>
          <p className="text-3xl text-[#e8edf5]">7</p>
          <p className="text-[#ef4444] text-sm mt-1">$2,345.80</p>
        </div>
      </div>

      <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg overflow-hidden">
        <div className="p-6 border-b border-[#0ea5e9]/10">
          <h3 className="text-[#e8edf5]">Transaction History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-[#1a2332]/50 border-b border-[#0ea5e9]/10">
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Transaction ID</th>
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Order</th>
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Customer</th>
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Date & Time</th>
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Method</th>
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Amount</th>
                <th className="text-left text-[#94a3b8] text-sm py-4 px-6">Status</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => (
                <tr key={transaction.id} className="border-b border-[#0ea5e9]/5 hover:bg-[#1a2332]/30 transition-colors">
                  <td className="py-4 px-6 text-[#0ea5e9]">{transaction.id}</td>
                  <td className="py-4 px-6 text-[#e8edf5]">{transaction.order}</td>
                  <td className="py-4 px-6 text-[#e8edf5]">{transaction.customer}</td>
                  <td className="py-4 px-6 text-[#94a3b8]">{transaction.date}</td>
                  <td className="py-4 px-6 text-[#94a3b8]">{transaction.method}</td>
                  <td className="py-4 px-6 text-[#e8edf5]">${transaction.amount.toFixed(2)}</td>
                  <td className="py-4 px-6">
                    <span className={`px-3 py-1 rounded-full text-xs ${
                      transaction.status === "completed"
                        ? "bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30 shadow-[0_0_8px_rgba(16,185,129,0.3)]"
                        : transaction.status === "pending"
                        ? "bg-[#f59e0b]/20 text-[#f59e0b] border border-[#f59e0b]/30 shadow-[0_0_8px_rgba(245,158,11,0.3)]"
                        : "bg-[#ef4444]/20 text-[#ef4444] border border-[#ef4444]/30 shadow-[0_0_8px_rgba(239,68,68,0.3)]"
                    }`}>
                      {transaction.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
