"use client";

import { useState } from "react";
import { cn } from "cn";
import { CheckIcon, PlusIcon, TrashIcon } from "lucide-react";
import { TextInput } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveLabels } from "@/lib/orders";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Label } from "@/lib/types";

/** Chữ trắng hay chữ đậm tuỳ độ sáng của màu nhãn. */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "var(--navy)" : "#fff";
}

const NEW_COLORS = ["#1d5bbf", "#7c3fa6", "#8a6100", "#1f7a4d", "#b42318", "#0f6f7c"];

export function LabelChips({ ids, className }: { ids: number[]; className?: string }) {
  const labels = useData().labels.filter((l) => ids.includes(l.id));
  if (!labels.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {labels.map((l) => (
        <span
          key={l.id}
          className="rounded-md px-2 py-0.5 text-xs font-semibold"
          style={{ background: l.hex, color: inkOn(l.hex) }}
        >
          {l.name}
        </span>
      ))}
    </span>
  );
}

export function LabelPicker({
  value,
  onChange,
}: {
  value: number[];
  onChange: (ids: number[]) => void;
}) {
  const { labels } = useData();
  const [editing, setEditing] = useState(false);
  return (
    <div role="group" aria-label="Nhãn" className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">Nhãn</p>
      <div className="flex flex-wrap items-center gap-2">
        {labels.map((l) => {
          const on = value.includes(l.id);
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((id) => id !== l.id) : [...value, l.id])}
              className="flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              style={
                on ? { background: l.hex, color: inkOn(l.hex), borderColor: l.hex } : undefined
              }
            >
              {on ? (
                <CheckIcon className="size-4" />
              ) : (
                <span className="size-3 rounded-sm" style={{ background: l.hex }} />
              )}
              {l.name}
            </button>
          );
        })}
        <Button type="button" variant="ghost" size="lg" onClick={() => setEditing(true)}>
          Sửa nhãn
        </Button>
      </div>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-md">
          <LabelForm close={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LabelForm({ close }: { close: () => void }) {
  const { labels } = useData();
  const [rows, setRows] = useState<(Label & { key: number })[]>(() =>
    labels.map((l) => ({ ...l, key: l.id })),
  );
  const set = (key: number, patch: Partial<Label>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        // Form này nằm trong form đặt hàng nên không để sự kiện lan ra ngoài.
        e.stopPropagation();
        if (
          !attempt((d) =>
            saveLabels(
              d,
              rows.map(({ id, name, hex }) => ({ id, name, hex })),
            ),
          )
        )
          return;
        toast("Đã lưu nhãn.");
        close();
      }}
    >
      <DialogHeader>
        <DialogTitle>Sửa nhãn</DialogTitle>
        <DialogDescription>Bỏ một nhãn ở đây thì nhãn đó cũng mất trên mọi đơn.</DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            <input
              type="color"
              aria-label={`Màu nhãn ${r.name}`}
              value={r.hex}
              onChange={(e) => set(r.key, { hex: e.target.value })}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-input bg-card p-1"
            />
            <TextInput
              aria-label="Tên nhãn"
              value={r.name}
              maxLength={40}
              onChange={(e) => set(r.key, { name: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              className="size-10"
              aria-label={`Bỏ nhãn ${r.name}`}
              onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
            >
              <TrashIcon />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="h-10 justify-self-start"
        onClick={() =>
          setRows((all) => [
            ...all,
            {
              id: 0,
              key: Math.min(0, ...all.map((x) => x.key)) - 1,
              name: "",
              hex: NEW_COLORS[all.length % NEW_COLORS.length],
            },
          ])
        }
      >
        <PlusIcon />
        Thêm nhãn
      </Button>
      <DialogFooter>
        <Button type="submit" size="lg">
          Lưu nhãn
        </Button>
      </DialogFooter>
    </form>
  );
}
