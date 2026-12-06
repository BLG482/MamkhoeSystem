import { User, Lock, Bell, Palette, Database, Shield, Globe, Mail } from "lucide-react";
import { GlowButton } from "../components/GlowButton";

const userRoles = [
  { id: 1, name: "Admin", users: 3, permissions: "Full Access" },
  { id: 2, name: "Manager", users: 8, permissions: "Manage Products, Orders, Inventory" },
  { id: 3, name: "Sales", users: 15, permissions: "View Products, Create Orders" },
  { id: 4, name: "Warehouse", users: 12, permissions: "Manage Inventory, Import Goods" },
];

export function Settings() {
  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div>
        <h1 className="text-3xl text-[#e8edf5] mb-2">System Settings</h1>
        <p className="text-[#94a3b8]">Configure system preferences and user permissions</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-6">
              <User className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">Profile Settings</h3>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[#94a3b8] text-sm">Full Name</label>
                <input
                  type="text"
                  defaultValue="Admin User"
                  className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#e8edf5] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/50"
                />
              </div>
              <div>
                <label className="text-[#94a3b8] text-sm">Email</label>
                <input
                  type="email"
                  defaultValue="admin@luxe.com"
                  className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#e8edf5] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/50"
                />
              </div>
              <div>
                <label className="text-[#94a3b8] text-sm">Phone</label>
                <input
                  type="tel"
                  defaultValue="+1 (555) 000-0000"
                  className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#e8edf5] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/50"
                />
              </div>
              <div>
                <label className="text-[#94a3b8] text-sm">Role</label>
                <input
                  type="text"
                  defaultValue="System Administrator"
                  disabled
                  className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#94a3b8] cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-6">
              <Lock className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">Security</h3>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-[#94a3b8] text-sm">Current Password</label>
                <input
                  type="password"
                  placeholder="Enter current password"
                  className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#e8edf5] placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/50"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[#94a3b8] text-sm">New Password</label>
                  <input
                    type="password"
                    placeholder="Enter new password"
                    className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#e8edf5] placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/50"
                  />
                </div>
                <div>
                  <label className="text-[#94a3b8] text-sm">Confirm Password</label>
                  <input
                    type="password"
                    placeholder="Confirm new password"
                    className="w-full mt-1 bg-[#1a2332] border border-[#0ea5e9]/20 rounded-lg px-4 py-2 text-[#e8edf5] placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/50"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-6">
              <Bell className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">Notifications</h3>
            </div>
            <div className="space-y-4">
              {[
                { label: "Email Notifications", description: "Receive notifications via email" },
                { label: "Low Stock Alerts", description: "Get notified when products are low in stock" },
                { label: "New Order Alerts", description: "Receive alerts for new orders" },
                { label: "System Updates", description: "Notifications about system updates" },
              ].map((item, index) => (
                <div key={index} className="flex items-center justify-between p-4 bg-[#1a2332]/50 rounded-lg">
                  <div>
                    <p className="text-[#e8edf5]">{item.label}</p>
                    <p className="text-sm text-[#94a3b8]">{item.description}</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" defaultChecked className="sr-only peer" />
                    <div className="w-11 h-6 bg-[#1e293b] peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#0ea5e9]/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#0ea5e9]"></div>
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-6">
              <Palette className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">Appearance</h3>
            </div>
            <div className="grid grid-cols-3 gap-4">
              {[
                { name: "Dark Blue", color: "#0ea5e9", active: true },
                { name: "Purple", color: "#8b5cf6", active: false },
                { name: "Green", color: "#10b981", active: false },
              ].map((theme, index) => (
                <button
                  key={index}
                  className={`p-4 rounded-lg border-2 transition-all ${
                    theme.active
                      ? "border-[#0ea5e9] bg-[#0ea5e9]/10"
                      : "border-[#0ea5e9]/10 hover:border-[#0ea5e9]/30"
                  }`}
                >
                  <div
                    className="w-full h-12 rounded mb-2"
                    style={{ backgroundColor: theme.color }}
                  ></div>
                  <p className="text-[#e8edf5] text-sm">{theme.name}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-6">
              <Shield className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">User Roles</h3>
            </div>
            <div className="space-y-3">
              {userRoles.map((role) => (
                <div key={role.id} className="p-4 bg-[#1a2332]/50 rounded-lg border border-[#0ea5e9]/10">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-[#e8edf5]">{role.name}</h4>
                    <span className="text-[#0ea5e9] text-sm">{role.users} users</span>
                  </div>
                  <p className="text-xs text-[#94a3b8]">{role.permissions}</p>
                </div>
              ))}
              <GlowButton variant="secondary" className="w-full">
                Manage Roles
              </GlowButton>
            </div>
          </div>

          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-6">
              <Database className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">System Info</h3>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-[#94a3b8] text-sm">Version</span>
                <span className="text-[#e8edf5] text-sm">2.5.1</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#94a3b8] text-sm">Database</span>
                <span className="text-[#10b981] text-sm">Connected</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#94a3b8] text-sm">Storage</span>
                <span className="text-[#e8edf5] text-sm">45.2 GB / 100 GB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#94a3b8] text-sm">Last Backup</span>
                <span className="text-[#e8edf5] text-sm">2 hours ago</span>
              </div>
            </div>
          </div>

          <div className="bg-[#0f1420] border border-[#0ea5e9]/10 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <Globe className="w-6 h-6 text-[#0ea5e9]" />
              <h3 className="text-[#e8edf5]">Quick Actions</h3>
            </div>
            <div className="space-y-2">
              <button className="w-full flex items-center gap-3 p-3 bg-[#1a2332]/50 hover:bg-[#1a2332] rounded-lg transition-colors text-left">
                <Database className="w-4 h-4 text-[#0ea5e9]" />
                <span className="text-[#e8edf5] text-sm">Backup Database</span>
              </button>
              <button className="w-full flex items-center gap-3 p-3 bg-[#1a2332]/50 hover:bg-[#1a2332] rounded-lg transition-colors text-left">
                <Mail className="w-4 h-4 text-[#0ea5e9]" />
                <span className="text-[#e8edf5] text-sm">Email Settings</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-4">
        <GlowButton variant="secondary">Cancel</GlowButton>
        <GlowButton variant="primary">Save Changes</GlowButton>
      </div>
    </div>
  );
}
