"use client";

import { useMemo, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { cn } from "cn";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { Swatch } from "@/components/app/bits";
import { fold, matches, num } from "@/lib/format";
import type { ProductStock } from "@/lib/queries";

/** Lọc theo cả nhóm màu (mọi sắc trắng) hoặc theo đúng một tên màu. */
export type ColorPick = { kind: "family" | "color"; name: string };

/**
 * Nhóm màu là chữ đầu của tên màu: "Trắng sữa", "Trắng 03#" đều thuộc nhóm "Trắng".
 * Tên bắt đầu bằng mã số (vd. "121#") không đoán được màu nên xếp chung vào nhóm "Khác".
 */
export function colorFamily(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return /\d/.test(first) || !first ? "Khác" : first[0].toUpperCase() + first.slice(1);
}

export const colorMatches = (pick: ColorPick | null, name: string) =>
  !pick ||
  (pick.kind === "color" ? name === pick.name : fold(colorFamily(name)) === fold(pick.name));

type Option = ColorPick & { key: string; hexes: string[]; rolls: number };
type Totals = [name: string, { hex: string; rolls: number }][];

/** Mỗi tên màu một dòng: mã màu và tổng số cây còn của mọi mã hàng. */
function totalsOf(stocks: ProductStock[]): Totals {
  const colors = new Map<string, { hex: string; rolls: number }>();
  for (const s of stocks)
    for (const c of s.colors) {
      const x = colors.get(c.name) ?? { hex: c.hex, rolls: 0 };
      x.rolls += c.rolls.length;
      colors.set(c.name, x);
    }
  return [...colors];
}

/** Danh sách lựa chọn: mỗi nhóm một dòng "Mọi màu …", rồi từng màu trong nhóm; nhóm nhiều cây lên trước. */
function optionsOf(colors: Totals) {
  const families = new Map<string, { name: string; colors: Option[] }>();
  for (const [name, x] of colors) {
    const family = colorFamily(name);
    const group = families.get(fold(family)) ?? { name: family, colors: [] };
    group.colors.push({
      kind: "color",
      name,
      key: `c:${name}`,
      hexes: [x.hex],
      rolls: x.rolls,
    });
    families.set(fold(family), group);
  }
  const groups = [...families.values()].map((g) => {
    g.colors.sort((a, b) => b.rolls - a.rolls || a.name.localeCompare(b.name, "vi"));
    const head: Option = {
      kind: "family",
      name: g.name,
      key: `f:${g.name}`,
      hexes: g.colors.slice(0, 4).map((c) => c.hexes[0]),
      rolls: g.colors.reduce((n, c) => n + c.rolls, 0),
    };
    return { head, colors: g.colors };
  });
  // "Khác" luôn ở cuối; còn lại nhóm nhiều cây trước.
  groups.sort(
    (a, b) =>
      Number(a.head.name === "Khác") - Number(b.head.name === "Khác") ||
      b.head.rolls - a.head.rolls ||
      a.head.name.localeCompare(b.head.name, "vi"),
  );
  return groups;
}

const familyLabel = (name: string) =>
  name === "Khác" ? "Màu khác" : `Mọi màu ${name.toLowerCase()}`;
export const pickLabel = (pick: ColorPick) =>
  pick.kind === "family" ? familyLabel(pick.name) : pick.name;

export function ColorFilter({
  stocks,
  value,
  onChange,
  className,
}: {
  stocks: ProductStock[];
  value: ColorPick | null;
  onChange: (pick: ColorPick | null) => void;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  // Lựa chọn phải giữ nguyên object giữa các lần vẽ: Base UI thấy giá trị đang chọn đổi object
  // sẽ ghi lại nhãn vào ô, làm mất chữ đang gõ. Nên chỉ dựng lại khi màu hay số cây thật sự đổi.
  const signature = JSON.stringify(totalsOf(stocks));
  const groups = useMemo(() => optionsOf(JSON.parse(signature) as Totals), [signature]);
  const all = groups.flatMap((g) => [g.head, ...g.colors]);
  const q = typing ? query.trim() : "";
  // Gõ trúng tên nhóm thì hiện cả nhóm; gõ trúng một màu thì hiện màu đó kèm dòng nhóm của nó.
  const shown = q
    ? groups.flatMap((g) => {
        if (matches(q, g.head.name)) return [g.head, ...g.colors];
        const hit = g.colors.filter((c) => matches(q, c.name));
        return hit.length ? [g.head, ...hit] : [];
      })
    : all;
  const selected = value
    ? (all.find((o) => o.kind === value.kind && o.name === value.name) ?? null)
    : null;

  return (
    <Combobox.Root<Option>
      items={all}
      filteredItems={shown}
      value={selected}
      onValueChange={(next) => {
        setTyping(false);
        onChange(next ? { kind: next.kind, name: next.name } : null);
      }}
      onInputValueChange={(text, details) => {
        setQuery(text);
        setTyping(details.reason === "input-change");
      }}
      onOpenChange={(open, details) => {
        if (open && (details.reason === "trigger-press" || details.reason === "input-press"))
          setTyping(false);
      }}
      itemToStringLabel={(o) => (o.kind === "family" ? familyLabel(o.name) : o.name)}
      isItemEqualToValue={(a, b) => a.key === b.key}
      autoHighlight
    >
      <Combobox.InputGroup
        className={cn(
          "relative flex h-10 items-center rounded-lg border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          className,
        )}
      >
        {selected && (
          <span className="flex shrink-0 pl-2.5">
            {selected.hexes.map((hex, i) => (
              <Swatch key={i} hex={hex} className={cn(i > 0 && "-ml-1.5")} />
            ))}
          </span>
        )}
        <Combobox.Input
          aria-label="Lọc theo màu"
          placeholder="Mọi màu"
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent pl-2.5 text-base outline-none placeholder:text-foreground md:text-sm"
        />
        {selected && (
          <Combobox.Clear
            aria-label="Bỏ lọc màu"
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <XIcon className="size-4" />
          </Combobox.Clear>
        )}
        <Combobox.Trigger
          aria-label="Mở danh sách màu"
          className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronDownIcon className="size-4" />
        </Combobox.Trigger>
      </Combobox.InputGroup>

      <Combobox.Portal>
        <Combobox.Positioner className="isolate z-50 outline-none" sideOffset={4} align="start">
          <Combobox.Popup className="w-[max(var(--anchor-width),17rem)] max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Combobox.Empty>
              <p className="px-3 py-3 text-sm text-muted-foreground">Không có màu nào khớp.</p>
            </Combobox.Empty>
            <Combobox.List className="max-h-[min(22rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(o: Option) => (
                <Combobox.Item
                  key={o.key}
                  value={o}
                  className={cn(
                    "grid cursor-default grid-cols-[auto_1fr_auto_1rem] items-center gap-x-2 rounded-md py-2 pr-2.5 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground",
                    o.kind === "family" ? "mt-1 pl-2.5 font-medium first:mt-0" : "pl-7",
                  )}
                >
                  <span className="flex">
                    {o.hexes.map((hex, i) => (
                      <Swatch key={i} hex={hex} className={cn(i > 0 && "-ml-1.5")} />
                    ))}
                  </span>
                  <span className="min-w-0 truncate">
                    {o.kind === "family" ? familyLabel(o.name) : o.name}
                  </span>
                  <span
                    className={cn(
                      "text-xs whitespace-nowrap",
                      o.rolls ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {o.rolls ? `${num(o.rolls)} cây` : "hết"}
                  </span>
                  <Combobox.ItemIndicator>
                    <CheckIcon className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
