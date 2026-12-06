import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router";
import { CategoryMenu } from "./CategoryMenu";
import { Navigation } from "./Navigation";
import authService from "../../services/authService";
import userService from "../../services/userService";

type AuthStatus = "checking" | "authenticated" | "unauthenticated";

function isEmptyToken(token: string | null) {
  return !token || token === "undefined" || token === "null" || token === "";
}

export function RootLayout() {
  const token = localStorage.getItem("token");
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    isEmptyToken(token) ? "unauthenticated" : "checking"
  );

  useEffect(() => {
    if (isEmptyToken(token)) {
      setAuthStatus("unauthenticated");
      return;
    }

    let isMounted = true;

    const verifyToken = async () => {
      try {
        const user = await userService.getProfile();
        localStorage.setItem("user", JSON.stringify(user));
        if (isMounted) {
          setAuthStatus("authenticated");
        }
      } catch (error) {
        console.error("Khong the xac thuc phien dang nhap:", error);
        authService.logout();
        if (isMounted) {
          setAuthStatus("unauthenticated");
        }
      }
    };

    verifyToken();

    return () => {
      isMounted = false;
    };
  }, [token]);

  if (authStatus === "unauthenticated") {
    return <Navigate to="/login" replace />;
  }

  if (authStatus === "checking") {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="h-10 w-10 rounded-full border-4 border-[#bae6fd] border-t-[#0ea5e9] animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f0f4f8]">
      <Navigation />
      <CategoryMenu />
      <main className="px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
