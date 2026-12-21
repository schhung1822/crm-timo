"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { CHANGE_PASSWORD_PATH, safeNext, withNext } from "@/lib/account";
import { fetchSession, messageOf, signIn } from "@/lib/session";
import { FormMessage } from "./auth-card";
import { PasswordInput } from "./password-input";

const nextPath = () => safeNext(new URLSearchParams(location.search).get("next"));

/** Về trang cần đổi mật khẩu (nhớ trang định tới) hoặc thẳng tới trang đích. */
function enter(mustChange: boolean) {
  const next = nextPath();
  location.replace(mustChange ? withNext(CHANGE_PASSWORD_PATH, next) : next);
}

export function LoginForm() {
  const ids = { user: useId(), pass: useId(), error: useId() };
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [field, setField] = useState<"user" | "pass" | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  // Đã đăng nhập sẵn (mở lại trang đăng nhập bằng tay, hay quay lại bằng nút Back): đi tiếp luôn.
  useEffect(() => {
    let alive = true;
    fetchSession()
      .then((user) => {
        if (!alive || !user) return;
        setRedirecting(true);
        enter(user.mustChangePassword);
      })
      .catch(() => {
        // Máy chủ chưa trả lời: cứ để người dùng nhập, lúc bấm đăng nhập sẽ báo lỗi rõ hơn.
      });
    return () => {
      alive = false;
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const name = username.trim();
    if (!name) {
      setError("Hãy nhập tên đăng nhập.");
      setField("user");
      userRef.current?.focus();
      return;
    }
    if (!password) {
      setError("Hãy nhập mật khẩu.");
      setField("pass");
      passRef.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    setField(null);
    try {
      const user = await signIn(name, password, remember);
      setRedirecting(true);
      enter(user.mustChangePassword);
    } catch (err) {
      setError(messageOf(err));
      setField("pass");
      setPassword("");
      setBusy(false);
      passRef.current?.focus();
    }
  }

  if (redirecting)
    return (
      <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
        <LoaderCircleIcon className="size-4 animate-spin" />
        Đang vào hệ thống…
      </p>
    );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Đăng nhập</h1>
        <p className="text-sm text-muted-foreground">Dùng tài khoản do quản trị viên cấp.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.user} className="text-sm font-medium">
          Tên đăng nhập
        </label>
        <Input
          id={ids.user}
          ref={userRef}
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          readOnly={busy}
          aria-invalid={field === "user"}
          aria-describedby={error ? ids.error : undefined}
          className="h-11 bg-card"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.pass} className="text-sm font-medium">
          Mật khẩu
        </label>
        <PasswordInput
          id={ids.pass}
          ref={passRef}
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          readOnly={busy}
          aria-invalid={field === "pass"}
          aria-describedby={error ? ids.error : undefined}
        />
      </div>

      <label className="flex items-start gap-2.5 text-sm select-none">
        <Checkbox className="mt-0.5" checked={remember} onCheckedChange={setRemember} disabled={busy} />
        <span>
          Ghi nhớ đăng nhập
          <span className="block text-xs text-muted-foreground">
            Giữ đăng nhập 30 ngày trên thiết bị này. Đừng chọn trên máy dùng chung.
          </span>
        </span>
      </label>

      <FormMessage id={ids.error}>{error}</FormMessage>

      <Button type="submit" size="lg" disabled={busy} className="h-11 w-full bg-gold text-base font-semibold text-navy hover:bg-gold/85">
        {busy ? (
          <>
            <LoaderCircleIcon className="animate-spin" />
            Đang đăng nhập…
          </>
        ) : (
          "Đăng nhập"
        )}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Chưa có tài khoản hoặc quên mật khẩu? Hãy liên hệ quản trị viên (chủ xưởng) để được cấp hoặc đặt lại.
      </p>
    </form>
  );
}
