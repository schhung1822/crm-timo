"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "cn";
import { AtSignIcon } from "lucide-react";
import { TextInput } from "@/components/app/bits";
import { usePhone } from "@/components/ui/dialog";
import { findMentions, matchMentions, mentionQuery, type Mentionable } from "@/lib/mentions";

/**
 * Ô ghi chú có nhắc tên: gõ "@" (hoặc bấm nút @) thì hiện danh sách người để chọn, chọn xong chèn "@Tên" vào câu.
 * Ai được nhắc thì nơi dùng tự tìm lại từ câu chữ lúc ghi (`mentionedIds`), nên xoá tên khỏi câu là thôi nhắc.
 */
export function MentionInput({
  value,
  onChange,
  people,
  className,
  ...props
}: Omit<React.ComponentProps<typeof TextInput>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  /** Những người nhắc được; rỗng thì đây là ô nhập thường */
  people: Mentionable[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const phone = usePhone();
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  /** Vị trí dấu "@" mà danh sách đã đóng (vừa chọn xong hoặc bấm Esc), để không mở lại cho cùng dấu đó */
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);

  const asking = focused ? mentionQuery(value, caret) : null;
  const options = asking && asking.start !== closedAt ? matchMentions(people, asking.query) : [];
  const open = options.length > 0;
  const active = Math.min(cursor, options.length - 1);
  const start = asking?.start ?? null;

  /** Đọc lại vị trí con trỏ sau mỗi lần gõ (`typed`), bấm hay di chuyển trong ô. */
  const sync = (el: HTMLInputElement, typed = false) => {
    const at = el.selectionStart ?? el.value.length;
    setCaret(at);
    const now = mentionQuery(el.value, at);
    // Dấu "@" đã đóng không còn là dấu đang gõ (con trỏ đã rời đi, dấu đã xoá, hoặc vừa gõ lại một dấu mới): cho mở lại.
    if (!now || now.start !== closedAt || (typed && now.query === "")) setClosedAt(null);
  };

  const place = (text: string, at: number) => {
    onChange(text);
    setCaret(at);
    setCursor(0);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(at, at);
    });
  };

  const pick = (person: Mentionable) => {
    if (!asking) return;
    const head = `${value.slice(0, asking.start)}@${person.name} `;
    setClosedAt(asking.start);
    place(head + value.slice(caret).replace(/^\s+/, ""), head.length);
  };

  /** Nút @: chèn dấu "@" tại con trỏ để mở danh sách, cho người không quen gõ. */
  const startMention = () => {
    const el = input.current;
    const at = focused && el ? (el.selectionStart ?? value.length) : value.length;
    const head = value.slice(0, at);
    const lead = head && !/\s$/.test(head) ? `${head} @` : `${head}@`;
    setClosedAt(null);
    place(lead + value.slice(at), lead.length);
  };

  // Esc đóng danh sách gợi ý chứ không đóng cả hộp đơn hàng đang mở: chặn phím trước khi hộp thoại nhận được.
  useEffect(() => {
    if (!open || start === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      setClosedAt(start);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, start]);

  return (
    <div className="relative min-w-0 flex-1">
      <TextInput
        {...props}
        ref={input}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${options[active].id}` : undefined}
        className={cn(people.length > 0 && "pr-10", className)}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setCursor(0);
          sync(e.target, true);
        }}
        onSelect={(e) => sync(e.currentTarget)}
        onFocus={(e) => {
          setFocused(true);
          sync(e.currentTarget);
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          // Đang gõ dở một chữ bằng bộ gõ (Telex trên điện thoại) thì phím Enter là của bộ gõ.
          if (!open || e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setCursor((active + step + options.length) % options.length);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            pick(options[active]);
          }
        }}
      />
      {people.length > 0 && (
        <button
          type="button"
          aria-label="Nhắc tên một người"
          title="Nhắc tên một người"
          // Giữ con trỏ trong ô ghi chú khi bấm nút.
          onMouseDown={(e) => e.preventDefault()}
          onClick={startMention}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <AtSignIcon className="size-4.5" />
        </button>
      )}
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Chọn người để nhắc"
          // Điện thoại: bàn phím che nửa dưới màn hình nên danh sách mở lên phía trên ô.
          className={cn(
            "absolute inset-x-0 z-50 max-h-60 overflow-y-auto rounded-xl border bg-popover p-1 shadow-lg",
            phone ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
        >
          {options.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${p.id}`}
              role="option"
              aria-selected={i === active}
              // Bấm vào một người không được làm ô ghi chú mất con trỏ.
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setCursor(i)}
              onClick={() => pick(p)}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col justify-center rounded-lg px-2.5 py-1.5",
                i === active && "bg-accent",
              )}
            >
              <span className="truncate font-medium">{p.name}</span>
              <span className="truncate text-xs text-muted-foreground">{p.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Câu ghi chú với tên những người được nhắc tô nổi. `people` là những người được nhắc trong ghi chú này;
 * tên của chính người đang xem (`me`) được tô màu khác để dễ thấy việc gọi mình.
 */
export function MentionText({
  text,
  people,
  me,
}: {
  text: string;
  people: { id: number; name: string }[];
  me?: number | null;
}) {
  const spans = findMentions(text, people);
  if (!spans.length) return text;
  const parts: React.ReactNode[] = [];
  let at = 0;
  spans.forEach((m, i) => {
    if (m.start > at) parts.push(text.slice(at, m.start));
    parts.push(
      <span
        key={i}
        className={cn(
          "rounded box-decoration-clone px-0.5 font-medium",
          me != null && m.ids.includes(me) ? "bg-warning-soft text-warning" : "bg-primary/10 text-primary",
        )}
      >
        {text.slice(m.start, m.end)}
      </span>,
    );
    at = m.end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}
