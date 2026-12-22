"use client";

import { useState } from "react";
import { Field, goldButton, Swatch, TextInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { colorCode, GRAY, saveColor } from "@/lib/colors";
import { attempt, useData } from "@/lib/store";
import type { PaletteColor } from "@/lib/types";

export type ColorEditTarget = {
  /** Đổi mỗi lần mở để hộp nhập lại từ đầu */
  key: number;
  /** null = màu mới */
  id: number | null;
  name?: string;
  hex?: string;
};

/** Hộp thêm hoặc sửa một màu của Danh sách màu. */
export function ColorEditDialog({
  target,
  onClose,
  onSaved,
}: {
  target: ColorEditTarget | null;
  onClose: () => void;
  onSaved?: (color: PaletteColor) => void;
}) {
  const shown = useLast(target);
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {shown && (
          <ColorEditForm key={shown.key} target={shown} close={onClose} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ColorEditForm({
  target,
  close,
  onSaved,
}: {
  target: ColorEditTarget;
  close: () => void;
  onSaved?: (color: PaletteColor) => void;
}) {
  const data = useData();
  const current = data.palette.find((c) => c.id === target.id);
  const next = data.palette.reduce((n, c) => Math.max(n, c.code), 0) + 1;
  const [name, setName] = useState(current?.name ?? target.name ?? "");
  const [hex, setHex] = useState(current?.hex ?? target.hex ?? GRAY);
  const [code, setCode] = useState(String(current?.code ?? next));

  const submit = () => {
    const saved = attempt((d) => saveColor(d, target.id, { name, hex, code: Number(code.trim()) }));
    if (!saved) return;
    onSaved?.(saved);
    close();
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // Hộp này có thể nằm trong form khác; không để lệnh gửi nổi lên.
        e.stopPropagation();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {current ? `Sửa màu ${colorCode(current)}` : "Thêm màu vào danh sách"}
        </DialogTitle>
        <DialogDescription>
          {current
            ? "Đổi tên hoặc màu hiển thị thì mọi cây, đơn, phiếu đang dùng màu này đổi theo."
            : "Đặt tên theo quy ước chung của xưởng để mọi người cùng gọi một tên."}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <Field label="Mã màu">
          {(id) => (
            <TextInput
              id={id}
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
        <Field label="Tên màu">
          {(id) => (
            <TextInput
              id={id}
              autoFocus
              placeholder="Ví dụ Trắng sữa"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Màu hiển thị" hint="Chỉ để người xem nhìn là hiểu, không ảnh hưởng tên màu.">
        {(id) => (
          <div className="flex items-center gap-3">
            <input
              id={id}
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : GRAY}
              onChange={(e) => setHex(e.target.value)}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-input bg-card p-1"
            />
            <TextInput
              aria-label="Mã màu hiển thị"
              className="w-32"
              value={hex}
              onChange={(e) => setHex(e.target.value)}
            />
            <Swatch hex={hex} className="size-8" />
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
          Huỷ
        </Button>
        <Button type="submit" className={`${goldButton} h-11 sm:h-10`}>
          {current ? "Lưu" : "Thêm màu"}
        </Button>
      </div>
    </form>
  );
}
