"use client";

import { useState } from "react";
import { cn } from "cn";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * Ô nhập mật khẩu có nút hiện/ẩn và cảnh báo khi đang bật Caps Lock.
 * `autoComplete` nên là "current-password" hoặc "new-password" để trình quản lý mật khẩu hiểu đúng.
 */
export function PasswordInput({
  className,
  defaultShown = false,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & { defaultShown?: boolean }) {
  const [shown, setShown] = useState(defaultShown);
  const [caps, setCaps] = useState(false);
  const track = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState("CapsLock"));

  return (
    <>
      <div className="relative">
        <Input
          {...props}
          type={shown ? "text" : "password"}
          // Tắt tự sửa/viết hoa của bàn phím điện thoại khi mật khẩu đang hiện.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onKeyDown={(e) => {
            track(e);
            onKeyDown?.(e);
          }}
          onKeyUp={(e) => {
            track(e);
            onKeyUp?.(e);
          }}
          onBlur={(e) => {
            setCaps(false);
            onBlur?.(e);
          }}
          className={cn("h-11 bg-card pr-12", className)}
        />
        <button
          type="button"
          aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          aria-pressed={shown}
          // Giữ con trỏ trong ô nhập khi bấm nút (chuột và cảm ứng).
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShown((s) => !s)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {shown ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
        </button>
      </div>
      {caps && (
        <p role="status" className="text-sm text-warning">
          Caps Lock đang bật.
        </p>
      )}
    </>
  );
}
