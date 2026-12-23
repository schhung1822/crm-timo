"use client";

import { useState } from "react";
import { cn } from "cn";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useCanEdit } from "@/components/app/access";
import { goldButton, Swatch, TextInput, useLast } from "@/components/app/bits";
import { ColorEditDialog, type ColorEditTarget } from "@/components/app/color-edit";
import { ColorPicker } from "@/components/app/color-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { colorCode, findColor, GRAY } from "@/lib/colors";
import { fold, kg } from "@/lib/format";
import { findProduct, lineStock, parseQty, qtyNum, UNIT_LABEL } from "@/lib/orders";
import { useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Unit } from "@/lib/types";
import { type ColorRow, nextKey } from "./lines";

export type ColorTarget = {
  /** Đổi mỗi lần mở để hộp nhập lại từ đầu */
  id: number;
  product: string;
  unit: Unit;
  colors: ColorRow[];
};

export function ColorDialog({
  target,
  orderId,
  onClose,
  onConfirm,
}: {
  target: ColorTarget | null;
  orderId: number | null;
  onClose: () => void;
  onConfirm: (colors: ColorRow[]) => void;
}) {
  const shown = useLast(target);
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && (
          <ColorForm
            key={shown.id}
            target={shown}
            orderId={orderId}
            close={onClose}
            onConfirm={onConfirm}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type Row = {
  name: string;
  hex: string;
  qty: string;
  cost: number;
  costCny: number;
  actual: number;
};

let editKey = 0;

const picked = (r: Row) => parseQty(r.qty) > 0;

function ColorForm({
  target,
  orderId,
  close,
  onConfirm,
}: {
  target: ColorTarget;
  orderId: number | null;
  close: () => void;
  onConfirm: (colors: ColorRow[]) => void;
}) {
  const data = useData();
  const canEditColors = useCanEdit()("colors");
  const [editing, setEditing] = useState<ColorEditTarget | null>(null);
  const product = findProduct(data, target.product);
  const unit = UNIT_LABEL[target.unit];
  const hexOf = (name: string, fallback = GRAY) => findColor(data, name)?.hex ?? fallback;
  const stockOf = (name: string) =>
    lineStock(data, { product: target.product, color: name }, orderId);

  const [rows, setRows] = useState<Row[]>(() => {
    const mine = (name: string) => target.colors.find((c) => fold(c.name) === fold(name));
    const known = (product?.colors ?? []).map((c): Row => {
      const m = mine(c.name);
      return {
        name: c.name,
        hex: hexOf(c.name, c.hex),
        qty: m?.qty ?? "",
        cost: m?.cost ?? 0,
        costCny: m?.costCny ?? 0,
        actual: m?.actual ?? 0,
      };
    });
    const extra = target.colors
      .filter((c) => !known.some((k) => fold(k.name) === fold(c.name)))
      .map((c): Row => ({
        name: c.name,
        hex: hexOf(c.name),
        qty: c.qty,
        cost: c.cost,
        costCny: c.costCny,
        actual: c.actual,
      }));
    return [...known, ...extra];
  });

  const set = (i: number, patch: Partial<Row>) =>
    setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const bump = (i: number, by: number) => {
    const next = Math.max(0, (parseQty(rows[i].qty) || 0) + by);
    set(i, { qty: next ? qtyNum(next) : "" });
  };
  /** Thêm một màu của danh sách vào đơn, mặc định 1. */
  const add = (color: { name: string; hex: string }) => {
    const at = rows.findIndex((r) => fold(r.name) === fold(color.name));
    if (at >= 0) {
      if (!picked(rows[at])) set(at, { qty: "1" });
    } else
      setRows((all) => [
        ...all,
        { name: color.name, hex: color.hex, qty: "1", cost: 0, costCny: 0, actual: 0 },
      ]);
  };

  const chosen = rows.filter(picked);
  const sum = chosen.reduce((n, r) => n + parseQty(r.qty), 0);

  const submit = () => {
    const out: ColorRow[] = [];
    for (const r of rows) {
      if (!r.qty.trim()) continue;
      if (parseQty(r.qty) > 0 && r.name && !findColor(data, r.name))
        return toast(
          `Màu "${r.name}" chưa có trong danh sách màu. Hãy bỏ màu này và chọn màu trong danh sách.`,
          "error",
        );
      const q = parseQty(r.qty);
      if (Number.isNaN(q))
        return toast(
          `${r.name || "Màu này"}: số lượng chưa đúng. Ví dụ 2, 110,5 hoặc 2.000.`,
          "error",
        );
      if (q > 0)
        out.push({
          key: nextKey(),
          name: r.name,
          qty: r.qty.trim(),
          cost: r.cost,
          costCny: r.costCny,
          actual: r.actual,
        });
    }
    onConfirm(out);
    close();
  };

  return (
    <>
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          // Hộp này nằm trong form đơn hàng; không để lệnh gửi nổi lên làm lưu cả đơn.
          e.stopPropagation();
          submit();
        }}
      >
        <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
          <DialogTitle className="text-lg font-semibold">Chọn màu, {target.product}</DialogTitle>
          <DialogDescription>
            {product
              ? `${[product.fabric, product.width && `khổ ${product.width}`].filter(Boolean).join(", ")}. `
              : "Mã mới, chưa có trong Bảng thông tin vải. Chọn màu trong danh sách rồi nhập số lượng. "}
            Số lượng tính theo {unit}.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain p-4">
          {rows.length === 0 && (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
              Chưa có màu nào. Tìm và chọn màu ở ô bên dưới.
            </p>
          )}
          {rows.map((r, i) => {
            const { rolls, kg: weight } = stockOf(r.name);
            const on = picked(r);
            const known = product?.colors.some((c) => fold(c.name) === fold(r.name));
            const listed = findColor(data, r.name);
            return (
              <div
                key={r.name || "none"}
                className={cn(
                  "flex items-center gap-3 rounded-xl border p-2.5",
                  on && "border-primary bg-primary/5",
                )}
              >
                <Swatch hex={r.hex} className="size-6" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {listed && (
                      <span className="mr-1.5 font-normal text-muted-foreground tabular-nums">
                        {colorCode(listed)}
                      </span>
                    )}
                    {r.name || "Không ghi màu"}
                  </p>
                  {/* Kho gần như luôn hết, nên chỉ ghi khi còn hàng hoặc là màu mới. */}
                  {(!listed || !known || rolls.length > 0) && (
                    <p
                      className={cn(
                        "text-muted-foreground",
                        rolls.length > 0 && "text-primary",
                        !listed && "text-destructive",
                      )}
                    >
                      {!listed
                        ? "Chưa có trong danh sách màu, hãy bỏ màu này"
                        : !known
                          ? "Chưa có trong bảng màu của mã này"
                          : `Kho còn ${rolls.length} cây, ${kg(weight)}`}
                    </p>
                  )}
                </div>
                {target.unit === "roll" && (
                  <Button
                    type="button"
                    variant="outline"
                    className="size-10 shrink-0"
                    aria-label={`Bớt một ${unit} màu ${r.name}`}
                    disabled={!on}
                    onClick={() => bump(i, -1)}
                  >
                    <MinusIcon />
                  </Button>
                )}
                <TextInput
                  aria-label={`Số lượng màu ${r.name || "không ghi"}`}
                  inputMode="decimal"
                  placeholder="0"
                  className="w-16 shrink-0 text-center"
                  value={r.qty}
                  onChange={(e) => set(i, { qty: e.target.value })}
                />
                {target.unit === "roll" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="size-10 shrink-0"
                    aria-label={`Thêm một ${unit} màu ${r.name}`}
                    onClick={() => bump(i, 1)}
                  >
                    <PlusIcon />
                  </Button>
                ) : (
                  <span className="w-6 shrink-0 text-muted-foreground">{unit}</span>
                )}
              </div>
            );
          })}
          <div className="mt-1 flex flex-col gap-1.5">
            <label htmlFor="color-pick" className="text-sm font-medium">
              {product?.colors.length ? "Thêm màu ngoài bảng màu của mã này" : "Thêm màu từ danh sách"}
            </label>
            <ColorPicker
              id="color-pick"
              up
              skip={rows.filter(picked).map((r) => r.name)}
              placeholder="Gõ tên hoặc mã màu, ví dụ Trắng hay 12"
              onPick={add}
              onCreate={
                canEditColors ? (name) => setEditing({ key: ++editKey, id: null, name }) : undefined
              }
            />
            {!canEditColors && (
              <p className="text-sm text-muted-foreground">
                Chưa có màu cần tìm? Nhờ quản lý thêm vào Bảng thông tin vải.
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-muted/50 p-4">
          <p className="text-muted-foreground" aria-live="polite">
            {chosen.length ? `${chosen.length} màu, ${qtyNum(sum)} ${unit}` : "Chưa chọn màu nào"}
          </p>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
              Huỷ
            </Button>
            <Button type="submit" className={cn(goldButton, "h-11 sm:h-10")}>
              Xác nhận
            </Button>
          </div>
        </div>
      </form>
      <ColorEditDialog target={editing} onClose={() => setEditing(null)} onSaved={(c) => add(c)} />
    </>
  );
}
