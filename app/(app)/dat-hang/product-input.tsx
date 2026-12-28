"use client";

import { useId, useState } from "react";
import { cn } from "cn";
import { TextInput } from "@/components/app/bits";
import { fold, matches } from "@/lib/format";

export type ProductOption = { code: string; detail: string; note: string };

/**
 * Ô gõ mã hàng: bấm vào là hiện các mã trong Bảng thông tin vải, gõ vài chữ để lọc. Chỉ đặt được mã có
 * trong bảng; gõ mã khác thì dòng chữ dưới ô báo chưa đặt được. Enter chọn mã đang sáng, hoặc (khi đã gõ xong) mở phần chọn màu.
 */
export function ProductInput({
  id,
  value,
  options,
  onChange,
  onPick,
  onEnter,
}: {
  id?: string;
  value: string;
  options: ProductOption[];
  onChange: (value: string) => void;
  /** Người dùng chọn một mã trong danh sách gợi ý */
  onPick: (code: string) => void;
  onEnter: () => void;
}) {
  const list = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const typed = value.trim();
  const found = options.filter((o) => !typed || matches(typed, o.code, o.detail)).slice(0, 30);
  // Gõ đủ một mã duy nhất thì khỏi gợi ý nữa.
  const exact = found.length === 1 && fold(found[0].code) === fold(typed);
  const visible = open && found.length > 0 && !exact;
  const active = Math.min(at, found.length - 1);

  const pick = (o: ProductOption) => {
    setOpen(false);
    onPick(o.code);
  };

  return (
    <div className="relative">
      <TextInput
        id={id}
        role="combobox"
        aria-expanded={visible}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={visible ? `${list}-${active}` : undefined}
        placeholder="Chọn hoặc gõ để tìm mã vải"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setAt(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (!found.length) return;
            e.preventDefault();
            setOpen(true);
            setAt((active + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length);
          } else if (e.key === "Enter") {
            // Không để Enter lưu cả đơn khi mới gõ dở một mã.
            e.preventDefault();
            if (visible) pick(found[active]);
            else if (typed) onEnter();
          } else if (e.key === "Escape" && visible) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {visible && (
        <ul
          id={list}
          role="listbox"
          // Giữ tiêu điểm ở ô gõ để bấm vào gợi ý không làm danh sách tắt trước khi kịp chọn.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-64 overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 shadow-md ring-1 ring-foreground/10"
        >
          {found.map((o, i) => (
            <li
              key={o.code}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setAt(i)}
              onClick={() => pick(o)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{o.code}</span>
                {o.detail && (
                  <span className="block truncate text-muted-foreground">{o.detail}</span>
                )}
              </span>
              <span className="shrink-0 text-muted-foreground">{o.note}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
