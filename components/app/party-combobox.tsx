"use client";

import { useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon, ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { digits, fold, matches } from "@/lib/format";

/** Một khách hay một nhà cung cấp trong danh sách chọn. */
export type PartyOption = { id: number; name: string; phone: string; detail?: string };

type Item = PartyOption & { create?: true };

/** Tìm theo tên, địa chỉ, hoặc theo số điện thoại gõ có hay không có dấu cách. */
function hit(item: PartyOption, query: string) {
  const q = query.trim();
  if (!q) return true;
  const number = digits(q);
  return (
    matches(q, item.name, item.phone, item.detail ?? "") ||
    (number.length >= 3 && digits(item.phone).includes(number))
  );
}

/**
 * Ô chọn khách hoặc nhà cung cấp: gõ tên hay số điện thoại để lọc, chọn nhanh trong danh sách.
 * Dòng cuối luôn là "Thêm mới", gọi `onCreate` với chữ đang gõ để form mở phần nhập mới.
 */
export function PartyCombobox({
  id,
  items,
  value,
  onChange,
  onCreate,
  createLabel,
  placeholder,
}: {
  id?: string;
  items: PartyOption[];
  value: number | null;
  onChange: (id: number | null) => void;
  onCreate: (query: string) => void;
  /** Chữ của dòng thêm mới, ví dụ "Thêm khách mới" */
  createLabel: string;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  // Chỉ lọc khi người dùng đang gõ; bấm mở danh sách (kể cả khi đã chọn) thì hiện đủ để đổi.
  const [typing, setTyping] = useState(false);
  const selected = items.find((x) => x.id === value) ?? null;
  const typed = typing ? query.trim() : "";
  const create: Item = { id: -1, name: typed, phone: "", create: true };
  const all: Item[] = [...items, create];

  return (
    <Combobox.Root<Item>
      items={all}
      filteredItems={typed ? [...items.filter((x) => hit(x, typed)), create] : all}
      value={selected}
      onValueChange={(next) => {
        setTyping(false);
        if (next?.create) onCreate(typed);
        else onChange(next?.id ?? null);
      }}
      onInputValueChange={(text, details) => {
        setQuery(text);
        setTyping(details.reason === "input-change");
      }}
      onOpenChange={(open, details) => {
        if (open && (details.reason === "trigger-press" || details.reason === "input-press"))
          setTyping(false);
      }}
      itemToStringLabel={(x) => x.name}
      isItemEqualToValue={(a, b) => a.id === b.id}
      autoHighlight
    >
      <Combobox.InputGroup className="relative flex h-10 items-center rounded-lg border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <Combobox.Input
          id={id}
          placeholder={placeholder}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent pl-2.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        {selected && (
          <Combobox.Clear
            aria-label="Bỏ chọn"
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <XIcon className="size-4" />
          </Combobox.Clear>
        )}
        <Combobox.Trigger
          aria-label="Mở danh sách"
          className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronDownIcon className="size-4" />
        </Combobox.Trigger>
      </Combobox.InputGroup>

      <Combobox.Portal>
        <Combobox.Positioner className="isolate z-50 outline-none" sideOffset={4}>
          <Combobox.Popup className="w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Combobox.List className="max-h-[min(20rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none">
              {(item: Item) =>
                item.create ? (
                  <Combobox.Item
                    key="create"
                    value={item}
                    className="mt-1 flex cursor-default items-center gap-2 rounded-md border-t px-2.5 py-2.5 font-medium text-primary outline-none select-none first:mt-0 first:border-t-0 data-highlighted:bg-accent"
                  >
                    <PlusIcon className="size-4 shrink-0" />
                    <span className="min-w-0 truncate">
                      {typed ? `${createLabel} “${typed}”` : createLabel}
                    </span>
                  </Combobox.Item>
                ) : (
                  <Combobox.Item
                    key={item.id}
                    value={item}
                    className="grid cursor-default grid-cols-[1fr_1rem] items-center gap-x-2 rounded-md px-2.5 py-2 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{item.name}</span>
                      <span className="block truncate text-muted-foreground">
                        {[item.phone, item.detail].filter(Boolean).join(" · ") ||
                          "Chưa có số điện thoại"}
                      </span>
                    </span>
                    <Combobox.ItemIndicator>
                      <CheckIcon className="size-4" />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )
              }
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

/** Có phải người dùng đang gõ số điện thoại chứ không phải tên. */
export const looksLikePhone = (text: string) =>
  /^[\d\s.+()-]+$/.test(text) && digits(text).length >= 3;

/** Khách hay nhà cung cấp trùng với phần đang nhập mới: trùng số điện thoại trước, rồi tới trùng tên. */
export function findDuplicate<T extends { name: string; phone: string }>(
  list: T[],
  name: string,
  phone: string,
  phoneDigits: number,
) {
  const number = digits(phone);
  return (
    (number.length >= phoneDigits && list.find((x) => digits(x.phone) === number)) ||
    (name.trim() && list.find((x) => fold(x.name) === fold(name.trim()))) ||
    undefined
  );
}
