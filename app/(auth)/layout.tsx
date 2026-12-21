import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";

// Trang đăng nhập không cần công cụ tìm kiếm biết tới.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthCard>{children}</AuthCard>;
}
