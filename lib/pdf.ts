"use client";

/**
 * Tạo tệp PDF ngay trên trình duyệt để tải về và gửi qua Zalo: tài liệu soạn trên web và Bảng thông
 * tin vải. Chữ trong tệp là chữ thật (bôi, chép, tìm được), phông nhúng là IBM Plex Sans như giao diện.
 *
 * Tệp này kéo theo thư viện pdfmake khá nặng, nên nơi dùng nạp nó bằng `import()` lúc cần dựng tệp
 * (xem `usePdfFile` trong components/app/pdf-actions.tsx), không import thẳng ở đầu trang.
 */
import pdfMake from "pdfmake/build/pdfmake";
import mark from "@/public/img/logo/timo-mark-red.png";
import { colorCode, findColor, GRAY } from "./colors";
import { date, num, today, toISODate } from "./format";
import { asJpeg } from "./photos";
import { headerLines } from "./slip-image";
import type { Data, Doc, Product } from "./types";

const FONT = "Plex";
let fontsReady = false;

/** Khai báo phông cho pdfmake, một lần, ngay trước khi dựng tệp đầu tiên. */
function engine() {
  if (fontsReady) return pdfMake;
  // Trình đóng gói đổi `new URL(tệp, import.meta.url)` thành đường dẫn tính từ gốc trang, trong khi
  // pdfmake chỉ tải địa chỉ bắt đầu bằng http(s): ghép thêm tên miền của trang.
  const full = (file: URL) => new URL(file.href, location.origin).href;
  pdfMake.setFonts({
    [FONT]: {
      normal: full(new URL("./fonts/IBMPlexSans-Regular.woff", import.meta.url)),
      bold: full(new URL("./fonts/IBMPlexSans-Bold.woff", import.meta.url)),
      italics: full(new URL("./fonts/IBMPlexSans-Italic.woff", import.meta.url)),
      bolditalics: full(new URL("./fonts/IBMPlexSans-BoldItalic.woff", import.meta.url)),
    },
  });
  // Phông chỉ tải một lần rồi giữ lại cho các tệp sau; thư viện không được tải gì ngoài trang này.
  pdfMake.setUrlResourceCaching(true);
  pdfMake.setUrlAccessPolicy((url) => new URL(url).origin === location.origin);
  fontsReady = true;
  return pdfMake;
}

export type PdfFile = {
  blob: Blob;
  /** Ký tự phông chữ không có nên không vào được tệp (chữ Hán, biểu tượng cảm xúc…) */
  skipped: string[];
};

/** Một phần tử của trang theo cách viết của pdfmake: đoạn chữ, danh sách, bảng, hình vẽ… */
type Part = { [key: string]: unknown };

const INK = "#111111";
const MUTED = "#5f6580";
const PRIMARY = "#33367b";
const NAVY = "#162351";
const GOLD = "#d4af37";
const LINE = "#b9bfd6";
const SOFT = "#dcdfeb";
const FILL = "#eef0f7";

/** Khổ A4 tính bằng point; lề 16 mm như bản in tài liệu. */
const MARGIN = 45;
const WIDTH = 595.28 - MARGIN * 2;

const top = (gap: number) => [0, gap, 0, 0];
const rule = (width: number, margin: number[], color = SOFT, weight = 0.7): Part => ({
  canvas: [{ type: "line", x1: 0, y1: 0, x2: width, y2: 0, lineWidth: weight, lineColor: color }],
  margin,
});

// ---------------------------------------------------------------------------
// Ký tự
// ---------------------------------------------------------------------------

/**
 * Ký tự có đủ ở cả bốn kiểu chữ của phông nhúng, viết gọn theo từng khoảng mã (hệ 16). Lấy từ bảng
 * cmap của các tệp trong lib/fonts; đổi phông thì phải lập lại.
 */
const GLYPHS =
  "20-7e a0-17f 18f 192 1a0-1a1 1af-1b0 1cd-1dc 1fa-1ff 218-21b 237 259 2bb-2bc 2c6-2c7 2d8-2dd " +
  "300-304 306-30c 312 315 31b 323 326-328 32d-32e 331 37e 384-38a 38c 38e-3a1 3a3-3ce 400-45f " +
  "462-463 46a-46b 472-475 490-4c2 4cf-4d9 4dc-4e9 4ee-4f9 524-525 e3f 1e0c-1e0d 1e12-1e13 " +
  "1e24-1e25 1e36-1e37 1e3c-1e3d 1e40-1e47 1e4a-1e4b 1e62-1e63 1e6c-1e6d 1e70-1e71 1e80-1e85 " +
  "1e92-1e93 1e9e 1ea0-1ef9 2000-200d 2010-2016 2018-201a 201c-201e 2020-2022 2026 2028-2029 " +
  "202f-2030 2032-2033 2039-203a 203c-203e 2042 2044 2047-2049 2051 2053 2056 2058-205b 205d-205e " +
  "2070 2074-2079 2080-2089 20a1 20a4 20a6 20a8-20ae 20b1-20b2 20b4-20b5 20b8-20ba 20bc-20c1 " +
  "20c3-20c4 2113 2116 2122 2126 212e 2150-2151 2153-215e 2190-2199 21a9-21aa 21b0-21b3 21b6-21b7 " +
  "21ba-21bb 21c4 21c6 2202 2206 220f 2211-2212 2215 2219-221a 221e 222b 2236 2248 2260 2264-2265 " +
  "25ca 2713 274c 2b0e-2b11 2e3a-2e3b fb01-fb02";

let glyphs: Set<number> | null = null;
function hasGlyph(code: number) {
  if (!glyphs) {
    glyphs = new Set();
    for (const part of GLYPHS.split(" ")) {
      const [from, to = from] = part.split("-").map((hex) => parseInt(hex, 16));
      for (let c = from; c <= to; c++) glyphs.add(c);
    }
  }
  return glyphs.has(code);
}

/** Ký hiệu hay gặp mà phông không có: đổi sang ký hiệu gần nghĩa mà phông có. */
const SWAP = new Map<string, string>();
for (const [to, from] of [
  ["✓", "✔✅☑🗸"],
  ["×", "✗✘✖✕❎"],
  ["→", "⇒➔➜➝➞➡➤⟶►▶▸"],
  ["←", "⇐⬅◄◀◂"],
  ["↑", "⬆"],
  ["↓", "⬇"],
  ["↔", "⇔"],
  ["•", "●■▪◆◾◼⬤♦🔹🔸"],
  ["◊", "○□▫◇◦"],
  ["*", "★☆⭐"],
  ["[ ]", "☐"],
])
  for (const ch of from) SWAP.set(ch, to);

/** Ký tự không in ra gì (dấu chọn kiểu biểu tượng, màu da…): bỏ mà không cần báo. */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u20e3\ufe00-\ufe0f\ufeff\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}]/u;

/**
 * Bộ lọc chữ của một tệp. Ký tự phông không có thì đổi sang ký hiệu gần nghĩa, không đổi được thì bỏ
 * và ghi lại vào `skipped` để báo cho người dùng, thay vì in ra ô vuông trống.
 */
function cleaner() {
  const skipped = new Set<string>();
  const clean = (text: string) => {
    let out = "";
    // Chữ có dấu gõ kiểu tổ hợp (chữ cái + dấu rời) gộp lại thành một ký tự dựng sẵn.
    for (const ch of text.normalize("NFC")) {
      if (ch === "\n" || hasGlyph(ch.codePointAt(0)!)) out += ch;
      else if (ch === "\t") out += " ";
      else if (SWAP.has(ch)) out += SWAP.get(ch);
      else if (!UNSEEN.test(ch)) skipped.add(ch);
    }
    return out;
  };
  return { clean, skipped };
}
type Pen = ReturnType<typeof cleaner>;

// ---------------------------------------------------------------------------
// Khung trang
// ---------------------------------------------------------------------------

/** Trang A4 đứng, cuối trang ghi tên cơ sở, tên tệp và số trang. */
function pages(title: string, shop: string, content: Part[], more: Part = {}): Part {
  const label = [shop, title].filter(Boolean).join(" · ");
  return {
    pageSize: "A4",
    pageMargins: [MARGIN, MARGIN, MARGIN, 56],
    language: "vi",
    info: { title, author: shop, creator: "CRM TIMO" },
    defaultStyle: { font: FONT, fontSize: 11, lineHeight: 1.25, color: INK },
    footer: (page: number, count: number): Part => ({
      margin: [MARGIN, 20, MARGIN, 0],
      fontSize: 8.5,
      color: MUTED,
      columnGap: 16,
      columns: [
        { text: label.length > 90 ? `${label.slice(0, 89)}…` : label, width: "*" },
        { text: count > 1 ? `Trang ${page}/${count}` : "", width: "auto" },
      ],
    }),
    content,
    ...more,
  };
}

async function render(definition: Part, pen: Pen): Promise<PdfFile> {
  const blob = await engine().createPdf(definition).getBlob();
  return { blob, skipped: [...pen.skipped] };
}

// ---------------------------------------------------------------------------
// Tài liệu soạn trên web: HTML đã lọc → các phần tử của trang
// ---------------------------------------------------------------------------

type Run = {
  text: string;
  bold?: boolean;
  italics?: boolean;
  decoration?: string[];
  link?: string;
  color?: string;
};
type Marks = Omit<Run, "text">;
/** Một ảnh nằm giữa dòng chữ: khi ghép đoạn thì tách ra thành phần tử riêng. */
type Pic = { img: Element };
type Words = (Run | "\n")[];
type Runs = (Run | "\n" | Pic)[];
/** Ảnh đã đọc sẵn: nội dung để nhúng vào tệp và kích thước gốc tính bằng điểm ảnh. */
type Loaded = { data: string; width: number; height: number };
type Ctx = {
  pen: Pen;
  /** Bề ngang còn lại của khung đang chứa, để chia cột bảng */
  width: number;
  /** Các đoạn trống (chỉ có dấu xuống dòng), để cắt bỏ ở đầu và cuối tài liệu */
  blank: WeakSet<Part>;
  /** Ảnh chèn trong tài liệu, theo địa chỉ ghi trong thẻ <img>; ảnh không đọc được thì không có ở đây */
  images: Map<string, Loaded>;
};

const isPic = (run: Runs[number]): run is Pic => typeof run === "object" && "img" in run;

const BLOCKS = new Set(["P", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "HR", "TABLE"]);
/** Thẻ của bảng nằm lạc ngoài bảng: bỏ vỏ, giữ nội dung. */
const SHELLS = new Set(["THEAD", "TBODY", "TR", "TH", "TD"]);

const decorated = (marks: Marks, line: string): Marks => ({
  ...marks,
  decoration: [...new Set([...(marks.decoration ?? []), line])],
});

/** Gom chữ của một nút và các nút con thành từng mẩu, mỗi mẩu kèm định dạng (đậm, nghiêng, liên kết…). */
function inline(node: ChildNode, marks: Marks, out: Runs, pen: Pen) {
  if (node.nodeType === Node.TEXT_NODE) {
    out.push({ ...marks, text: pen.clean(node.textContent ?? "") });
    return;
  }
  if (!(node instanceof Element)) return;
  let next = marks;
  switch (node.tagName) {
    case "BR":
      out.push("\n");
      return;
    case "IMG":
      out.push({ img: node });
      return;
    case "STRONG":
      next = { ...marks, bold: true };
      break;
    case "EM":
      next = { ...marks, italics: true };
      break;
    case "U":
      next = decorated(marks, "underline");
      break;
    case "S":
      next = decorated(marks, "lineThrough");
      break;
    case "A": {
      const href = node.getAttribute("href") ?? "";
      if (/^(https?:|mailto:|tel:)/i.test(href))
        next = { ...decorated(marks, "underline"), link: href, color: PRIMARY };
      break;
    }
    default:
      // Khối nằm lạc trong dòng chữ: ít nhất cũng xuống dòng.
      if (BLOCKS.has(node.tagName) && out.length) out.push("\n");
  }
  for (const child of node.childNodes) inline(child, next, out, pen);
}

/** Ghép các mẩu chữ thành một đoạn, gộp khoảng trắng như trình duyệt. Đoạn không có chữ thì trả về null. */
function join(runs: Words): (Run | string)[] | null {
  const out: (Run | string)[] = [];
  let breaks = 0;
  /** Đang ở đầu dòng hoặc ngay sau một dấu cách: bỏ dấu cách đứng đầu mẩu kế tiếp */
  let spaced = true;
  const trimEnd = () => {
    const last = out.at(-1);
    if (typeof last !== "object") return;
    last.text = last.text.replace(/ $/, "");
    if (!last.text) out.pop();
  };
  for (const run of runs) {
    if (run === "\n") {
      trimEnd();
      breaks++;
      spaced = true;
      continue;
    }
    let text = run.text.replace(/[ \t\n\r\f]+/g, " ");
    if (spaced) text = text.replace(/^ /, "");
    if (!text) continue;
    // Dấu xuống dòng ở cuối đoạn không tạo thêm dòng trống, nên chỉ ghi khi phía sau còn chữ.
    if (breaks) out.push("\n".repeat(breaks));
    breaks = 0;
    out.push({ ...run, text });
    spaced = text.endsWith(" ");
  }
  trimEnd();
  return out.length ? out : null;
}

const runsOf = (el: Element, ctx: Ctx) => {
  const runs: Runs = [];
  for (const child of el.childNodes) inline(child, {}, runs, ctx.pen);
  return runs;
};

/** Bề ngang ảnh trên giấy ứng với cỡ chọn trong khung soạn (nhỏ 14rem, vừa 26rem), tính bằng point. */
const IMAGE_WIDTH: Record<string, number> = { s: 168, m: 312 };
/** Ảnh cao nhất được in, để luôn nằm gọn trong một trang. */
const IMAGE_HEIGHT = 640;

/** Ảnh chèn trong tài liệu: không rộng hơn khung chứa, không phóng to quá kích thước gốc. */
function picture(el: Element, ctx: Ctx, style: Part): Part[] {
  const pic = ctx.images.get(el.getAttribute("src") ?? "");
  if (!pic) return [];
  const limit = IMAGE_WIDTH[el.getAttribute("data-size") ?? ""] ?? Infinity;
  // 1 điểm ảnh trên màn hình là 0,75 point trên giấy.
  let width = Math.min(pic.width * 0.75, limit, ctx.width);
  let height = (width * pic.height) / pic.width;
  if (height > IMAGE_HEIGHT) {
    width *= IMAGE_HEIGHT / height;
    height = IMAGE_HEIGHT;
  }
  // Ảnh có canh lề riêng (ghi trên chính thẻ ảnh) thì theo đó, không thì theo đoạn chứa nó.
  return [{ image: pic.data, width, height, margin: top(8), ...style, ...aligned(el) }];
}

/** Một dòng chữ có thể lẫn ảnh: chữ gom thành đoạn, mỗi ảnh là một phần tử riêng nằm giữa các đoạn. */
function flow(runs: Runs, ctx: Ctx, style: Part = {}): Part[] {
  const out: Part[] = [];
  let words: Words = [];
  const flush = () => {
    const text = join(words);
    words = [];
    if (text) out.push({ text, margin: top(8), ...style });
  };
  for (const run of runs) {
    if (isPic(run)) {
      flush();
      out.push(...picture(run.img, ctx, style));
    } else words.push(run);
  }
  flush();
  return out;
}

const aligned = (el: Element): Part => {
  const align = (el as HTMLElement).style.textAlign;
  return align === "center" || align === "right" || align === "justify" ? { alignment: align } : {};
};

/** Phần tử đầu của một khung không cần khoảng cách phía trên. */
function tight(parts: Part[]) {
  if (parts.length) (parts[0].margin as number[])[1] = 0;
  return parts;
}

/** Nội dung của một khung (cả tài liệu, một mục danh sách, một ô bảng…): chữ rời gom thành đoạn, khối đổi thành phần tử. */
function blocks(parent: Element, ctx: Ctx): Part[] {
  const out: Part[] = [];
  let runs: Runs = [];
  const flush = () => {
    out.push(...flow(runs, ctx));
    runs = [];
  };
  for (const child of parent.childNodes) {
    const tag = child instanceof Element ? child.tagName : "";
    if (BLOCKS.has(tag)) {
      flush();
      out.push(...block(child as Element, ctx));
    } else if (SHELLS.has(tag)) {
      flush();
      out.push(...blocks(child as Element, ctx));
    } else inline(child, {}, runs, ctx.pen);
  }
  flush();
  return out;
}

const QUOTE = {
  hLineWidth: () => 0,
  vLineWidth: (i: number) => (i === 0 ? 2.5 : 0),
  vLineColor: () => GOLD,
  paddingLeft: () => 12,
  paddingRight: () => 12,
  paddingTop: () => 7,
  paddingBottom: () => 7,
};

function block(el: Element, ctx: Ctx): Part[] {
  switch (el.tagName) {
    case "H2":
    case "H3": {
      const runs = runsOf(el, ctx);
      // Ảnh nằm trong tiêu đề thì in ngay dưới dòng tiêu đề.
      const pictures = runs.filter(isPic).flatMap((run) => picture(run.img, ctx, aligned(el)));
      const text = join(runs.filter((run): run is Words[number] => !isPic(run)));
      if (!text) return pictures;
      const big = el.tagName === "H2";
      return [
        {
          text,
          fontSize: big ? 14 : 12,
          bold: true,
          lineHeight: 1.2,
          // Để tiêu đề không nằm trơ trọi ở cuối trang (xem `pageBreakBefore` bên dưới).
          headlineLevel: big ? 1 : 2,
          margin: top(big ? 16 : 13),
          ...aligned(el),
        },
        ...pictures,
      ];
    }
    case "UL":
    case "OL":
      return list(el, ctx);
    case "BLOCKQUOTE": {
      const inner = tight(blocks(el, { ...ctx, width: ctx.width - 26 }));
      if (!inner.length) return [];
      return [
        {
          table: { widths: ["*"], body: [[{ stack: inner, fillColor: FILL }]] },
          layout: QUOTE,
          margin: top(10),
        },
      ];
    }
    case "HR":
      return [rule(ctx.width, [0, 12, 0, 4])];
    case "TABLE":
      return table(el, ctx);
    default: {
      // Đoạn văn, và mục danh sách nằm lạc ngoài danh sách.
      const parts = flow(runsOf(el, ctx), ctx, aligned(el));
      if (parts.length) return parts;
      const part: Part = { text: " ", margin: top(8), ...aligned(el) };
      ctx.blank.add(part);
      return [part];
    }
  }
}

/** Lề thụt của danh sách, ước lượng dư để bảng lồng bên trong không tràn ra ngoài. */
const INDENT = 22;

function list(el: Element, ctx: Ctx): Part[] {
  const inner = { ...ctx, width: ctx.width - INDENT };
  const items: Part[] = [];
  const fill = (parts: Part[]) => {
    // Danh sách con nằm sát mục cha hơn một đoạn văn thường.
    for (const part of parts) if (part.ul || part.ol) (part.margin as number[])[1] = 3;
    return parts;
  };
  for (const child of el.children) {
    const nested = child.tagName === "UL" || child.tagName === "OL";
    // Mục danh sách là một khung chứa; khối khác nằm lạc trong danh sách thì tự nó là một mục.
    const parts = fill(child.tagName === "LI" ? blocks(child, inner) : block(child, inner));
    const last = items.at(-1);
    // Word và Google Docs đặt danh sách con ngay trong danh sách cha: gắn vào mục đứng trước.
    if (nested && last) (last.stack as Part[]).push(...parts);
    else
      items.push({
        stack: parts.length ? tight(parts) : [{ text: " " }],
        ...(nested && { listType: "none" }),
        ...aligned(child),
      });
  }
  if (!items.length) return [];
  items.slice(1).forEach((item) => (item.margin = top(3)));
  return [{ [el.tagName === "UL" ? "ul" : "ol"]: items, margin: top(8) }];
}

const BORDER = 0.7;
const grid = (pad: number) => ({
  hLineWidth: () => BORDER,
  vLineWidth: () => BORDER,
  hLineColor: () => LINE,
  vLineColor: () => LINE,
  paddingLeft: () => pad,
  paddingRight: () => pad,
  paddingTop: () => Math.min(pad, 4),
  paddingBottom: () => Math.min(pad, 4),
});

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function table(el: Element, ctx: Ctx): Part[] {
  const rows = [...el.querySelectorAll("tr")].filter((tr) => tr.closest("table") === el);
  // Các dòng tiêu đề lặp lại ở đầu mỗi trang khi bảng dài; bảng chỉ có tiêu đề thì không cần.
  let head = 0;
  while (head < rows.length && rows[head].parentElement?.tagName === "THEAD") head++;
  if (head === rows.length) head = 0;

  // Xếp các ô vào lưới, tính cả ô gộp cột và gộp dòng.
  const cells: { el: Element; row: number; col: number; cols: number; rows: number }[] = [];
  const used = rows.map((): boolean[] => []);
  let width = 0;
  rows.forEach((tr, row) => {
    let col = 0;
    for (const cell of tr.children) {
      if (cell.tagName !== "TD" && cell.tagName !== "TH") continue;
      while (used[row][col]) col++;
      const span = (name: string) => Math.max(1, Number(cell.getAttribute(name)) || 1);
      // Ô gộp dòng không vượt ra khỏi phần tiêu đề (hay phần thân) của nó, cũng không đè lên ô khác.
      const down = Math.min(span("rowspan"), (row < head ? head : rows.length) - row);
      let across = span("colspan");
      while (across > 1 && used[row].slice(col + 1, col + across).some(Boolean)) across--;
      for (let r = row; r < row + down; r++)
        for (let c = col; c < col + across; c++) used[r][c] = true;
      cells.push({ el: cell, row, col, cols: across, rows: down });
      col += across;
      width = Math.max(width, col);
    }
  });
  if (!width) return [];

  // Bảng nhiều cột thì chữ nhỏ và ô hẹp lại cho vừa trang.
  const dense = width > 8 ? 2 : width > 5 ? 1 : 0;
  const fontSize = [11, 9.5, 8.5][dense];
  const pad = [6, 5, 3.5][dense];
  const letter = fontSize * 0.55; // bề ngang trung bình của một chữ

  // Chia bề ngang cho các cột theo cách của trình duyệt: cột nào cũng đủ chỗ cho từ dài nhất của nó,
  // phần còn lại chia theo độ dài nội dung.
  const min = Array<number>(width).fill(3);
  const max = Array<number>(width).fill(3);
  for (const cell of cells) {
    if (cell.cols > 1) continue;
    const text = (cell.el.textContent ?? "").trim();
    const longest = Math.max(0, ...text.split(/\s+/).map((word) => word.length));
    // Ô có ảnh thì cần bề ngang đủ để ảnh không bé tí.
    const pictured = cell.el.querySelector("img") ? 1 : 0;
    min[cell.col] = Math.max(min[cell.col], Math.min(longest, 16) + 1, pictured * 14);
    max[cell.col] = Math.max(max[cell.col], Math.min(text.length, 70) + 1, pictured * 34);
  }
  const room = Math.max(ctx.width - width * pad * 2 - (width + 1) * BORDER, width * 8) / letter;
  let widths: number[];
  if (sum(max) <= room) widths = max.map((m) => (room * m) / sum(max));
  else if (sum(min) >= room) widths = min.map((m) => (room * m) / sum(min));
  else {
    const spare = (room - sum(min)) / (sum(max) - sum(min));
    widths = min.map((m, i) => m + (max[i] - m) * spare);
  }
  widths = widths.map((w) => w * letter);

  const body = rows.map(() => Array.from({ length: width }, (): Part => ({ text: "" })));
  for (const cell of cells) {
    const span =
      sum(widths.slice(cell.col, cell.col + cell.cols)) + (cell.cols - 1) * (pad * 2 + BORDER);
    const parts = tight(blocks(cell.el, { ...ctx, width: span }));
    const part: Part = parts.length === 1 ? parts[0] : parts.length ? { stack: parts } : { text: "" };
    if (!part.alignment) Object.assign(part, aligned(cell.el));
    if (cell.el.tagName === "TH") Object.assign(part, { bold: true, fillColor: FILL });
    if (cell.cols > 1) part.colSpan = cell.cols;
    if (cell.rows > 1) part.rowSpan = cell.rows;
    // Các vị trí bị ô gộp che phải là ô rỗng {} thì pdfmake mới gộp đúng.
    for (let r = cell.row; r < cell.row + cell.rows; r++)
      for (let c = cell.col; c < cell.col + cell.cols; c++) body[r][c] = {};
    body[cell.row][cell.col] = part;
  }

  return [
    {
      table: { headerRows: head, keepWithHeaderRows: head ? 1 : 0, widths, body },
      layout: grid(pad),
      fontSize,
      margin: top(10),
    },
  ];
}

/** Ảnh nhúng vào tệp rộng tối đa chừng này điểm ảnh: đủ nét khi in khổ A4 mà tệp không quá nặng. */
const IMAGE_PIXELS = 1400;

/**
 * Đọc sẵn mọi ảnh trong tài liệu (từ kho ảnh của ứng dụng) để nhúng vào tệp. Ảnh nào không đọc được (đã bị
 * xoá, mất mạng) thì bỏ qua, tệp vẫn có đủ chữ.
 */
async function loadImages(root: Element) {
  const out = new Map<string, Loaded>();
  const sources = new Set([...root.querySelectorAll("img")].map((img) => img.getAttribute("src") ?? ""));
  for (const src of sources) {
    if (!src) continue;
    try {
      const res = await fetch(src);
      if (!res.ok) continue;
      const bitmap = await createImageBitmap(await res.blob());
      try {
        const scale = Math.min(1, IMAGE_PIXELS / bitmap.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const pen = canvas.getContext("2d")!;
        pen.fillStyle = "#fff";
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        out.set(src, {
          data: canvas.toDataURL("image/jpeg", 0.85),
          width: bitmap.width,
          height: bitmap.height,
        });
      } finally {
        bitmap.close();
      }
    } catch {
      // Ảnh hỏng hoặc mất mạng: tệp không có ảnh này.
    }
  }
  return out;
}

/**
 * Tệp PDF của một tài liệu soạn trên web. `html` là nội dung đã qua `sanitizeHtml`
 * (components/app/rich-text.tsx), nên chỉ gồm các thẻ định dạng được phép, và ảnh chỉ trỏ vào kho ảnh của ứng dụng.
 */
export async function textDoc(doc: Pick<Doc, "name" | "note" | "date">, html: string, shop: string) {
  const pen = cleaner();
  const root = new DOMParser().parseFromString(html, "text/html").body;
  const ctx: Ctx = { pen, width: WIDTH, blank: new WeakSet(), images: await loadImages(root) };
  const body = blocks(root, ctx);
  // Dòng trống ở đầu và cuối tài liệu (khung soạn hay để lại) không đáng chiếm chỗ trên giấy.
  while (body.length && ctx.blank.has(body[0])) body.shift();
  while (body.length && ctx.blank.has(body.at(-1)!)) body.pop();

  const title = pen.clean(doc.name);
  const note = pen.clean(doc.note);
  const small = { fontSize: 9.5, color: MUTED };
  return render(
    pages(
      title,
      pen.clean(shop),
      [
        { text: title, fontSize: 18, bold: true, lineHeight: 1.15 },
        { text: `Cập nhật ngày ${date(doc.date)}`, margin: top(5), ...small },
        ...(note ? [{ text: note, margin: top(1), ...small }] : []),
        rule(WIDTH, [0, 10, 0, 14]),
        ...tight(body),
      ],
      {
        // Tiêu đề mục mà phía dưới không còn dòng nào trên cùng trang thì đẩy sang trang sau.
        pageBreakBefore: (
          node: Part,
          near: { getFollowingNodesOnPage(): unknown[]; getNodesOnNextPage(): unknown[] },
        ) =>
          !!node.headlineLevel &&
          near.getFollowingNodesOnPage().length === 0 &&
          near.getNodesOnNextPage().length > 0,
      },
    ),
    pen,
  );
}

// ---------------------------------------------------------------------------
// Bảng thông tin vải
// ---------------------------------------------------------------------------

const FABRICS_TITLE = "Bảng thông tin vải";
/** Bề ngang các cột của một dòng vải: mã, tên và thành phần, khổ và định lượng, giá. */
const COLUMNS = [64, "*", 112, 92];
const COLORS_PER_ROW = 4;
/** Mã vải nhiều màu hơn mức này có thể cao quá một trang, khi đó cho phép ngắt giữa dòng. */
const MAX_UNBROKEN_COLORS = 80;

const line = (cells: Part[]): Part => ({
  columnGap: 10,
  columns: cells.map((cell, i) => ({ ...cell, width: COLUMNS[i] })),
});

const CHIPS = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 0,
  paddingRight: () => 8,
  paddingTop: () => 1.5,
  paddingBottom: () => 1.5,
};

type Chip = { hex: string; code: string; name: string };

/** Bảng màu của một vải: mỗi màu một ô màu kèm mã và tên, xếp thành nhiều cột. */
function chips(colors: Chip[]): Part {
  const cells: Part[] = colors.map((c) => ({
    columnGap: 5,
    columns: [
      {
        width: 9,
        canvas: [
          { type: "rect", x: 0, y: 1.2, w: 9, h: 9, r: 2, color: c.hex, lineColor: "#8f95ab", lineWidth: 0.4 },
        ],
      },
      { width: "*", text: [...(c.code ? [{ text: `${c.code} `, color: MUTED }] : []), c.name] },
    ],
  }));
  while (cells.length % COLORS_PER_ROW) cells.push({ text: "" });
  const body: Part[][] = [];
  for (let i = 0; i < cells.length; i += COLORS_PER_ROW) body.push(cells.slice(i, i + COLORS_PER_ROW));
  return {
    table: { widths: Array<string>(COLORS_PER_ROW).fill("*"), body },
    layout: CHIPS,
    fontSize: 9,
    margin: top(2),
  };
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Logo cơ sở tải lên ở Cài đặt; chưa có hoặc không tải được thì dùng logo TIMO có sẵn. */
async function logoImage(id: string) {
  for (const src of [id && `/api/photos/${encodeURIComponent(id)}?size=thumb`, mark.src]) {
    if (!src) continue;
    try {
      const res = await fetch(src);
      const blob = res.ok ? await res.blob() : null;
      if (blob && /^image\/(jpeg|png)$/.test(blob.type)) return await dataUrl(blob);
      // Logo lưu dạng WebP, mà tệp PDF chỉ nhúng được JPEG và PNG: đổi sang JPEG.
      if (blob?.type === "image/webp") return await dataUrl(await asJpeg(blob));
    } catch {
      // Mất mạng: thử ảnh kế tiếp, cùng lắm thì tệp không có logo.
    }
  }
  return null;
}

/**
 * Tệp PDF của Bảng thông tin vải: mọi mã vải theo thứ tự mã, kèm giá bán tham khảo và bảng màu đầy đủ.
 * Tệp dùng để gửi cho khách nên không ghi số tồn kho và ghi chú nội bộ.
 */
export async function fabrics(data: Data) {
  const pen = cleaner();
  const t = pen.clean;
  const { settings } = data;
  const shop = t(settings.shopName);
  const products = [...data.products].sort((a, b) =>
    a.code.localeCompare(b.code, "vi", { numeric: true }),
  );
  const logo = await logoImage(settings.logo);
  const { tagline, branches } = headerLines(settings);
  const contact = [
    ...tagline,
    ...branches.map((b) =>
      [[b.label && `${b.label}:`, b.address].filter(Boolean).join(" "), b.phone && `ĐT ${b.phone}`]
        .filter(Boolean)
        .join(" · "),
    ),
  ];

  const row = (p: Product): Part => {
    const since = p.prices.at(-1);
    const colors = p.colors.map((c): Chip => {
      const listed = findColor(data, c.name);
      const hex = listed?.hex ?? c.hex;
      return {
        hex: /^#[0-9a-f]{6}$/i.test(hex) ? hex : GRAY,
        // Có mã màu riêng của vải (số trên thẻ màu) thì in mã đó, khách đặt theo đúng số trên thẻ.
        code: c.code?.trim() || (listed ? colorCode(listed) : ""),
        name: t(listed?.name ?? c.name),
      };
    });
    return {
      stack: [
        line([
          { text: t(p.code), bold: true, color: PRIMARY },
          {
            stack: [
              { text: t(p.fabric), bold: true },
              ...(p.composition ? [{ text: t(p.composition), fontSize: 9, color: MUTED }] : []),
            ],
          },
          { text: t([p.width && `Khổ ${p.width}`, p.weight].filter(Boolean).join(", ")) || "—" },
          {
            alignment: "right",
            stack: [
              { text: p.price ? `${num(p.price)} đ/${p.per}` : "—", bold: p.price > 0 },
              ...(p.price && since
                ? [{ text: `từ ${date(toISODate(new Date(since.at)))}`, fontSize: 8.5, color: MUTED }]
                : []),
            ],
          },
        ]),
        {
          text: colors.length ? `Bảng màu (${colors.length})` : "Chưa có màu trong bảng màu",
          fontSize: 8.5,
          color: MUTED,
          margin: top(5),
        },
        ...(colors.length ? [chips(colors)] : []),
      ],
    };
  };

  const small = { fontSize: 9, color: MUTED };
  return render(
    pages(FABRICS_TITLE, shop, [
      {
        columnGap: 12,
        columns: [
          ...(logo ? [{ image: logo, fit: [56, 46], width: 56 }] : []),
          {
            width: "*",
            stack: [
              { text: shop, fontSize: 13, bold: true, color: NAVY },
              ...contact.map((text) => ({ text: t(text), lineHeight: 1.2, ...small, fontSize: 8.5 })),
            ],
          },
          {
            width: "auto",
            alignment: "right",
            stack: [
              { text: FABRICS_TITLE.toLocaleUpperCase("vi"), fontSize: 15, bold: true, color: NAVY },
              { text: `Cập nhật ngày ${date(today())}`, ...small },
              { text: `${num(products.length)} mã vải`, ...small },
            ],
          },
        ],
      },
      rule(WIDTH, [0, 10, 0, 6], GOLD, 1.5),
      {
        text: "Giá bán là giá tham khảo. Màu trên tệp chỉ để minh hoạ, có thể lệch so với màu vải thật.",
        margin: [0, 0, 0, 8],
        ...small,
        fontSize: 8.5,
      },
      {
        table: {
          headerRows: 1,
          widths: ["*"],
          // Giữ trọn mỗi mã vải trên một trang, trừ khi bảng màu của nó dài quá một trang.
          dontBreakRows: products.every((p) => p.colors.length <= MAX_UNBROKEN_COLORS),
          body: [
            [
              {
                ...line([
                  { text: "Mã vải" },
                  { text: "Tên vải, thành phần" },
                  { text: "Khổ, định lượng" },
                  { text: "Giá bán", alignment: "right" },
                ]),
                fontSize: 9,
                bold: true,
                color: MUTED,
                fillColor: FILL,
              },
            ],
            ...products.map((p) => [row(p)]),
          ],
        },
        layout: {
          hLineWidth: (i: number) => (i === 0 ? 0 : 0.7),
          vLineWidth: () => 0,
          hLineColor: () => SOFT,
          paddingLeft: () => 8,
          paddingRight: () => 8,
          paddingTop: () => 7,
          paddingBottom: () => 8,
        },
      },
    ]),
    pen,
  );
}
