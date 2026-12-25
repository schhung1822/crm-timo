"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "cn";
import {
  BookOpenTextIcon,
  ChartColumnIcon,
  ClipboardListIcon,
  EllipsisIcon,
  FactoryIcon,
  FolderIcon,
  LayersIcon,
  LayoutDashboardIcon,
  PackagePlusIcon,
  RadarIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SwatchBookIcon,
  TruckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { showNotices, startNotices, useNotices } from "@/lib/notify";
import { firstAllowedHref, sectionInfo, sectionOfPath, type Permissions } from "@/lib/permissions";
import { reloadData, useMaybeData, useSessionUser, useStoreStatus } from "@/lib/store";
import logo from "@/public/img/logo/timo-logo-white.png";
import { NoAccess, ReadOnlyBanner, ReadOnlyContext } from "./access";
import { AccountButton, AccountDialog } from "./account";
import { HeaderSlotContext } from "./header-slot";
import { BellButton, BellRow, NoticeDialog } from "./notifications";
import { Toaster } from "./toaster";

type NavItem = { href: string; label: string; icon: LucideIcon };

const IMPORT: NavItem = { href: "/nhap-kho", label: "Nhập kho", icon: PackagePlusIcon };
const DAILY: NavItem[] = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboardIcon },
  { href: "/dat-hang", label: "Đặt hàng", icon: ClipboardListIcon },
  { href: "/ton-kho", label: "Tồn kho", icon: LayersIcon },
  { href: "/xuat-kho", label: "Xuất kho", icon: TruckIcon },
  IMPORT,
  { href: "/cong-no", label: "Công nợ", icon: BookOpenTextIcon },
];
// Thanh dưới đáy điện thoại chỉ đủ chỗ cho năm mục; Nhập kho nằm trong "Thêm".
const PHONE = DAILY.filter((i) => i !== IMPORT);
const OFFICE: NavItem[] = [
  { href: "/lead", label: "Lead", icon: RadarIcon },
  { href: "/khach-hang", label: "Khách hàng", icon: UsersIcon },
  { href: "/nha-cung-cap", label: "Nhà cung cấp", icon: FactoryIcon },
  { href: "/tai-lieu", label: "Tài liệu", icon: FolderIcon },
  { href: "/bao-cao", label: "Báo cáo", icon: ChartColumnIcon },
  { href: "/cai-dat", label: "Cài đặt", icon: SettingsIcon },
];
/** Chỉ chủ xưởng thấy: cấp và quản lý tài khoản đăng nhập. */
const ACCOUNTS: NavItem = { href: "/tai-khoan", label: "Tài khoản", icon: ShieldCheckIcon };
/** Bảng thông tin vải nằm trong Tài liệu; chỉ hiện riêng trên menu khi vai trò không được xem Tài liệu. */
const FABRICS: NavItem = {
  href: "/tai-lieu/bang-vai",
  label: "Bảng thông tin vải",
  icon: SwatchBookIcon,
};
const officeFor = (owner: boolean, p: Permissions | undefined) => {
  if (owner) return [...OFFICE.slice(0, -1), ACCOUNTS, ...OFFICE.slice(-1)];
  if (!p || p.docs !== "none") return OFFICE;
  return OFFICE.map((i) => (i.href === "/tai-lieu" ? FABRICS : i));
};
/** Mục của menu đang mở: chính trang đó hoặc một trang con (ví dụ một tài liệu trong Tài liệu). */
const isActive = (pathname: string, href: string) =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

/** Tên trang đang mở, hiện trên thanh đầu điện thoại; trang con lấy mục khớp sát nhất. */
const pageName = (pathname: string) =>
  [...DAILY, ...OFFICE, ACCOUNTS, FABRICS]
    .filter((i) => isActive(pathname, i.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.label ?? "CRM TIMO";

/** Ẩn khỏi menu những mục vai trò không được xem. Chưa biết quyền (đang tải) thì hiện đủ. */
// Chưa biết quyền (phiên chưa tải xong) thì chưa hiện mục nào, để không loé ra mục sẽ bị ẩn.
const visible = (items: NavItem[], p: Permissions | undefined) =>
  p
    ? items.filter((i) => {
        const s = sectionOfPath(i.href);
        return !s || p[s] !== "none";
      })
    : [];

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
  const status = useStoreStatus();
  const user = useSessionUser();
  const [more, setMore] = useState(false);
  const [account, setAccount] = useState(false);
  const [notices, setNotices] = useState(false);
  const { unread } = useNotices();
  const router = useRouter();
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const perms = user?.permissions;
  const daily = visible(DAILY, perms);
  const phone = visible(PHONE, perms);
  const office = visible(officeFor(user?.role === "owner", perms), perms);
  const extra = visible([IMPORT, ...office], perms);
  const section = sectionOfPath(pathname);
  const level = section && perms ? perms[section] : "edit";
  const home = perms ? firstAllowedHref(perms) : null;
  // Trang chủ bị ẩn với vai trò này: đưa thẳng tới mục đầu tiên được xem.
  useEffect(() => {
    if (pathname === "/" && level === "none" && home && home !== "/") router.replace(home);
  }, [pathname, level, home, router]);
  // Biết ai đang đăng nhập rồi thì cài phần nhận thông báo đẩy và nối lại thiết bị này nếu họ đã bật.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (userId === null) return;
    return startNotices(userId, (path) => router.push(path));
  }, [userId, router]);
  const openNotices = () => {
    setNotices(true);
    void showNotices();
  };
  const readOnly = !!section && level === "view" && sectionInfo(section).editable;
  const page =
    section && level === "none" ? (
      <NoAccess label={sectionInfo(section).label} />
    ) : (
      <ReadOnlyContext.Provider value={readOnly}>
        {readOnly && section && <ReadOnlyBanner label={sectionInfo(section).label} />}
        {children}
      </ReadOnlyContext.Provider>
    );
  const inOffice = extra.some((i) => isActive(pathname, i.href));
  // Thanh dưới điện thoại: mục đang mở có viên vàng sau biểu tượng và chữ trắng đậm.
  const tab =
    "group flex min-w-0 flex-1 flex-col items-center gap-0.5 pt-1.5 pb-1 text-[0.6875rem] font-medium whitespace-nowrap text-white/75 outline-none";
  const tabActive = "font-bold text-white";
  const pill = (active: boolean) =>
    cn(
      "flex h-7 w-12 items-center justify-center rounded-full transition-colors group-focus-visible:ring-3 group-focus-visible:ring-white/70",
      active && "bg-gold text-navy",
    );

  return (
    <div className="md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 bg-primary p-4 pt-5 md:flex">
        <Brand />
        <nav aria-label="Chính" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {daily.map((i) => (
            <SideLink key={i.href} item={i} active={isActive(pathname, i.href)} onIndigo />
          ))}
          {daily.length > 0 && office.length > 0 && (
            <div className="my-3 border-t border-white/20" />
          )}
          {office.map((i) => (
            <SideLink key={i.href} item={i} active={isActive(pathname, i.href)} onIndigo />
          ))}
        </nav>
        <div className="flex flex-col gap-1 border-t border-white/20 pt-3">
          {user && <BellRow unread={unread} onClick={openNotices} />}
          {user && <AccountButton user={user} onClick={() => setAccount(true)} onIndigo />}
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 bg-primary pt-[env(safe-area-inset-top)] text-white md:hidden">
          <div className="group/bar flex h-14 items-center gap-2 px-4 max-[24rem]:gap-1.5 max-[24rem]:px-3">
            {/* Trang có nút riêng trên thanh đầu thì màn hình hẹp nhường chỗ của logo cho tên trang. */}
            <Image
              src={logo}
              alt=""
              width={28}
              height={28}
              className="size-7 shrink-0 rounded-md max-[22rem]:hidden max-[26rem]:group-has-[[data-header-slot]>*]/bar:hidden"
            />
            {/* Tiêu đề thật (h1) do từng trang đặt, ở đây chỉ để nhìn. */}
            <p aria-hidden className="min-w-0 flex-1 truncate text-lg font-semibold max-[22rem]:text-base">
              {pageName(pathname)}
            </p>
            <div
              ref={setHeaderSlot}
              data-header-slot
              className="flex shrink-0 items-center gap-2 max-[24rem]:gap-1.5 [&_:focus-visible]:ring-white/70"
            />
            {user && <BellButton unread={unread} onClick={openNotices} />}
          </div>
        </header>

        <main className="w-full px-4 pt-4 pb-28 md:px-8 md:pt-8 md:pb-12">
          <HeaderSlotContext.Provider value={headerSlot}>
            {data ? (
              page
            ) : status.status === "error" ? (
              <LoadError message={status.error} />
            ) : (
              <Loading />
            )}
          </HeaderSlotContext.Provider>
        </main>
      </div>

      <nav
        aria-label="Chính"
        className="fixed inset-x-0 bottom-0 z-40 flex bg-primary pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {phone.map((i) => {
          const active = isActive(pathname, i.href);
          return (
            <Link
              key={i.href}
              href={i.href}
              aria-current={active ? "page" : undefined}
              className={cn(tab, active && tabActive)}
            >
              <span className={pill(active)}>
                <i.icon className="size-5" />
              </span>
              {i.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMore(true)}
          aria-current={inOffice ? "true" : undefined}
          className={cn(tab, inOffice && tabActive)}
        >
          <span className={pill(inOffice)}>
            <EllipsisIcon className="size-5" />
          </span>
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
              <SideLink key={i.href} item={i} active={isActive(pathname, i.href)} />
            ))}
          </div>
          {user && (
            <div className="-mx-2 border-t pt-2">
              <AccountButton
                user={user}
                onClick={() => {
                  setMore(false);
                  setAccount(true);
                }}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
      <AccountDialog user={user} open={account} onOpenChange={setAccount} />
      <NoticeDialog open={notices} onOpenChange={setNotices} />
      <Toaster />
    </div>
  );
}

function LoadError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex max-w-lg flex-col items-start gap-3 rounded-xl border bg-card p-5"
    >
      <h1 className="text-lg font-semibold">Chưa mở được sổ kho</h1>
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button className="h-10" onClick={reloadData}>
        Thử lại
      </Button>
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
