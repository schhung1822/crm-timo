"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "cn";
import {
  BookOpenTextIcon,
  ChartColumnIcon,
  ClipboardListIcon,
  EllipsisIcon,
  FactoryIcon,
  FolderIcon,
  HouseIcon,
  LayersIcon,
  PackagePlusIcon,
  SettingsIcon,
  TruckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useMaybeData } from "@/lib/store";
import logo from "@/public/img/logo/timo-nen-vang.png";
import { Toaster } from "./toaster";

type NavItem = { href: string; label: string; icon: LucideIcon };

const IMPORT: NavItem = { href: "/nhap-kho", label: "Nhập kho", icon: PackagePlusIcon };
const DAILY: NavItem[] = [
  { href: "/", label: "Hôm nay", icon: HouseIcon },
  { href: "/dat-hang", label: "Đặt hàng", icon: ClipboardListIcon },
  { href: "/ton-kho", label: "Tồn kho", icon: LayersIcon },
  { href: "/xuat-kho", label: "Xuất kho", icon: TruckIcon },
  IMPORT,
  { href: "/cong-no", label: "Công nợ", icon: BookOpenTextIcon },
];
// Thanh dưới đáy điện thoại chỉ đủ chỗ cho năm mục; Nhập kho nằm trong "Thêm".
const PHONE = DAILY.filter((i) => i !== IMPORT);
const OFFICE: NavItem[] = [
  { href: "/khach-hang", label: "Khách hàng", icon: UsersIcon },
  { href: "/nha-cung-cap", label: "Nhà cung cấp", icon: FactoryIcon },
  { href: "/tai-lieu", label: "Tài liệu", icon: FolderIcon },
  { href: "/bao-cao", label: "Báo cáo", icon: ChartColumnIcon },
  { href: "/cai-dat", label: "Cài đặt", icon: SettingsIcon },
];

function Brand() {
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 rounded-lg px-2 text-white outline-none focus-visible:ring-3 focus-visible:ring-white/60"
    >
      <Image src={logo} alt="" width={32} height={32} className="size-8 shrink-0 rounded-lg" />
      <span className="text-xl font-bold whitespace-nowrap">CRM TIMO</span>
    </Link>
  );
}

function SideLink({
  item,
  active,
  onIndigo = false,
}: {
  item: NavItem;
  active: boolean;
  onIndigo?: boolean;
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3",
        onIndigo
          ? "text-white/85 hover:bg-white/10 hover:text-white focus-visible:ring-white/60"
          : "hover:bg-muted focus-visible:ring-ring/50",
        active && "bg-gold font-semibold text-navy hover:bg-gold hover:text-navy",
      )}
    >
      <item.icon className="size-4.5" />
      {item.label}
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const data = useMaybeData();
  const [more, setMore] = useState(false);
  const extra = [IMPORT, ...OFFICE];
  const inOffice = extra.some((i) => i.href === pathname);
  const tab =
    "flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium text-muted-foreground outline-none focus-visible:bg-muted";

  return (
    <div className="md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 bg-primary p-4 pt-5 md:flex">
        <Brand />
        <nav aria-label="Chính" className="flex flex-1 flex-col gap-1">
          {DAILY.map((i) => (
            <SideLink key={i.href} item={i} active={pathname === i.href} onIndigo />
          ))}
          <div className="my-3 border-t border-white/20" />
          {OFFICE.map((i) => (
            <SideLink key={i.href} item={i} active={pathname === i.href} onIndigo />
          ))}
        </nav>
        <p className="truncate px-2 text-sm text-white/80">{data?.settings.shopName}</p>
      </aside>

      <div className="min-w-0">
        <main className="w-full px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-28 md:px-8 md:pt-8 md:pb-12">
          {data ? children : <Loading />}
        </main>
      </div>

      <nav
        aria-label="Chính"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {PHONE.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={pathname === i.href ? "page" : undefined}
            className={cn(tab, pathname === i.href && "text-primary")}
          >
            <i.icon className="size-5" />
            {i.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMore(true)}
          className={cn(tab, inOffice && "text-primary")}
        >
          <EllipsisIcon className="size-5" />
          Thêm
        </button>
      </nav>

      <Dialog open={more} onOpenChange={setMore}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Thêm</DialogTitle>
          </DialogHeader>
          <div className="-mx-2 flex flex-col gap-1" onClick={() => setMore(false)}>
            {extra.map((i) => (
              <SideLink key={i.href} item={i} active={pathname === i.href} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <Toaster />
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Đang mở sổ kho" className="flex flex-col gap-4">
      <Skeleton className="h-10 w-full max-w-md" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
