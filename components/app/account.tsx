"use client";

import { useState } from "react";
import { cn } from "cn";
import { KeyRoundIcon, LogOutIcon } from "lucide-react";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SessionUser } from "@/lib/account";
import { ROLE_LABEL } from "@/lib/docs";
import { signOut } from "@/lib/session";
import { toast } from "@/lib/toast";

/** Hai chữ cái đầu của họ và tên ("Nguyễn Văn An" → "NA"), để làm ảnh đại diện. */
export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toLocaleUpperCase("vi");
}

export function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-gold text-sm font-semibold text-navy",
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Khối tên người dùng ở chân menu; bấm vào mở hộp thoại tài khoản. */
export function AccountButton({
  user,
  onClick,
  onIndigo = false,
}: {
  user: SessionUser;
  onClick: () => void;
  onIndigo?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg p-2 text-left outline-none transition-colors focus-visible:ring-3",
        onIndigo
          ? "text-white hover:bg-white/10 focus-visible:ring-white/60"
          : "hover:bg-muted focus-visible:ring-ring/50",
      )}
    >
      <Initials name={user.displayName} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{user.displayName}</span>
        <span className={cn("block truncate text-xs", onIndigo ? "text-white/70" : "text-muted-foreground")}>
          {ROLE_LABEL[user.role]}
        </span>
      </span>
    </button>
  );
}

export function AccountDialog({
  user,
  open,
  onOpenChange,
}: {
  user: SessionUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [changing, setChanging] = useState(false);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setChanging(false);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tài khoản của bạn</DialogTitle>
          <DialogDescription>Thông tin đăng nhập trên thiết bị này.</DialogDescription>
        </DialogHeader>
        {user && (
          <>
            <div className="flex items-center gap-3 rounded-xl bg-muted p-3">
              <Initials name={user.displayName} className="size-11 text-base" />
              <div className="min-w-0">
                <p className="truncate font-medium">{user.displayName}</p>
                <p className="truncate text-sm text-muted-foreground">@{user.username}</p>
              </div>
              <Badge variant="secondary" className="ml-auto">
                {ROLE_LABEL[user.role]}
              </Badge>
            </div>

            {changing ? (
              <ChangePasswordForm
                username={user.username}
                onDone={() => {
                  toast("Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.");
                  close(false);
                }}
              >
                <Button type="button" variant="ghost" size="lg" className="h-11" onClick={() => setChanging(false)}>
                  Huỷ
                </Button>
              </ChangePasswordForm>
            ) : (
              <div className="flex flex-col gap-2">
                <Button variant="outline" size="lg" className="h-11 justify-start" onClick={() => setChanging(true)}>
                  <KeyRoundIcon />
                  Đổi mật khẩu
                </Button>
                <Button variant="outline" size="lg" className="h-11 justify-start" onClick={() => void signOut()}>
                  <LogOutIcon />
                  Đăng xuất
                </Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
