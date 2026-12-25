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
  ImagePlusIcon,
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
import { DOC_IMAGE_PATH, docImageSrc } from "@/lib/docs";
import { deletePhotos, preparePhoto, savePhotos } from "@/lib/photos";
import { toast } from "@/lib/toast";

/**
 * Chữ có định dạng cho tài liệu soạn trên web: lọc HTML, khung xem và khung soạn thảo.
 *
 * Nội dung lưu dưới dạng HTML nhưng chỉ gồm một số thẻ định dạng (xem `sanitizeHtml`). Mọi HTML đều
 * đi qua bộ lọc trước khi lưu và trước khi hiện, nên nội dung dán từ Word, web hay một bản sao lưu lạ
 * không mang được mã chạy vào trang.
 *
 * Ảnh chèn vào tài liệu nằm trong kho ảnh của máy chủ; nội dung chỉ giữ thẻ <img> trỏ tới ảnh đó. Ảnh trỏ đi
 * nơi khác (dán từ web, từ Word) bị bộ lọc bỏ: tài liệu không tải gì từ ngoài ứng dụng.
 */

/** Thẻ bị bỏ cùng toàn bộ nội dung bên trong. */
const DROP = new Set(
  "SCRIPT STYLE IFRAME OBJECT EMBED LINK META HEAD TITLE NOSCRIPT TEMPLATE SVG MATH FORM INPUT BUTTON SELECT TEXTAREA PICTURE VIDEO AUDIO CANVAS".split(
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
/** Cỡ ảnh chọn được trong khung soạn: nhỏ, vừa; không ghi gì là rộng hết cỡ. */
const IMAGE_SIZES = ["s", "m"];

/** Ảnh chỉ được giữ khi trỏ vào kho ảnh của chính ứng dụng; ghi lại đường dẫn theo đúng một dạng. */
function cleanImage(node: Element, doc: Document) {
  let id: string | undefined;
  try {
    const url = new URL(node.getAttribute("src") ?? "", location.origin);
    if (url.origin === location.origin) id = DOC_IMAGE_PATH.exec(url.pathname)?.[1];
  } catch {
    // Địa chỉ hỏng: bỏ ảnh.
  }
  if (!id) return null;
  const img = doc.createElement("img");
  img.setAttribute("src", docImageSrc(id));
  img.setAttribute("alt", (node.getAttribute("alt") ?? "").slice(0, 200));
  const size = node.getAttribute("data-size") ?? "";
  if (IMAGE_SIZES.includes(size)) img.setAttribute("data-size", size);
  // Ảnh đứng riêng một dòng: bấm canh giữa hay canh phải khi đang chọn ảnh thì trình duyệt ghi lên chính thẻ ảnh.
  const align = (node as HTMLElement).style.textAlign;
  if (align === "center" || align === "right") img.style.textAlign = align;
  return img;
}

function cleanInto(source: Node, out: Node, doc: Document) {
  for (const node of [...source.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.appendChild(doc.createTextNode(node.textContent ?? ""));
      continue;
    }
    if (!(node instanceof HTMLElement)) continue; // ghi chú, thẻ lạ ngoài HTML
    if (DROP.has(node.tagName)) continue;
    if (node.tagName === "IMG") {
      const img = cleanImage(node, doc);
      if (img) out.appendChild(img);
      continue;
    }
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

/** Tài liệu chưa có chữ, ảnh, bảng hay đường kẻ nào. */
export function isEmptyHtml(html: string) {
  if (typeof window === "undefined") return !html.trim();
  const doc = new DOMParser().parseFromString(html, "text/html");
  return !doc.body.textContent?.trim() && !doc.body.querySelector("table,hr,img");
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
  /** Đang chọn một ảnh: cỡ của ảnh đó ("s", "m", "l"); null khi không chọn ảnh nào */
  image: string | null;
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
  image: null,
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

const PICKED = "doc-img-picked";

/**
 * Khung soạn thảo. `initial` chỉ đọc một lần lúc mở (đổi tài liệu thì đổi `key`); mỗi lần sửa gọi
 * `onChange` với HTML thô của khung, bên gọi lọc lại bằng `sanitizeHtml` trước khi lưu.
 * Ảnh chèn vào được tải lên kho ảnh ngay; `onImage` báo mã từng ảnh để bên gọi dọn ảnh không dùng tới.
 */
export function RichEditor({
  initial,
  label,
  onChange,
  onImage,
}: {
  initial: string;
  label: string;
  onChange: (html: string) => void;
  onImage?: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const picked = useRef<HTMLImageElement | null>(null);
  const [marks, setMarks] = useState(NO_MARKS);
  const [linking, setLinking] = useState<string | null>(null);
  /** Số ảnh đang tải lên */
  const [uploading, setUploading] = useState(0);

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

  /** Ảnh đang được chọn: vùng chọn bao đúng một thẻ ảnh trong khung. */
  const pickedImage = () => {
    const sel = window.getSelection();
    if (!sel?.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (range.startContainer !== range.endContainer || range.endOffset - range.startOffset !== 1)
      return null;
    const node = range.startContainer.childNodes[range.startOffset];
    return node instanceof HTMLImageElement && inside(node) ? node : null;
  };

  const refresh = () => {
    if (!inside(window.getSelection()?.anchorNode ?? null)) return;
    const on = (cmd: string) => document.queryCommandState(cmd);
    const image = pickedImage();
    if (picked.current !== image) {
      picked.current?.classList.remove(PICKED);
      image?.classList.add(PICKED);
      picked.current = image;
    }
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
      image: image ? image.dataset.size || "l" : null,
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

  // --- Ảnh: tải lên kho ảnh rồi chèn vào chỗ con trỏ.
  const rememberCaret = () => {
    const sel = window.getSelection();
    saved.current =
      sel?.rangeCount && inside(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  };
  const restoreCaret = () => {
    const el = box.current;
    if (!el) return;
    el.focus();
    let range = saved.current;
    // Chưa đặt con trỏ lần nào, hoặc chỗ đó đã bị xoá: chèn vào cuối tài liệu.
    if (!range || !el.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };
  const insertImages = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    if (images.length < files.length) toast("Chỉ chèn được tệp ảnh.", "error");
    setUploading((n) => n + images.length);
    for (const file of images) {
      try {
        const [id] = await savePhotos([await preparePhoto(file)]);
        // Người dùng đã rời khung soạn (bấm Huỷ, chuyển trang) trong lúc chờ: thôi không chèn, bỏ luôn ảnh đó.
        if (!box.current) return void deletePhotos([id]).catch(() => {});
        onImage?.(id);
        restoreCaret();
        const img = document.createElement("img");
        img.setAttribute("src", docImageSrc(id));
        img.setAttribute("alt", "");
        run("insertHTML", img.outerHTML);
        // Chèn ở cuối một đoạn có chữ thì trình duyệt đặt ảnh ra ngoài mọi đoạn văn, con trỏ đứng trơ trọi sau
        // ảnh và chữ gõ tiếp không thuộc đoạn nào. Bọc ảnh vào một đoạn riêng, con trỏ đứng sau ảnh trong đoạn đó.
        const placed = box.current.querySelector(`img[src="${docImageSrc(id)}"]`);
        if (placed && placed.parentNode === box.current) {
          const p = document.createElement("p");
          placed.replaceWith(p);
          p.appendChild(placed);
          const range = document.createRange();
          range.selectNodeContents(p);
          range.collapse(false);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
          emit();
        }
        rememberCaret();
      } catch {
        toast(
          file.name
            ? `Không chèn được ảnh ${file.name}. Hãy thử lại.`
            : "Không chèn được ảnh. Hãy thử lại.",
          "error",
        );
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  const resizeImage = (size: string) => {
    const img = picked.current;
    if (!img) return;
    if (size === "l") img.removeAttribute("data-size");
    else img.dataset.size = size;
    emit();
  };
  const removeImage = () => {
    const parent = picked.current?.parentElement;
    picked.current?.remove();
    picked.current = null;
    // Đoạn chỉ có mỗi ảnh đó thì thành một dòng trống để gõ tiếp, không để lại đoạn rỗng không đặt được con trỏ.
    if (parent?.tagName === "P" && !parent.childNodes.length)
      parent.appendChild(document.createElement("br"));
    emit();
    setMarks((m) => ({ ...m, image: null }));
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
        className="sticky top-0 z-10 max-md:top-[calc(3.5rem+env(safe-area-inset-top))] flex flex-wrap items-center gap-0.5 rounded-t-xl border-b bg-muted p-1.5"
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
          icon={ImagePlusIcon}
          label="Chèn ảnh"
          onClick={() => {
            rememberCaret();
            filePicker.current?.click();
          }}
        />
        <input
          ref={filePicker}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Chọn ảnh để chèn vào tài liệu"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            // Xoá lựa chọn để lần sau chọn lại đúng tệp đó vẫn chèn được.
            e.target.value = "";
            void insertImages(files);
          }}
        />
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

      {marks.image && (
        <div
          role="toolbar"
          aria-label="Sửa ảnh"
          onMouseDown={(e) => e.preventDefault()}
          className="flex flex-wrap items-center gap-1.5 border-b bg-secondary/50 px-2 py-1.5"
        >
          <span className="mr-1 text-sm font-medium">Ảnh:</span>
          {(
            [
              ["s", "Nhỏ"],
              ["m", "Vừa"],
              ["l", "Lớn"],
            ] as const
          ).map(([size, name]) => (
            <Button
              key={size}
              type="button"
              variant="outline"
              aria-pressed={marks.image === size}
              className={cn(
                tableButton,
                marks.image === size && "border-primary bg-secondary text-secondary-foreground",
              )}
              onClick={() => resizeImage(size)}
            >
              {name}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            className={cn(tableButton, "text-destructive")}
            onClick={removeImage}
          >
            <Trash2Icon />
            Xoá ảnh
          </Button>
        </div>
      )}

      {uploading > 0 && (
        <p role="status" className="border-b bg-secondary/50 px-3 py-1.5 text-sm">
          Đang tải {uploading} ảnh lên…
        </p>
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
        onBlur={() => {
          // Rời khung soạn thì thôi chọn ảnh, để viền chọn không nằm lại trên ảnh.
          picked.current?.classList.remove(PICKED);
          picked.current = null;
          setMarks((m) => (m.image ? { ...m, image: null } : m));
          emit();
        }}
        onPaste={(e) => {
          // Dán từ Word, Google Docs, web: chỉ giữ các định dạng được phép.
          e.preventDefault();
          const html = e.clipboardData.getData("text/html");
          const text = e.clipboardData.getData("text/plain");
          const images = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          // Ảnh chụp màn hình hay ảnh chép từ nơi khác (không kèm chữ): tải lên rồi chèn vào.
          // Word chép chữ kèm một tấm ảnh của đoạn chữ đó, nên có chữ thì lấy chữ.
          if (images.length && !text.trim()) {
            rememberCaret();
            void insertImages(images);
          } else if (html) run("insertHTML", sanitizeHtml(html));
          else run("insertText", text);
        }}
        onDragOver={(e) => {
          if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          const images = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
          if (!images.length) return;
          // Thả tệp ảnh vào khung: chèn vào chỗ thả, không để trình duyệt mở tệp.
          e.preventDefault();
          const at = document.caretRangeFromPoint?.(e.clientX, e.clientY);
          saved.current = at && inside(at.startContainer) ? at : null;
          void insertImages(images);
        }}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          // Đang soạn thì bấm vào liên kết không mở trang.
          if (target.closest("a")) e.preventDefault();
          // Bấm vào ảnh là chọn ảnh đó, để đổi cỡ hoặc xoá.
          if (target instanceof HTMLImageElement) {
            const range = document.createRange();
            range.selectNode(target);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          }
        }}
      />
    </div>
  );
}
