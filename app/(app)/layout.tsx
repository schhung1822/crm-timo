import { Suspense } from "react";
import { AppShell } from "@/components/app/shell";

// Mọi trang làm việc nằm trong khung có menu và sổ kho; trang đăng nhập (nhóm "(auth)") thì không.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  // Khung đọc đường dẫn hiện tại (usePathname). Với trang có tham số như /tai-lieu/[id], đường dẫn
  // chỉ biết lúc mở trang, nên Next cần ranh giới Suspense này để dựng sẵn phần còn lại.
  return (
    <Suspense fallback={null}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
