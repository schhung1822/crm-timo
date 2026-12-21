import { AppShell } from "@/components/app/shell";

// Mọi trang làm việc nằm trong khung có menu và sổ kho; trang đăng nhập (nhóm "(auth)") thì không.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
