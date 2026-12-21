"use client";

import { useEffect, useState } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { Button } from "@/components/ui/button";
import { safeNext, type SessionUser } from "@/lib/account";
import { fetchSession, goToLogin, signOut } from "@/lib/session";

const target = () => safeNext(new URLSearchParams(location.search).get("next"));

/** Trang bắt buộc đổi mật khẩu: lần đăng nhập đầu, hoặc sau khi quản trị viên đặt lại mật khẩu. */
export function ForcedPasswordChange() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchSession()
      .then((me) => {
        if (!alive) return;
        if (!me) return goToLogin(target());
        // Không còn bị buộc đổi (mở trang bằng tay): vào thẳng ứng dụng, đổi tự nguyện làm trong mục Tài khoản.
        if (!me.mustChangePassword) return location.replace(target());
        setUser(me);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Không nối được máy chủ."));
    return () => {
      alive = false;
    };
  }, []);

  if (error)
    return (
      <div role="alert" className="flex flex-col gap-3">
        <p className="text-sm text-destructive">{error}</p>
        <Button size="lg" className="h-11" onClick={() => location.reload()}>
          Thử lại
        </Button>
      </div>
    );

  if (!user)
    return (
      <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
        <LoaderCircleIcon className="size-4 animate-spin" />
        Đang kiểm tra…
      </p>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Đặt mật khẩu của riêng bạn</h1>
        <p className="text-sm text-muted-foreground">
          Chào {user.displayName}. Mật khẩu hiện tại do quản trị viên đặt hộ nên cần đổi trước khi làm việc.
        </p>
      </div>
      <ChangePasswordForm
        username={user.username}
        currentLabel="Mật khẩu tạm thời"
        submitLabel="Lưu và vào làm việc"
        onDone={() => location.replace(target())}
      >
        <Button type="button" variant="ghost" size="lg" className="h-11" onClick={() => void signOut()}>
          Đăng xuất
        </Button>
      </ChangePasswordForm>
    </div>
  );
}
