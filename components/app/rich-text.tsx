"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  PilcrowIcon,
  QuoteIcon,
  Redo2Icon,
  RemoveFormattingIcon,
  StrikethroughIcon,
  TableIcon,
  Trash2Icon,
  UnderlineIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";
import { TextInput } from "@/components/app/bits";
import { Button } from "@/components/ui/button";

/**
 * Chữ có định dạng cho tài liệu soạn trên web: lọc HTML, khung xem và khung soạn thảo.
 *
 * Nội dung lưu dưới dạng HTML nhưng chỉ gồm một số thẻ định dạng (xem `sanitizeHtml`). Mọi HTML đều
 * đi qua bộ lọc trước khi lưu và trước khi hiện, nên nội dung dán từ Word, web hay một bản sao lưu lạ
 * không mang được mã chạy vào trang.
 */

/** Thẻ bị bỏ cùng toàn bộ nội dung bên trong. */
const DROP = new Set(
  "SCRIPT STYLE IFRAME OBJECT EMBED LINK META HEAD TITLE NOSCRIPT TEMPLATE SVG MATH FORM INPUT BUTTON SELECT TEXTAREA IMG PICTURE VIDEO AUDIO CANVAS".split(
    " ",
  ),
);
/** Thẻ được giữ; thẻ ở vế trái đổi thành thẻ ở vế phải. Thẻ không có ở đây thì bỏ vỏ, giữ chữ bên trong. */
const KEEP: Record<string, string> = {
  P: "p",
  H1: "h2",
  H2: "h2",
  H3: "h3",
  H4: "h3",
  H5: "h3",
  H6: "h3",
  UL: "ul",
  OL: "ol",
  LI: "li",
  BLOCKQUOTE: "blockquote",
  HR: "hr",
  BR: "br",
  STRONG: "strong",
  B: "strong",
  EM: "em",
  I: "em",
  U: "u",
  S: "s",
  STRIKE: "s",
  DEL: "s",
  A: "a",
  TABLE: "table",
  THEAD: "thead",
  TBODY: "tbody",
  TR: "tr",
  TH: "th",
  TD: "td",
};
const ALIGNABLE = new Set(["p", "h2", "h3", "li", "th", "td"]);
const ALIGN = /^(left|center|right|justify)$/;
const BLOCKS = "P,H1,H2,H3,H4,H5,H6,UL,OL,LI,BLOCKQUOTE,TABLE,DIV,HR";

function cleanInto(source: Node, out: Node, doc: Document) {
  for (const node of [...source.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.appendChild(doc.createTextNode(node.textContent ?? ""));
      continue;
    }
    if (!(node instanceof HTMLElement)) continue; // ghi chú, thẻ lạ ngoài HTML
    if (DROP.has(node.tagName)) continue;
    const style = node.style;
    let tag: string | undefined = KEEP[node.tagName];
    // Google Docs bọc cả đoạn dán trong <b style="font-weight:normal">: không phải chữ đậm.
    if (tag === "strong" && /^(normal|400)$/.test(style.fontWeight)) tag = undefined;
    // Dòng tạo bằng <div> (một số trình duyệt, Word): coi như một đoạn văn nếu bên trong chỉ có chữ.
    if (node.tagName === "DIV" && !node.querySelector(BLOCKS)) tag = "p";
    if (!tag) {
      // <span> mang định dạng bằng style (Google Docs, Word): đổi sang thẻ tương ứng.
      let target: Node = out;
      const wrap = (name: string) => {
        target = target.appendChild(doc.createElement(name));
      };
      if (node.tagName === "SPAN" || node.tagName === "FONT") {
        if (/^(bold|[6-9]00)$/.test(style.fontWeight)) wrap("strong");
        if (style.fontStyle === "italic") wrap("em");
        if (/underline/.test(style.textDecoration || style.textDecorationLine)) wrap("u");
      }
      cleanInto(node, target, doc);
      continue;
    }
    const el = doc.createElement(tag);
    if (tag === "a") {
      const href = node.getAttribute("href")?.trim() ?? "";
      if (!/^(https?:|mailto:|tel:)/i.test(href)) {
        cleanInto(node, out, doc);
        continue;
      }
      el.setAttribute("href", href);
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
    if (tag === "td" || tag === "th")
      for (const name of ["colspan", "rowspan"]) {
        const n = Number(node.getAttribute(name));
        if (Number.isInteger(n) && n > 1 && n <= 50) el.setAttribute(name, String(n));
      }
    const align = style.textAlign || node.getAttribute("align")?.toLowerCase() || "";
    if (ALIGNABLE.has(tag) && ALIGN.test(align) && align !== "left") el.style.textAlign = align;
    if (tag !== "br" && tag !== "hr") cleanInto(node, el, doc);
    out.appendChild(el);
  }
}

/** Chỉ giữ các thẻ định dạng được phép. Chạy trong trình duyệt; trên máy chủ trả về chuỗi rỗng. */
export function sanitizeHtml(html: string): string {
  if (typeof window === "undefined" || !html) return "";
  const source = new DOMParser().parseFromString(html, "text/html");
  const doc = document.implementation.createHTMLDocument("");
  cleanInto(source.body, doc.body, doc);
  return doc.body.innerHTML;
}

/** Tài liệu chưa có chữ, bảng hay đường kẻ nào. */
export function isEmptyHtml(html: string) {
  if (typeof window === "undefined") return !html.trim();
  const doc = new DOMParser().parseFromString(html, "text/html");
  return !doc.body.textContent?.trim() && !doc.body.querySelector("table,hr");
}

/** Trang HTML đầy đủ của một tài liệu, để tải về (Word mở được) hoặc gửi đi. */
export function htmlPage(title: string, body: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Arial,sans-serif;font-size:12pt;line-height:1.5;max-width:720px;margin:24px auto;padding:0 16px}h1{font-size:18pt}h2{font-size:14pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 8px;text-align:left;vertical-align:top}th{background:#eee}blockquote{border-left:3px solid #999;margin-left:0;padding-left:12px;color:#444}</style></head><body><h1>${esc(title)}</h1>${sanitizeHtml(body)}</body></html>`;
}

/** Hiện nội dung tài liệu (đã lọc). */
export function RichText({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => sanitizeHtml(html), [html]);
  return <div className={cn("doc-body", className)} dangerouslySetInnerHTML={{ __html: clean }} />;
}

// ---------------------------------------------------------------------------
// Soạn thảo
// ---------------------------------------------------------------------------

type Marks = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  ul: boolean;
  ol: boolean;
  block: string;
  align: string;
  link: boolean;
  table: boolean;
};
const NO_MARKS: Marks = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  ul: false,
  ol: false,
  block: "p",
  align: "left",
  link: false,
  table: false,
};

function Tool({
  icon: Icon,
  label,
  active,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      className={cn("size-9 shrink-0", active && "bg-secondary text-secondary-foreground")}
      onClick={onClick}
    >
      <Icon />
    </Button>
  );
}

const Gap = () => <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />;

/**
 * Khung soạn thảo. `initial` chỉ đọc một lần lúc mở (đổi tài liệu thì đổi `key`); mỗi lần sửa gọi
 * `onChange` với HTML thô của khung, bên gọi lọc lại bằng `sanitizeHtml` trước khi lưu.
 */
export function RichEditor({
  initial,
  label,
  onChange,
}: {
  initial: string;
  label: string;
  onChange: (html: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const [marks, setMarks] = useState(NO_MARKS);
  const [linking, setLinking] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (box.current) box.current.innerHTML = sanitizeHtml(initial) || "<p><br></p>";
    // Chỉ nạp một lần lúc mở: về sau khung tự giữ nội dung đang gõ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inside = (node: Node | null) => !!node && !!box.current?.contains(node);
  /** Thẻ gần nhất bao quanh con trỏ, trong phạm vi khung soạn. */
  const closest = (selector: string) => {
    const node = window.getSelection()?.anchorNode ?? null;
    if (!inside(node)) return null;
    const el = node instanceof Element ? node : node!.parentElement;
    const hit = el?.closest(selector) ?? null;
    return hit && inside(hit) ? (hit as HTMLElement) : null;
  };

  const refresh = () => {
    if (!inside(window.getSelection()?.anchorNode ?? null)) return;
    const on = (cmd: string) => document.queryCommandState(cmd);
    setMarks({
      bold: on("bold"),
      italic: on("italic"),
      underline: on("underline"),
      strike: on("strikeThrough"),
      ul: on("insertUnorderedList"),
      ol: on("insertOrderedList"),
      block: closest("h2,h3,blockquote")?.tagName.toLowerCase() ?? "p",
      align: on("justifyCenter") ? "center" : on("justifyRight") ? "right" : "left",
      link: !!closest("a"),
      table: !!closest("table"),
    });
  };
  useEffect(() => {
    document.addEventListener("selectionchange", refresh);
    return () => document.removeEventListener("selectionchange", refresh);
    // `refresh` chỉ đọc ref và vùng chọn hiện tại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => {
    if (box.current) onChange(box.current.innerHTML);
    refresh();
  };
  const run = (cmd: string, value?: string) => {
    box.current?.focus();
    // Xuống dòng tạo đoạn <p>, chữ đậm nghiêng ra thẻ thay vì style.
    document.execCommand("defaultParagraphSeparator", false, "p");
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(cmd, false, value);
    emit();
  };
  const block = (tag: string) => run("formatBlock", marks.block === tag ? "<p>" : `<${tag}>`);

  // --- Liên kết: giữ vùng chọn trong lúc người dùng gõ địa chỉ ở ô bên dưới thanh công cụ.
  const openLink = () => {
    const sel = window.getSelection();
    if (!sel?.rangeCount || !inside(sel.anchorNode)) return;
    saved.current = sel.getRangeAt(0).cloneRange();
    setLinking(closest("a")?.getAttribute("href") ?? "https://");
  };
  const applyLink = (href: string | null) => {
    const range = saved.current;
    setLinking(null);
    if (!range) return;
    box.current?.focus();
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    if (!href) return run("unlink");
    const url = /^(https?:|mailto:|tel:)/i.test(href) ? href : `https://${href}`;
    // Chưa bôi chữ nào thì chèn luôn địa chỉ làm chữ của liên kết.
    if (range.collapsed && !closest("a")) {
      const a = document.createElement("a");
      a.href = url;
      a.textContent = url;
      run("insertHTML", a.outerHTML);
    } else run("createLink", url);
  };

  // --- Bảng
  const insertTable = () => {
    const row = (cell: string) => `<tr>${`<${cell}><br></${cell}>`.repeat(3)}</tr>`;
    run(
      "insertHTML",
      `<table><thead>${row("th")}</thead><tbody>${row("td")}${row("td")}</tbody></table><p><br></p>`,
    );
  };
  const tableEdit = (edit: (cell: HTMLTableCellElement, table: HTMLTableElement) => void) => {
    const cell = closest("td,th") as HTMLTableCellElement | null;
    const table = closest("table") as HTMLTableElement | null;
    if (!cell || !table) return;
    edit(cell, table);
    emit();
  };
  const addRow = () =>
    tableEdit((cell) => {
      const from = cell.parentElement as HTMLTableRowElement;
      const row = document.createElement("tr");
      for (let i = 0; i < from.cells.length; i++)
        row.appendChild(document.createElement("td")).innerHTML = "<br>";
      // Thêm dưới dòng tiêu đề thì dòng mới thuộc phần thân bảng.
      const body = from.closest("thead") ? from.closest("table")!.tBodies[0] : null;
      if (body) body.prepend(row);
      else from.after(row);
    });
  const addColumn = () =>
    tableEdit((cell, table) => {
      const at = cell.cellIndex;
      for (const r of table.rows) {
        const next = document.createElement(r.closest("thead") ? "th" : "td");
        next.innerHTML = "<br>";
        (r.cells[at] ?? r.lastElementChild)?.after(next);
      }
    });
  const removeRow = () =>
    tableEdit((cell, table) => {
      if (table.rows.length <= 1) table.remove();
      else cell.parentElement?.remove();
    });
  const removeColumn = () =>
    tableEdit((cell, table) => {
      const at = cell.cellIndex;
      if (table.rows[0].cells.length <= 1) return table.remove();
      for (const r of table.rows) r.cells[at]?.remove();
    });
  const removeTable = () => tableEdit((_, table) => table.remove());

  const tableButton = "h-8 shrink-0 px-2.5 text-sm";

  return (
    <div className="rounded-xl border bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
      <div
        role="toolbar"
        aria-label="Định dạng chữ"
        // Bấm nút không được lấy mất tiêu điểm, nếu không vùng đang bôi sẽ mất.
        onMouseDown={(e) => e.preventDefault()}
        // Thanh công cụ bám đầu màn hình khi tài liệu dài, nên khung ngoài không được cắt phần tràn.
        className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-xl border-b bg-muted p-1.5"
      >
        <Tool icon={Undo2Icon} label="Hoàn tác" onClick={() => run("undo")} />
        <Tool icon={Redo2Icon} label="Làm lại" onClick={() => run("redo")} />
        <Gap />
        <Tool
          icon={Heading2Icon}
          label="Tiêu đề lớn"
          active={marks.block === "h2"}
          onClick={() => block("h2")}
        />
        <Tool
          icon={Heading3Icon}
          label="Tiêu đề nhỏ"
          active={marks.block === "h3"}
          onClick={() => block("h3")}
        />
        <Tool
          icon={PilcrowIcon}
          label="Đoạn văn thường"
          active={marks.block === "p"}
          onClick={() => run("formatBlock", "<p>")}
        />
        <Tool
          icon={QuoteIcon}
          label="Ghi chú, trích dẫn"
          active={marks.block === "blockquote"}
          onClick={() => block("blockquote")}
        />
        <Gap />
        <Tool
          icon={BoldIcon}
          label="Chữ đậm (Ctrl+B)"
          active={marks.bold}
          onClick={() => run("bold")}
        />
        <Tool
          icon={ItalicIcon}
          label="Chữ nghiêng (Ctrl+I)"
          active={marks.italic}
          onClick={() => run("italic")}
        />
        <Tool
          icon={UnderlineIcon}
          label="Gạch chân (Ctrl+U)"
          active={marks.underline}
          onClick={() => run("underline")}
        />
        <Tool
          icon={StrikethroughIcon}
          label="Gạch ngang"
          active={marks.strike}
          onClick={() => run("strikeThrough")}
        />
        <Gap />
        <Tool
          icon={ListIcon}
          label="Danh sách chấm đầu dòng"
          active={marks.ul}
          onClick={() => run("insertUnorderedList")}
        />
        <Tool
          icon={ListOrderedIcon}
          label="Danh sách đánh số"
          active={marks.ol}
          onClick={() => run("insertOrderedList")}
        />
        <Gap />
        <Tool
          icon={AlignLeftIcon}
          label="Canh trái"
          active={marks.align === "left"}
          onClick={() => run("justifyLeft")}
        />
        <Tool
          icon={AlignCenterIcon}
          label="Canh giữa"
          active={marks.align === "center"}
          onClick={() => run("justifyCenter")}
        />
        <Tool
          icon={AlignRightIcon}
          label="Canh phải"
          active={marks.align === "right"}
          onClick={() => run("justifyRight")}
        />
        <Gap />
        <Tool icon={LinkIcon} label="Gắn liên kết" active={marks.link} onClick={openLink} />
        <Tool icon={TableIcon} label="Chèn bảng" disabled={marks.table} onClick={insertTable} />
        <Tool
          icon={RemoveFormattingIcon}
          label="Xoá định dạng"
          onClick={() => run("removeFormat")}
        />
      </div>

      {marks.table && (
        <div
          role="toolbar"
          aria-label="Sửa bảng"
          onMouseDown={(e) => e.preventDefault()}
          className="flex flex-wrap items-center gap-1.5 border-b bg-secondary/50 px-2 py-1.5"
        >
          <span className="mr-1 text-sm font-medium">Bảng:</span>
          <Button type="button" variant="outline" className={tableButton} onClick={addRow}>
            Thêm dòng
          </Button>
          <Button type="button" variant="outline" className={tableButton} onClick={addColumn}>
            Thêm cột
          </Button>
          <Button type="button" variant="outline" className={tableButton} onClick={removeRow}>
            Xoá dòng
          </Button>
          <Button type="button" variant="outline" className={tableButton} onClick={removeColumn}>
            Xoá cột
          </Button>
          <Button
            type="button"
            variant="outline"
            className={cn(tableButton, "text-destructive")}
            onClick={removeTable}
          >
            <Trash2Icon />
            Xoá bảng
          </Button>
        </div>
      )}

      {linking !== null && (
        // Không dùng <form>: khung soạn thường nằm trong form của trang, mà form không lồng nhau được.
        <div className="flex flex-wrap items-center gap-2 border-b bg-secondary/50 px-2 py-1.5">
          <TextInput
            aria-label="Địa chỉ liên kết"
            autoFocus
            placeholder="https://"
            className="h-9 min-w-40 flex-1"
            value={linking}
            onChange={(e) => setLinking(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                // Enter gắn liên kết, không lưu cả trang.
                e.preventDefault();
                applyLink(linking.trim());
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setLinking(null);
              }
            }}
          />
          <Button type="button" className="h-9" onClick={() => applyLink(linking.trim())}>
            Gắn
          </Button>
          {marks.link && (
            <Button type="button" variant="outline" className="h-9" onClick={() => applyLink(null)}>
              Gỡ liên kết
            </Button>
          )}
          <Button type="button" variant="ghost" className="h-9" onClick={() => setLinking(null)}>
            Huỷ
          </Button>
        </div>
      )}

      <div
        ref={box}
        role="textbox"
        aria-multiline
        aria-label={label}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        className="doc-body min-h-96 px-5 py-5 outline-none md:px-10 md:py-8"
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          // Dán từ Word, Google Docs, web: chỉ giữ các định dạng được phép.
          e.preventDefault();
          const html = e.clipboardData.getData("text/html");
          if (html) run("insertHTML", sanitizeHtml(html));
          else run("insertText", e.clipboardData.getData("text/plain"));
        }}
        onClick={(e) => {
          // Đang soạn thì bấm vào liên kết không mở trang.
          if ((e.target as HTMLElement).closest("a")) e.preventDefault();
        }}
      />
    </div>
  );
}
