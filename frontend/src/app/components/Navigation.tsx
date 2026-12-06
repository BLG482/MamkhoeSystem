import { useEffect, useRef, useState } from "react";
import { Search, Bell, User, LogOut, Loader2, AlertTriangle, ArrowLeftRight, CheckCircle } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import authService from "../../services/authService";
import { isEmployeeRole } from "../../utils/roleUtils";
import notificationService, { AppNotification } from "../../services/notificationService";

const SEARCHABLE_PATHS = new Set(["/products", "/orders", "/customers", "/inventory", "/employees"]);

export function Navigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchVal = searchParams.get("search") || "";
  const [localSearchVal, setLocalSearchVal] = useState(searchVal);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);

  // Synchronize local search value when URL search param changes externally
  useEffect(() => {
    setLocalSearchVal(searchVal);
  }, [searchVal]);

  // Lấy thông tin user hiện tại từ localStorage
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;

  const handleLogout = () => {
    authService.logout();
    navigate("/login");
  };

  const loadNotifications = async () => {
    try {
      setNotificationsLoading(true);
      const data = await notificationService.getNotifications();
      setNotifications(data);
    } catch (err) {
      console.error("Không thể tải thông báo:", err);
      setNotifications([]);
    } finally {
      setNotificationsLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 60000);
    return () => window.clearInterval(timer);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const getDefaultSearchPath = () => {
    if (isEmployeeRole(user?.role)) {
      return "/orders";
    }
    return "/products";
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setLocalSearchVal(value);

    const nextParams = new URLSearchParams(searchParams);
    if (value) {
      nextParams.set("search", value);
    } else {
      nextParams.delete("search");
    }

    if (SEARCHABLE_PATHS.has(location.pathname)) {
      setSearchParams(nextParams);
      return;
    }

    navigate({
      pathname: getDefaultSearchPath(),
      search: nextParams.toString() ? `?${nextParams.toString()}` : "",
    });
  };

  const getNotificationIcon = (notification: AppNotification) => {
    if (notification.type === "inventory") return <AlertTriangle className="w-4 h-4 text-[#f59e0b]" />;
    if (notification.type === "transfer") return <ArrowLeftRight className="w-4 h-4 text-[#0ea5e9]" />;
    return <CheckCircle className="w-4 h-4 text-[#10b981]" />;
  };

  const handleNotificationClick = (notification: AppNotification) => {
    setNotificationsOpen(false);
    navigate(notification.href);
  };

  return (
    <nav className="bg-white border-b border-[#e2e8f0] px-6 py-4 shadow-sm relative z-20">
      <div className="flex items-center justify-between max-w-[1600px] mx-auto">
        <div className="flex items-center gap-8">
          <h1 className="text-2xl font-bold tracking-wider text-[#0ea5e9]">
            NBH Shop
          </h1>
        </div>

        <div className="flex-1 max-w-xl mx-8">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#64748b]" />
            <input
              type="text"
              placeholder="Search products, orders, customers, employees..."
              className="w-full bg-[#f8fafc] border border-[#e2e8f0] rounded-xl pl-12 pr-4 py-2.5 text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/20 focus:border-[#0ea5e9] transition-all"
              value={localSearchVal}
              onChange={handleSearchChange}
            />
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="relative" ref={notificationRef}>
            <button
              onClick={() => {
                const nextOpen = !notificationsOpen;
                setNotificationsOpen(nextOpen);
                if (nextOpen) loadNotifications();
              }}
              className="relative p-2 hover:bg-[#f1f5f9] rounded-xl transition-colors"
              title="Thông báo"
            >
              <Bell className="w-5 h-5 text-[#64748b]" />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#ef4444] text-white text-[11px] leading-[18px] text-center rounded-full border-2 border-white">
                  {notifications.length > 9 ? "9+" : notifications.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 top-full mt-3 w-[360px] max-w-[calc(100vw-2rem)] bg-white border border-[#e2e8f0] rounded-xl shadow-xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-[#e2e8f0] flex items-center justify-between">
                  <h3 className="font-semibold text-[#0f172a]">Thông báo</h3>
                  <button
                    onClick={loadNotifications}
                    className="text-xs text-[#0ea5e9] hover:text-[#0284c7] font-medium"
                  >
                    Làm mới
                  </button>
                </div>

                <div className="max-h-[420px] overflow-y-auto">
                  {notificationsLoading && (
                    <div className="p-6 flex items-center justify-center text-[#64748b]">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  )}

                  {!notificationsLoading && notifications.length === 0 && (
                    <div className="p-6 text-center text-sm text-[#64748b]">
                      Chưa có thông báo mới.
                    </div>
                  )}

                  {!notificationsLoading && notifications.map((notification) => (
                    <button
                      key={notification.id}
                      onClick={() => handleNotificationClick(notification)}
                      className="w-full text-left px-4 py-3 hover:bg-[#f8fafc] border-b border-[#f1f5f9] last:border-b-0 transition-colors"
                    >
                      <div className="flex gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-center flex-shrink-0">
                          {getNotificationIcon(notification)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0f172a]">{notification.title}</p>
                          <p className="text-xs text-[#64748b] mt-1 line-clamp-2">{notification.description}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button className="flex items-center gap-3 p-2 hover:bg-[#f1f5f9] rounded-xl transition-colors">
            <div className="w-9 h-9 bg-[#f0f9ff] text-[#0ea5e9] border border-[#bae6fd] rounded-full flex items-center justify-center shadow-sm">
              <User className="w-5 h-5" />
            </div>
            <span className="text-[#0f172a] font-medium">{user?.fullName || "User"}</span>
          </button>

          <div className="w-px h-8 bg-[#e2e8f0]"></div>

          <button 
            onClick={handleLogout}
            className="flex items-center gap-2 p-2 text-[#ef4444] hover:bg-[#fef2f2] rounded-xl transition-colors font-medium"
            title="Đăng xuất"
          >
            <LogOut className="w-5 h-5" />
            <span className="hidden sm:inline">Đăng xuất</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
