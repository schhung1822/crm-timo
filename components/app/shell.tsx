"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "cn";
import {
  BookOpenTextIcon,
  ChartColumnIcon,
  ClipboardListIcon,
  EllipsisIcon,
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
import { Toaster } from "./toaster";

type NavItem = { href: string; label: string; short?: string; icon: LucideIcon };

const DAILY: NavItem[] = [
  { href: "/dat-hang", label: "Đặt hàng", icon: ClipboardListIcon },
  { href: "/", label: "Tồn kho", icon: LayersIcon },
  { href: "/xuat-kho", label: "Xuất kho", icon: TruckIcon },
  { href: "/nhap-kho", label: "Nhập kho", icon: PackagePlusIcon },
  { href: "/cong-no", label: "Công nợ", icon: BookOpenTextIcon },
];
const OFFICE: NavItem[] = [
  { href: "/khach-hang", label: "Khách hàng", icon: UsersIcon },
  { href: "/bao-cao", label: "Báo cáo", icon: ChartColumnIcon },
  { href: "/cai-dat", label: "Cài đặt", icon: SettingsIcon },
];

/** Chữ T ghép từ một súc vải và một nhãn vải. */
function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" className="fill-gold" />
      <path d="M7 8h18v5.500H7Z" className="fill-navy" />
      <path d="M13 15h6v10.500l-3-2.700-3 2.700Z" className="fill-primary" />
    </svg>
  );
}

function Brand() {
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 rounded-lg px-2 text-white outline-none focus-visible:ring-3 focus-visible:ring-white/60"
    >
      <Mark className="size-8 shrink-0" />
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
  const inOffice = OFFICE.some((i) => i.href === pathname);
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
        <header className="flex h-14 items-center justify-between gap-4 border-b-4 border-navy bg-primary px-2 md:hidden">
          <Brand />
          <p className="truncate pr-2 text-sm text-white/85">{data?.settings.shopName}</p>
        </header>
        <main className="w-full px-4 pt-5 pb-28 md:px-8 md:pt-8 md:pb-12">
          {data ? children : <Loading />}
        </main>
      </div>

      <nav
        aria-label="Chính"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {DAILY.map((i) => (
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
            {OFFICE.map((i) => (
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
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-10 w-full max-w-md" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
