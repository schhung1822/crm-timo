import Image from "next/image";
import logo from "@/public/img/logo/timo-logo-white.png";

/** Khung chung của các trang chưa đăng nhập: nền tím than, logo, thẻ trắng ở giữa. */
export function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-primary px-4 py-10 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-white">
          <Image src={logo} alt="" width={56} height={56} priority className="size-14 rounded-2xl" />
          <p className="text-2xl font-bold">CRM TIMO</p>
          <p className="text-sm text-white/75">Quản lý kho vải</p>
        </div>
        <div className="rounded-2xl bg-card p-6 shadow-xl ring-1 ring-black/5">{children}</div>
      </div>
    </main>
  );
}

/** Một dòng báo lỗi/thông tin đọc được bằng trình đọc màn hình ngay khi xuất hiện. */
export function FormMessage({ id, children }: { id?: string; children?: React.ReactNode }) {
  // Vùng aria-live luôn có mặt trong DOM, nên lần đầu có nội dung mới được đọc lên.
  return (
    <div id={id} role="alert" aria-live="assertive">
      {children && (
        <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
          {children}
        </p>
      )}
    </div>
  );
}
