"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "cn";
import {
  AtSignIcon,
  BellIcon,
  BellOffIcon,
  BellRingIcon,
  ClipboardListIcon,
  RadarIcon,
  SmartphoneIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ago, badgeText, type Notice, type NoticeKind } from "@/lib/notices";
import {
  disablePush,
  enablePush,
  hideNotices,
  loadNotices,
  testPush,
  useNotices,
  type PushStatus,
} from "@/lib/notify";
import { toast } from "@/lib/toast";

/** Chấm đỏ kèm số thông báo chưa đọc. */
export function UnreadBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#e02d3c] px-1 text-[0.6875rem] leading-none font-bold text-white",
        className,
      )}
    >
      {badgeText(count)}
    </span>
  );
}

const bellLabel = (unread: number) => (unread > 0 ? `Thông báo, ${unread} chưa đọc` : "Thông báo");

/** Nút chuông trên thanh đầu điện thoại. */
export function BellButton({ unread, onClick }: { unread: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={bellLabel(unread)}
      className="relative -mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-lg text-white outline-none transition-colors hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/70"
    >
      <BellIcon className="size-5" />
      <UnreadBadge count={unread} className="absolute -top-1 right-0 ring-2 ring-primary" />
    </button>
  );
}

/** Dòng "Thông báo" ở chân menu bên trái trên máy tính. */
export function BellRow({ unread, onClick }: { unread: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={bellLabel(unread)}
      className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-white/85 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-3 focus-visible:ring-white/60"
    >
      <BellIcon className="size-4.5" />
      Thông báo
      <UnreadBadge count={unread} className="ml-auto" />
    </button>
  );
}

const KIND_ICON: Record<NoticeKind, LucideIcon> = {
  lead: RadarIcon,
  order: ClipboardListIcon,
  mention: AtSignIcon,
  test: BellRingIcon,
};

function NoticeRow({ notice, fresh, onOpen }: { notice: Notice; fresh: boolean; onOpen: () => void }) {
  const Icon = KIND_ICON[notice.kind];
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          fresh && "bg-primary/5",
        )}
      >
        <span
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
            fresh ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block wrap-anywhere", fresh ? "font-semibold" : "font-medium")}>
            {notice.title}
          </span>
          {notice.body && (
            <span className="block text-sm wrap-anywhere text-muted-foreground">{notice.body}</span>
          )}
          <span className="mt-0.5 block text-xs text-muted-foreground">{ago(notice.at)}</span>
        </span>
        {fresh && (
          <span className="mt-2 size-2 shrink-0 rounded-full bg-[#e02d3c]">
            <span className="sr-only">Mới</span>
          </span>
        )}
      </button>
    </li>
  );
}

const PUSH_HINT: Record<Exclude<PushStatus, "checking" | "on" | "off">, string> = {
  install:
    "Trên iPhone, iPad: bấm nút Chia sẻ của Safari, chọn “Thêm vào MH chính”, rồi mở CRM TIMO từ biểu tượng đó để bật thông báo đẩy và dấu báo trên biểu tượng.",
  denied:
    "Thông báo của trang này đang bị chặn trên thiết bị. Hãy cho phép lại ở phần cài đặt thông báo của trình duyệt hoặc của ứng dụng, rồi tải lại trang.",
  unsupported:
    "Trình duyệt này không nhận được thông báo đẩy. Chuông trong ứng dụng vẫn báo khi bạn đang mở trang.",
};

/** Khối bật, tắt thông báo đẩy cho thiết bị đang dùng. */
function PushCard({ status }: { status: PushStatus }) {
  const [busy, setBusy] = useState(false);
  if (status === "checking") return null;
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };
  // Phải gọi enablePush ngay trong lần bấm, không chờ gì trước đó, thì iPhone mới hiện hộp hỏi quyền.
  const enable = () =>
    run(async () => {
      const problem = await enablePush();
      toast(problem ?? "Đã bật thông báo trên thiết bị này.", problem ? "error" : "ok");
    });
  const disable = () =>
    run(async () => {
      const problem = await disablePush();
      toast(problem ?? "Thiết bị này đã thôi nhận thông báo đẩy.", problem ? "error" : "ok");
    });
  const test = () =>
    run(async () => {
      const result = await testPush();
      toast(result.text, result.ok ? "ok" : "error");
    });

  if (status === "on")
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted p-3">
        <BellRingIcon className="size-4.5 shrink-0 text-success" />
        <p className="min-w-0 flex-1 basis-40 text-sm">Thiết bị này đang nhận thông báo đẩy.</p>
        <div className="flex gap-2">
          <Button variant="outline" className="h-9" disabled={busy} onClick={() => void test()}>
            Gửi thử
          </Button>
          <Button variant="ghost" className="h-9" disabled={busy} onClick={() => void disable()}>
            Tắt
          </Button>
        </div>
      </div>
    );
  if (status === "off")
    return (
      <div className="flex flex-col gap-2.5 rounded-xl bg-muted p-3">
        <p className="flex gap-2.5 text-sm">
          <SmartphoneIcon className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" />
          <span>
            Bật thông báo đẩy để thiết bị này báo ngay khi có lead hoặc đơn cần xem, kể cả lúc không mở ứng
            dụng. Biểu tượng ứng dụng trên màn hình chính cũng hiện dấu báo.
          </span>
        </p>
        <Button className="h-10" disabled={busy} onClick={() => void enable()}>
          <BellRingIcon />
          Bật thông báo trên thiết bị này
        </Button>
      </div>
    );
  return (
    <p className="flex gap-2.5 rounded-xl bg-muted p-3 text-sm text-muted-foreground">
      <BellOffIcon className="mt-0.5 size-4.5 shrink-0" />
      <span>{PUSH_HINT[status]}</span>
    </p>
  );
}

/** Hộp thông báo mở từ cái chuông: danh sách thông báo và nút bật thông báo đẩy. */
export function NoticeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { items, loading, error, fresh, push } = useNotices();
  const router = useRouter();
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) hideNotices();
  };
  const follow = (notice: Notice) => {
    close(false);
    router.push(notice.url);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Thông báo</DialogTitle>
          <DialogDescription>Việc mới của bạn: lead vừa được chia, đơn vừa đổi bước, ghi chú nhắc tên bạn.</DialogDescription>
        </DialogHeader>
        <PushCard status={push} />
        {items === null ? (
          error ? (
            <div role="alert" className="flex flex-col items-start gap-2 text-sm">
              <p className="text-destructive">{error}</p>
              <Button variant="outline" className="h-9" onClick={() => void loadNotices()}>
                Thử lại
              </Button>
            </div>
          ) : (
            <div role="status" aria-label="Đang tải thông báo" className="flex flex-col gap-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          )
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {loading ? "Đang tải…" : "Chưa có thông báo nào."}
          </p>
        ) : (
          <ul className="-mx-2 flex flex-col gap-0.5">
            {items.map((n) => (
              <NoticeRow
                key={n.id}
                notice={n}
                fresh={!n.read || fresh.includes(n.id)}
                onOpen={() => follow(n)}
              />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
