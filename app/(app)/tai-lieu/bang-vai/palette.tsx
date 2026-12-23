"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { MergeIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useCanEdit } from "@/components/app/access";
import {
  Confirm,
  Empty,
  Figures,
  goldButton,
  Picker,
  SearchInput,
  Swatch,
  useLast,
} from "@/components/app/bits";
import { ColorEditDialog, type ColorEditTarget } from "@/components/app/color-edit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  colorCode,
  colorUsage,
  deleteColor,
  listColors,
  mergeColors,
  similarColors,
  unlistedColors,
} from "@/lib/colors";
import { kg, matches, num } from "@/lib/format";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { PaletteColor } from "@/lib/types";

let opened = 0;

/** Tab Bảng màu của Bảng thông tin vải: danh sách màu dùng chung của cả xưởng. */
export function PaletteTab() {
  const data = useData();
  const canEdit = useCanEdit()("colors");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<ColorEditTarget | null>(null);
  const [removing, setRemoving] = useState<PaletteColor | null>(null);
  const [merging, setMerging] = useState<{ from: number; into: number } | null>(null);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setEditing(null);
      setRemoving(null);
      setMerging(null);
    },
    [],
  );

  const rows = data.palette
    .map((color) => ({ color, use: colorUsage(data, color.name) }))
    .sort((a, b) => a.color.code - b.color.code);
  const shown = rows.filter((r) => matches(query, r.color.name, colorCode(r.color)));
  const unlisted = unlistedColors(data);
  const similar = similarColors(data);
  const usedBy = (c: PaletteColor) => {
    const u = colorUsage(data, c.name);
    return u.rolls + u.orders + u.slips + u.returns;
  };
  const inStock = rows.filter((r) => r.use.stockRolls > 0).length;
  const ordered = rows.filter((r) => r.use.openOrders > 0).length;

  const add = (names?: string[]) => {
    const made = attempt((d) => listColors(d, names));
    if (made?.length) toast(`Đã thêm ${made.length} màu vào danh sách.`);
  };

  return (
    <>
      <p className="mb-4 max-w-3xl text-muted-foreground">
        Danh sách màu dùng chung của cả xưởng. Bảng màu của từng vải, đơn hàng và phiếu nhập đều
        chọn màu ở đây, không tự gõ tên, để cùng một màu luôn mang một tên và dùng được cho bộ lọc,
        báo cáo.
      </p>
      <Figures
        className="mb-5"
        items={[
          { label: "Số màu trong danh sách", value: num(rows.length) },
          { label: "Đang có trong kho", value: `${num(inStock)} màu` },
          { label: "Đang được đặt", value: `${num(ordered)} màu` },
          {
            label: "Chưa vào danh sách",
            value: `${num(unlisted.length)} màu`,
            note: unlisted.length ? "Cần xử lý ở bên dưới" : undefined,
          },
        ]}
      />

      {unlisted.length > 0 && (
        <section className="mb-5 rounded-xl border border-warning/40 bg-warning-soft p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-warning">
                Màu đang dùng nhưng chưa có trong danh sách
              </h2>
              <p className="text-sm text-muted-foreground">
                Có thể do nhập từ trước khi có danh sách. Thêm vào danh sách để chọn lại được, hoặc
                đổi sang một màu chuẩn.
              </p>
            </div>
            {canEdit && (
              <Button variant="outline" className="h-10 bg-card" onClick={() => add()}>
                Thêm cả {unlisted.length} màu
              </Button>
            )}
          </div>
          <ul className="flex flex-wrap gap-2">
            {unlisted.map((u) => (
              <li
                key={u.name}
                className="flex items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-2.5"
              >
                <Swatch hex={u.hex} className="size-5" />
                <span className="font-medium">{u.name}</span>
                {canEdit && (
                  <Button
                    variant="ghost"
                    className="h-8 px-2 text-primary"
                    onClick={() => add([u.name])}
                  >
                    Thêm
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {canEdit && similar.length > 0 && (
        <section className="mb-5 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Màu có thể trùng nhau</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Cùng họ tên và màu hiển thị gần giống. Gộp thành một thì cây, đơn, phiếu của màu bị gộp
            đổi sang màu còn lại.
          </p>
          <ul className="flex flex-col gap-2">
            {similar.map(({ a, b }) => {
              // Giữ màu đang dùng nhiều hơn.
              const [keep, drop] = usedBy(a) >= usedBy(b) ? [a, b] : [b, a];
              return (
                <li key={`${a.id}-${b.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex items-center gap-2">
                    <Swatch hex={a.hex} className="size-5" />
                    <span className="font-medium">
                      {colorCode(a)} {a.name}
                    </span>
                  </span>
                  <span className="text-muted-foreground">và</span>
                  <span className="flex items-center gap-2">
                    <Swatch hex={b.hex} className="size-5" />
                    <span className="font-medium">
                      {colorCode(b)} {b.name}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    className="ml-auto h-9"
                    onClick={() => setMerging({ from: drop.id, into: keep.id })}
                  >
                    <MergeIcon />
                    Gộp lại
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          label="Tìm theo tên hoặc mã màu"
          value={query}
          onChange={setQuery}
          className="min-w-0 flex-1 sm:max-w-sm"
        />
        {canEdit && (
          <Button
            className={cn(goldButton, "ml-auto h-10")}
            onClick={() => setEditing({ key: ++opened, id: null })}
          >
            <PlusIcon />
            Thêm màu
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty>
          {rows.length
            ? "Không có màu nào khớp."
            : "Danh sách màu còn trống. Bấm “Thêm màu” để bắt đầu, ví dụ #1 Trắng."}
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {shown.map(({ color, use }) => {
            const used = use.products + use.rolls + use.orders + use.slips + use.returns > 0;
            return (
              <li key={color.id} className="flex items-center gap-3 px-4 py-3">
                <Swatch hex={color.hex} className="size-8 rounded-md" />
                <span className="w-9 shrink-0 font-semibold text-muted-foreground tabular-nums">
                  {colorCode(color)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{color.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {[
                      use.products > 0 && `${use.products} mã vải`,
                      use.stockRolls > 0 && `Kho còn ${use.stockRolls} cây, ${kg(use.stockKg)}`,
                      use.openOrders > 0 && `${use.openOrders} đơn đang đặt`,
                      !used && "Chưa dùng ở đâu",
                      color.hex,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                {canEdit && (
                  <span className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      className="size-10"
                      aria-label={`Sửa màu ${color.name}`}
                      onClick={() => setEditing({ key: ++opened, id: color.id })}
                    >
                      <PencilIcon />
                    </Button>
                    {rows.length > 1 && (
                      <Button
                        variant="ghost"
                        className="size-10"
                        aria-label={`Gộp màu ${color.name} vào màu khác`}
                        title="Gộp vào màu khác"
                        onClick={() =>
                          setMerging({
                            from: color.id,
                            into: data.palette.find((c) => c.id !== color.id)!.id,
                          })
                        }
                      >
                        <MergeIcon />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      className="size-10 text-destructive"
                      aria-label={`Xoá màu ${color.name}`}
                      disabled={used}
                      title={used ? "Màu đang được dùng nên chưa xoá được" : undefined}
                      onClick={() => setRemoving(color)}
                    >
                      <Trash2Icon />
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ColorEditDialog target={editing} onClose={() => setEditing(null)} />
      <MergeDialog target={merging} onChange={setMerging} />
      <Confirm
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Xoá màu ${removing?.name ?? ""}?`}
        body="Màu này chưa dùng ở cây, đơn hay phiếu nào. Xoá xong vẫn thêm lại được sau."
        action="Xoá màu"
        onConfirm={() => removing && attempt((d) => deleteColor(d, removing.id))}
      />
    </>
  );
}

function MergeDialog({
  target,
  onChange,
}: {
  target: { from: number; into: number } | null;
  onChange: (next: { from: number; into: number } | null) => void;
}) {
  const data = useData();
  const shown = useLast(target);
  const from = data.palette.find((c) => c.id === shown?.from);
  const into = data.palette.find((c) => c.id === shown?.into);
  const use = from ? colorUsage(data, from.name) : null;
  const options = [...data.palette]
    .filter((c) => c.id !== shown?.from)
    .sort((a, b) => a.code - b.code)
    .map((c) => ({ value: c.id, label: `${colorCode(c)} ${c.name}` }));

  const submit = () => {
    if (!shown) return;
    const done = attempt((d) => mergeColors(d, shown.from, shown.into));
    if (!done) return;
    toast(`Đã gộp ${done.from.name} vào ${done.into.name}.`);
    onChange(null);
  };

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onChange(null)}>
      <DialogContent className="sm:max-w-md">
        {shown && from && (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>
                Gộp màu {colorCode(from)} {from.name}
              </DialogTitle>
              <DialogDescription>
                Màu này sẽ biến mất khỏi danh sách, mọi nơi đang dùng nó chuyển sang màu bạn chọn.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Gộp vào màu</span>
              <Picker
                label="Gộp vào màu"
                value={shown.into}
                options={options}
                onChange={(into) => onChange({ from: shown.from, into })}
              />
            </div>
            {use && into && (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                Sẽ chuyển {use.rolls} cây, {use.orders} đơn, {use.slips} phiếu xuất, {use.returns}{" "}
                phiếu trả sang <b>{into.name}</b>. Không hoàn lại được.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <Button variant="outline" className="h-11 sm:h-10" onClick={() => onChange(null)}>
                Huỷ
              </Button>
              <Button className={cn(goldButton, "h-11 sm:h-10")} onClick={submit}>
                Gộp màu
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
