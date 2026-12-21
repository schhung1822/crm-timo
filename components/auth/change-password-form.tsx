"use client";

import { useId, useRef, useState } from "react";
import { cn } from "cn";
import { CheckIcon, CircleIcon, LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PASSWORD_MIN_LENGTH } from "@/lib/account";
import { changePassword, messageOf } from "@/lib/session";
import { FormMessage } from "./auth-card";
import { PasswordInput } from "./password-input";

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1.5", ok ? "text-primary" : "text-muted-foreground")}>
      {ok ? <CheckIcon className="size-3.5" /> : <CircleIcon className="size-3.5" />}
      {children}
      <span className="sr-only">{ok ? " (đạt)" : " (chưa đạt)"}</span>
    </li>
  );
}

/**
 * Đổi mật khẩu của chính mình. Dùng ở trang bắt buộc đổi (lần đăng nhập đầu hoặc sau khi được đặt lại)
 * và trong hộp thoại tài khoản.
 */
export function ChangePasswordForm({
  username,
  currentLabel = "Mật khẩu hiện tại",
  submitLabel = "Đổi mật khẩu",
  onDone,
  children,
}: {
  username: string;
  currentLabel?: string;
  submitLabel?: string;
  onDone: () => void;
  /** Nút phụ cạnh nút chính (ví dụ Đăng xuất, Huỷ) */
  children?: React.ReactNode;
}) {
  const ids = { current: useId(), next: useId(), again: useId(), error: useId(), rules: useId() };
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const againRef = useRef<HTMLInputElement>(null);

  const longEnough = next.length >= PASSWORD_MIN_LENGTH;
  const differs = next !== "" && next !== current && next.toLowerCase() !== username.toLowerCase();
  const matches = next !== "" && next === again;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const fail = (message: string, ref: React.RefObject<HTMLInputElement | null>) => {
      setError(message);
      ref.current?.focus();
    };
    if (!current) return fail(`Hãy nhập ${currentLabel.toLowerCase()}.`, currentRef);
    if (!longEnough) return fail(`Mật khẩu mới cần ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`, nextRef);
    if (!differs) return fail("Mật khẩu mới phải khác mật khẩu hiện tại và tên đăng nhập.", nextRef);
    if (!matches) return fail("Hai lần nhập mật khẩu mới chưa giống nhau.", againRef);
    setBusy(true);
    setError("");
    try {
      await changePassword(current, next);
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
      currentRef.current?.focus();
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {/* Trình quản lý mật khẩu cần biết đang đổi cho tài khoản nào. */}
      <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.current} className="text-sm font-medium">
          {currentLabel}
        </label>
        <PasswordInput
          id={ids.current}
          ref={currentRef}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
          autoFocus
          readOnly={busy}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.next} className="text-sm font-medium">
          Mật khẩu mới
        </label>
        <PasswordInput
          id={ids.next}
          ref={nextRef}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          aria-describedby={ids.rules}
          readOnly={busy}
        />
        <ul id={ids.rules} className="flex flex-col gap-0.5 text-xs">
          <Rule ok={longEnough}>Ít nhất {PASSWORD_MIN_LENGTH} ký tự</Rule>
          <Rule ok={differs}>Khác mật khẩu hiện tại và tên đăng nhập</Rule>
        </ul>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.again} className="text-sm font-medium">
          Nhập lại mật khẩu mới
        </label>
        <PasswordInput
          id={ids.again}
          ref={againRef}
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          aria-invalid={again !== "" && !matches}
          readOnly={busy}
        />
        {again !== "" && !matches && <p className="text-xs text-destructive">Chưa giống mật khẩu mới.</p>}
      </div>

      <FormMessage id={ids.error}>{error}</FormMessage>

      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          className="h-11 w-full bg-gold text-base font-semibold text-navy hover:bg-gold/85"
        >
          {busy ? (
            <>
              <LoaderCircleIcon className="animate-spin" />
              Đang lưu…
            </>
          ) : (
            submitLabel
          )}
        </Button>
        {children}
      </div>
    </form>
  );
}
