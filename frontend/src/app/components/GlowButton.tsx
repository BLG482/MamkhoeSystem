import { ButtonHTMLAttributes } from "react";

interface GlowButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger";
  children: React.ReactNode;
}

export function GlowButton({ variant = "primary", children, className = "", ...props }: GlowButtonProps) {
  const variants = {
    primary: "bg-[#0ea5e9] hover:bg-[#0284c7] text-white shadow-sm hover:shadow-md",
    secondary: "bg-white hover:bg-[#f1f5f9] text-[#0f172a] border border-[#e2e8f0] hover:border-[#cbd5e1] shadow-sm",
    danger: "bg-[#ef4444] hover:bg-[#dc2626] text-white shadow-sm hover:shadow-md",
  };

  return (
    <button
      className={`px-6 py-2.5 rounded-xl font-medium transition-all duration-200 ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
