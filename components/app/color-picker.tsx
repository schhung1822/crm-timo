"use client";

import { useId, useState } from "react";
import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { Swatch, TextInput } from "@/components/app/bits";
import { colorCode } from "@/lib/colors";
import { colorCodeOn, isCodeQuery, searchFabricColors } from "@/lib/fabrics";
import { useData } from "@/lib/store";
import type { PaletteColor, Product } from "@/lib/types";

/** Một màu trong danh sách: ô màu, mã và tên. `code` là mã trên thẻ màu của vải; không có thì hiện số chung #1. */
export function ColorLabel({
  color,
  code,
  className,
}: {
  color: PaletteColor;
  code?: string;
  className?: string;
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <Swatch hex={color.hex} className="size-5" />
      <span className="shrink-0 text-muted-foreground tabular-nums">{code || colorCode(color)}</span>
      <span className="truncate font-medium">{color.name}</span>
    </span>
  );
}

/**
 * Ô chọn màu từ Danh sách màu dùng chung: gõ tên hoặc mã (vd. "trắng" hay "12") rồi chọn.
 * Có `product` thì mã là mã trên thẻ màu của vải đó và màu của vải đứng trước (xem `searchFabricColors`).
 * Không cho gõ tên tự đặt; người có quyền sửa danh sách thấy thêm dòng "Thêm màu mới".
 */
export function ColorPicker({
  id,
  product,
  placeholder = "Tìm màu theo mã hoặc tên",
  skip = [],
  up = false,
  onPick,
  onCreate,
  autoFocus,
}: {
  id?: string;
  /** Mã vải đang nhập màu */
  product?: Product;
  placeholder?: string;
  /** Tên các màu đã chọn rồi, không gợi ý lại */
  skip?: string[];
  /** Mở danh sách lên phía trên ô (khi ô nằm sát đáy hộp) */
  up?: boolean;
  onPick: (color: PaletteColor) => void;
  /** Có thì cho thêm màu mới vào danh sách ngay tại đây (người có quyền sửa màu) */
  onCreate?: (name: string) => void;
  autoFocus?: boolean;
}) {
  const data = useData();
  const list = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const typed = text.trim();
  const found = searchFabricColors(data, product, text, skip).slice(0, 40);
  const canCreate =
    !!onCreate &&
    !isCodeQuery(product, typed) &&
    typed.length > 0 &&
    !data.palette.some((c) => c.name.toLowerCase() === typed.toLowerCase());
  const rows = found.length + (canCreate ? 1 : 0);
  const active = Math.min(at, rows - 1);

  const choose = (i: number) => {
    setOpen(false);
    setText("");
    setAt(0);
    if (i < found.length) onPick(found[i]);
    else onCreate?.(typed);
  };

  return (
    <div className="relative">
      <TextInput
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && rows ? `${list}-${active}` : undefined}
        autoFocus={autoFocus}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setAt(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (!rows) return;
            e.preventDefault();
            setOpen(true);
            setAt((active + (e.key === "ArrowDown" ? 1 : -1) + rows) % rows);
          } else if (e.key === "Enter") {
            // Enter chỉ chọn màu, không để lưu cả form khi mới gõ dở.
            e.preventDefault();
            if (open && rows) choose(active);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && (
        <ul
          id={list}
          role="listbox"
          // Giữ tiêu điểm ở ô gõ để bấm vào gợi ý không làm danh sách tắt trước khi kịp chọn.
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "absolute right-0 left-0 z-30 max-h-64 overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 shadow-md ring-1 ring-foreground/10",
            up ? "bottom-full mb-1 max-h-48" : "top-full mt-1",
          )}
        >
          {found.map((c, i) => (
            <li
              key={c.id}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setAt(i)}
              onClick={() => choose(i)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center rounded-md px-2.5 py-1.5",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              <ColorLabel color={c} code={colorCodeOn(data, product, c.name)} />
            </li>
          ))}
          {canCreate && (
            <li
              id={`${list}-${found.length}`}
              role="option"
              aria-selected={active === found.length}
              onMouseEnter={() => setAt(found.length)}
              onClick={() => choose(found.length)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 font-medium text-primary",
                active === found.length && "bg-accent",
              )}
            >
              <PlusIcon className="size-4 shrink-0" />
              <span className="truncate">Thêm màu “{typed}” vào danh sách</span>
            </li>
          )}
          {rows === 0 && (
            <li className="px-2.5 py-3 text-muted-foreground">
              {data.palette.length === 0
                ? "Danh sách màu còn trống. Nhờ quản lý thêm màu ở Bảng thông tin vải."
                : isCodeQuery(product, typed)
                  ? `${product?.code} chưa có màu mã ${typed}, hoặc đã chọn rồi. Tìm theo tên, hoặc thêm màu cho vải ở Bảng thông tin vải.`
                : typed
                  ? `Không có màu “${typed}” trong danh sách. Nhờ quản lý thêm ở Bảng thông tin vải.`
                  : "Đã chọn hết các màu trong danh sách."}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
