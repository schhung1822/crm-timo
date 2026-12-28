"use client";

/** Vẽ phiếu và bảng công nợ thành ảnh PNG để gửi cho khách qua Zalo. */
import mark from "@/public/img/logo/timo-mark-red.png";
import {
  orderLineColorCode,
  returnItemColorCode,
  slipLineColorCode,
} from "./fabrics";
import { date, kgNum, longDate, money, num, sameRuns, today } from "./format";
import {
  orderLineTotal,
  orderQr,
  orderTotal,
  qtyNum,
  SLIP_ROWS,
  splitFamily,
  splitNote,
  UNIT_LABEL,
} from "./orders";
import { orderBranchName, slipWarehouseName } from "./places";
import { qrMatrix } from "./qr";
import { bankOf, plainText, vietQrPayload } from "./vietqr";
import {
  balanceOf,
  KIND_LABEL,
  ledger,
  lineKg,
  lineNet,
  lineTotal,
  lotsOf,
  METHOD_LABEL,
  returnNote,
  returnRows,
  slipNet,
  slipRolls,
} from "./queries";
import type { Customer, Data, Order, Receipt, Return, Settings, Slip } from "./types";

const WIDTH = 640;
const PAD = 28;
const SCALE = 2;
const NAVY = "#162351";
/** Mực đỏ in sẵn trên phiếu giấy; trùng `--color-slip` trong globals.css. */
const RED = "#d12a2a";
const INK = "#111111";
const MUTED = "#5f6580";
const LINE = "#dcdfeb";

type Style = { size?: number; bold?: boolean; color?: string; align?: CanvasTextAlign };

/** Bút vẽ từ trên xuống, tự nhớ đang ở dòng nào. */
function painter(height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.textBaseline = "top";
  const family = getComputedStyle(document.body).fontFamily;

  const font = ({ size = 15, bold = false, color = NAVY, align = "left" }: Style) => {
    ctx.font = `${bold ? 700 : 400} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
  };
  const text = (value: string, x: number, y: number, style: Style = {}) => {
    font(style);
    ctx.fillText(value, x, y);
  };
  /** Chia chữ dài thành các dòng vừa bề ngang `width`. */
  const split = (value: string, width: number, style: Style) => {
    font(style);
    const lines: string[] = [];
    let line = "";
    for (const word of value.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    return lines;
  };
  const stepOf = (style: Style) => (style.size ?? 15) * 1.45;
  /** Chữ dài thì tự xuống dòng; trả về chiều cao đã dùng. */
  const wrap = (value: string, x: number, y: number, width: number, style: Style = {}) => {
    const lines = split(value, width, style);
    lines.forEach((line, i) => ctx.fillText(line, x, y + i * stepOf(style)));
    return lines.length * stepOf(style);
  };
  /** Chiều cao `wrap` sẽ dùng, chưa vẽ gì: để canh chữ vào giữa một ô gộp. */
  const heightOf = (value: string, width: number, style: Style = {}) =>
    split(value, width, style).length * stepOf(style);
  const rule = (y: number, color = LINE, weight = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(PAD, y, WIDTH - PAD * 2, weight);
  };
  const box = (y: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(PAD, y, WIDTH - PAD * 2, h, 10);
    ctx.fill();
  };
  const finish = (used: number) => {
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = Math.ceil(used * SCALE);
    out.getContext("2d")!.drawImage(canvas, 0, 0);
    return new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"),
    );
  };
  return { ctx, text, wrap, heightOf, rule, box, finish };
}

type Painter = ReturnType<typeof painter>;

const right = WIDTH - PAD;

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export type Branch = { label: string; address: string; phone: string };

/** Các dòng in ở đầu phiếu: dòng giới thiệu, rồi địa chỉ và điện thoại từng cơ sở. */
export function headerLines(s: Settings): { tagline: string[]; branches: Branch[] } {
  const tagline = s.tagline
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean);
  const two = !!(s.address2 || s.phone2);
  const branches = [
    { label: two ? "Cơ sở 1" : "", address: s.address, phone: s.phone },
    { label: "Cơ sở 2", address: s.address2, phone: s.phone2 },
  ].filter((b) => b.address || b.phone);
  return { tagline, branches };
}

const LOGO_COL = 104;
const LOGO_H = 60;

/**
 * Đầu phiếu bố cục như phiếu giấy: logo và tên cơ sở bên trái, các dòng giới thiệu, địa chỉ, điện thoại
 * canh giữa bằng mực đỏ; dưới gạch đỏ là tên chứng từ ở giữa trang. Trả về dòng tiếp theo.
 */
async function heading(p: Painter, data: Data, title: string, sub: string[]) {
  await document.fonts.ready;
  const s = data.settings;
  const own = s.logo ? `/api/photos/${encodeURIComponent(s.logo)}?size=full` : null;
  const image = (own && (await loadImage(own))) || (await loadImage(mark.src));
  let ly = PAD;
  if (image) {
    // Vẽ vừa ô, giữ tỷ lệ ảnh.
    const k = Math.min((LOGO_COL - 8) / image.width, LOGO_H / image.height);
    const w = image.width * k;
    const h = image.height * k;
    p.ctx.drawImage(image, PAD + (LOGO_COL - w) / 2, ly + (LOGO_H - h) / 2, w, h);
    ly += LOGO_H + 4;
  }
  ly += p.wrap(s.shopName.toUpperCase(), PAD + LOGO_COL / 2, ly, LOGO_COL, {
    size: 14,
    bold: true,
    color: RED,
    align: "center",
  });

  const cx = PAD + LOGO_COL + 10;
  const cw = right - cx;
  const mid = cx + cw / 2;
  const red = { bold: true, color: RED, align: "center" as const };
  let y = PAD;
  const { tagline, branches } = headerLines(s);
  for (const t of tagline) y += p.wrap(t.toUpperCase(), mid, y, cw, { ...red, size: 13 });
  for (const b of branches) {
    if (b.address)
      y += p.wrap(`${b.label ? `${b.label}: ` : ""}${b.address}`, mid, y, cw, { ...red, size: 11.5 });
    if (b.phone) y += p.wrap(b.phone, mid, y, cw, { ...red, size: 15 });
  }
  y = Math.max(y, ly) + 4;
  p.rule(y, RED, 1.5);
  y += 10;
  p.text(title, WIDTH / 2, y, { size: 18, bold: true, color: RED, align: "center" });
  y += 26;
  if (sub.length) {
    p.text(sub.join(" · "), WIDTH / 2, y, { size: 12, color: MUTED, align: "center" });
    y += 20;
  }
  return y + 4;
}

function customerBlock(p: Painter, customer: Customer, y: number) {
  p.text("Khách hàng", PAD, y, { size: 13, color: MUTED });
  y += 18;
  y += p.wrap(customer.name, PAD, y, WIDTH - PAD * 2, { size: 17, bold: true });
  const contact = [customer.phone, customer.address].filter(Boolean).join(", ");
  if (contact) y += p.wrap(contact, PAD, y, WIDTH - PAD * 2, { size: 13, color: MUTED });
  return y + 10;
}

export type DocImage =
  | { kind: "slip" | "draft"; record: Slip }
  | { kind: "receipt"; record: Receipt }
  | { kind: "return"; record: Return };

const TITLE = {
  draft: "PHIẾU XUẤT KHO",
  slip: "PHIẾU XUẤT KHO",
  receipt: "PHIẾU THU TIỀN",
  return: "PHIẾU TRẢ HÀNG",
};

/** Hai bên ký ở cuối phiếu. */
export const SIGNERS = {
  draft: ["Người giao hàng", "Người nhận hàng"],
  slip: ["Người giao hàng", "Người nhận hàng"],
  receipt: ["Người nộp tiền", "Người thu tiền"],
  return: ["Người trả hàng", "Người nhận hàng"],
};

/** Phiếu xuất kho ít dòng vẫn kẻ thêm chừng này hàng trống cho giống phiếu giấy. */
export const DOC_BLANKS = 4;

const FULL = WIDTH - PAD * 2;

/** `lead` là phần in đậm đứng trước `text` (mã màu trước tên màu); chỉ dùng cho ô canh trái. */
type Cell =
  | string
  | { text: string; lead?: string; sub?: string; bold?: boolean; color?: string; size?: number };

/** Dòng khách hàng, địa chỉ và ngày như phiếu giấy: nhãn đỏ, nội dung mực đen. */
function customerRow(p: Painter, customer: Customer, iso: string, y: number) {
  const label = (name: string, value: string, x: number, at: number, width: number) => {
    p.text(name, x, at, { size: 13, bold: true, color: RED });
    const lw = p.ctx.measureText(name).width + 6;
    return p.wrap(value, x + lw, at, width - lw, { size: 14, color: INK });
  };
  const when = longDate(iso);
  p.text(when, right, y, { size: 13, color: INK, align: "right" });
  const whenW = p.ctx.measureText(when).width + 16;
  const who = [customer.name, customer.phone && `ĐT ${customer.phone}`].filter(Boolean).join(" · ");
  y += label("Khách hàng:", who, PAD, y, FULL - whenW);
  if (customer.address) y += label("Địa chỉ:", customer.address, PAD, y, FULL);
  return y + 6;
}

const fillRed = (p: Painter, x1: number, y1: number, x2: number, y2: number) => {
  p.ctx.fillStyle = RED;
  p.ctx.fillRect(x1, y1, Math.max(1, x2 - x1), Math.max(1, y2 - y1));
};

/**
 * Bảng kẻ ô mực đỏ như phiếu giấy. `cols` là toạ độ x của các đường dọc (n + 1 mốc cho n cột).
 * `foot` là các hàng tổng ở dưới: nhãn đỏ canh phải, giá trị nằm ở cột cuối.
 */
function redTable(
  p: Painter,
  y: number,
  o: {
    cols: number[];
    heads: string[];
    align: CanvasTextAlign[];
    rows: Cell[][];
    /**
     * Gộp ô ở cột đầu (tên sản phẩm), lấy từ `sameRuns`: số dòng mà ô đầu của dòng này chiếm, 0 là dòng đã
     * nằm trong ô gộp phía trên nên ô đầu của nó bị bỏ qua. Ô gộp viết `text` rồi `sub`, nằm giữa ô theo chiều dọc.
     */
    merge?: number[];
    blanks?: number;
    total?: Cell[];
    foot?: [label: string, value: string, bold: boolean][];
  },
) {
  const { cols } = o;
  const n = cols.length - 1;
  const left = cols[0];
  const edge = cols[n];
  const top = y;
  /** Đường kẻ ngang: toạ độ y và điểm bắt đầu. Đường nằm trong ô gộp thì bắt đầu từ cột thứ hai. */
  const lines: [y: number, from: number][] = [[y, left]];
  p.ctx.fillStyle = "#fff6f6";
  p.ctx.fillRect(left, y, edge - left, 28);
  o.heads.forEach((h, i) =>
    p.text(h, (cols[i] + cols[i + 1]) / 2, y + 7, { size: 13, bold: true, color: RED, align: "center" }),
  );
  y += 28;
  lines.push([y, left]);

  const place = (i: number) => {
    const align = o.align[i];
    const x = align === "right" ? cols[i + 1] - 6 : align === "center" ? (cols[i] + cols[i + 1]) / 2 : cols[i] + 6;
    return { align, x, w: cols[i + 1] - cols[i] - 12 };
  };
  const draw = (c: Cell, i: number, at: number) => {
    const cell = typeof c === "string" ? { text: c } : c;
    const { align, x, w } = place(i);
    let h = 0;
    // Mã màu in đậm rồi tới tên màu; tên dài thì xuống dòng thẳng hàng với chữ đầu của tên.
    let lead = 0;
    if (cell.lead && cell.text && align === "left") {
      p.text(cell.lead, x, at, { size: cell.size ?? 14, color: cell.color ?? INK, bold: true });
      const used = p.ctx.measureText(cell.lead).width + 5;
      // Mã dài quá nửa ô thì tên màu xuống dòng dưới, khỏi đè lên mã.
      if (used <= w / 2) lead = used;
      else h += (cell.size ?? 14) * 1.45;
    }
    if (cell.text)
      h += p.wrap(cell.text, x + lead, at + h, w - lead, { size: cell.size ?? 14, color: cell.color ?? INK, bold: cell.bold, align });
    if (cell.sub) h += p.wrap(cell.sub, x, at + h, w, { size: 11, color: MUTED, align });
    return h;
  };
  /** Vẽ một dòng kể từ cột `from` (1 khi ô đầu thuộc một ô gộp), cao ít nhất `min`, rồi kẻ đường dưới nó. */
  const row = (cells: Cell[], from = 0, min = 16, lineFrom = left) => {
    const h = Math.max(min, ...cells.map((c, i) => (i < from ? 0 : draw(c, i, y + 5))));
    y += h + 6;
    lines.push([y, lineFrom]);
  };
  for (let r = 0; r < o.rows.length; ) {
    const count = Math.max(1, o.merge?.[r] ?? 1);
    if (count === 1) {
      row(o.rows[r++]);
      continue;
    }
    // Ô gộp: vẽ các cột còn lại của từng dòng trước, rồi viết tên vào giữa ô theo chiều dọc.
    const first = o.rows[r][0];
    const name = typeof first === "string" ? { text: first } : first;
    const { align, x, w } = place(0);
    const style = { size: name.size ?? 14, color: name.color ?? INK, bold: name.bold, align };
    const title = p.heightOf(name.text, w, style);
    const small = { size: 11, color: MUTED, align };
    const need = title + (name.sub ? p.heightOf(name.sub, w, small) : 0);
    const start = y;
    for (let k = 1; k <= count; k++) {
      const last = k === count;
      // Tên dài hơn cả nhóm dòng thì nới dòng cuối cho đủ chỗ.
      row(o.rows[r++], 1, last ? Math.max(16, need - (y - start)) : 16, last ? left : cols[1]);
    }
    // Canh theo phần chữ, không tính khoảng giãn dòng dưới dòng chữ cuối.
    const ink = need - style.size * 0.45;
    const at = start + (y - start - ink) / 2 - 1;
    p.wrap(name.text, x, at, w, style);
    if (name.sub) p.wrap(name.sub, x, at + title, w, small);
  }
  for (let i = o.rows.length; i < (o.blanks ?? 0); i++) {
    y += 26;
    lines.push([y, left]);
  }
  if (o.total) row(o.total);
  const body = y;

  for (const [label, value, bold] of o.foot ?? []) {
    p.text(label, cols[n - 1] - 8, y + 6, { size: 14, bold: true, color: RED, align: "right" });
    p.text(value, edge - 6, y + 6, { size: 14, bold, color: INK, align: "right" });
    y += 28;
    lines.push([y, left]);
  }
  for (const [l, from] of lines) fillRed(p, from, l, edge, l + 1);
  for (const c of cols) fillRed(p, c, top, c + 1, body);
  for (const c of [left, cols[n - 1], edge]) fillRed(p, c, body, c + 1, y);
  return y + 16;
}

/** Bảng nhỏ canh phải: nợ trước, tiền hàng, còn nợ. */
function redSummary(p: Painter, y: number, rows: [label: string, value: string, bold: boolean][]) {
  const x = right - 290;
  const top = y;
  for (const [label, value, bold] of rows) {
    p.text(label, x + 8, y + 6, { size: 14, bold: true, color: RED });
    p.text(value, right - 6, y + 6, { size: 14, bold, color: INK, align: "right" });
    y += 28;
    fillRed(p, x, y, right, y + 1);
  }
  fillRed(p, x, top, right, top + 1);
  for (const c of [x, right - 1]) fillRed(p, c, top, c + 1, y);
  return y + 16;
}

/** Mã QR chuyển khoản vào tài khoản của cơ sở; chưa khai báo tài khoản thì không vẽ. */
function payQr(p: Painter, data: Data, y: number, amount: number, text: string, label = "Số tiền") {
  const { bankBin, bankAccount, bankHolder } = data.settings;
  if (!bankBin || !bankAccount) return y;
  const note = plainText(text).slice(0, 25);
  const grid = qrMatrix(vietQrPayload(bankBin, bankAccount, amount, note));
  const cell = Math.max(1, Math.floor(120 / (grid.length + 6)));
  const box = cell * (grid.length + 6);
  p.ctx.strokeStyle = LINE;
  p.ctx.lineWidth = 1;
  p.ctx.strokeRect(PAD + 0.5, y + 0.5, FULL - 1, box + 16);
  const ox = PAD + 8;
  const oy = y + 8;
  p.ctx.fillStyle = "#000";
  grid.forEach((r, ri) =>
    r.forEach((on, c) => on && p.ctx.fillRect(ox + (c + 3) * cell, oy + (ri + 3) * cell, cell, cell)),
  );
  const tx = ox + box + 16;
  const tw = right - 8 - tx;
  let ty = oy + 4;
  ty += p.wrap("Quét mã để chuyển khoản", tx, ty, tw, { size: 14, bold: true });
  ty += p.wrap(`${bankOf(bankBin)?.name ?? `Ngân hàng ${bankBin}`}, STK ${bankAccount}`, tx, ty, tw, { size: 13 });
  if (bankHolder) ty += p.wrap(bankHolder.toUpperCase(), tx, ty, tw, { size: 13 });
  if (amount > 0) ty += p.wrap(`${label}: ${money(amount)}`, tx, ty, tw, { size: 13, bold: true });
  p.wrap(`Nội dung: ${note}`, tx, ty, tw, { size: 12, color: MUTED });
  return y + box + 16 + 14;
}

/** Hai ô ký tên ở cuối phiếu; `hint` thay cho dòng "Ký và ghi họ tên" của bên phải (vd. tên người bán). */
function signatures(p: Painter, y: number, who: string[], hint?: string | null) {
  const at = [PAD + FULL / 4, PAD + (FULL * 3) / 4];
  who.forEach((name, i) => {
    p.text(name, at[i], y + 6, { bold: true, color: RED, align: "center" });
    p.text(i === 1 && hint ? hint : "Ký và ghi họ tên", at[i], y + 26, { size: 13, color: MUTED, align: "center" });
  });
  return y + 110;
}

/** `hide` = phiếu giao hàng, không ghi giá và công nợ. */
export async function documentImage(
  data: Data,
  doc: DocImage,
  customer: Customer,
  debt: { delta: number; after: number },
  hide: boolean,
) {
  const { record } = doc;
  const body =
    "lines" in record
      ? record.lines.reduce((n, l) => n + 56 + Math.ceil(l.rolls.length / 5) * 16, 0)
      : "items" in record
        ? record.items.length * 60
        : 0;
  const p = painter(1300 + body);
  const from = "lines" in record ? slipWarehouseName(data, record) : "";
  let y = await heading(p, data, TITLE[doc.kind], [
    `Số ${record.no}`,
    ...(from ? [`Kho xuất: ${from}`] : []),
  ]);
  y = customerRow(p, customer, record.date, y);

  if ("lines" in record) {
    const cored = (l: Slip["lines"][number]) => l.core > 0;
    const cols = hide ? [PAD, 170, 360, 424, right] : [PAD, 128, 262, 308, 388, 488, right];
    const rows = record.lines.map((l): Cell[] => {
      const lots = lotsOf(data, l);
      const first: Cell = { text: l.label, bold: true };
      const color: Cell = {
        lead: l.color ? slipLineColorCode(data, l) : "",
        text: l.color || "—",
        sub: [l.rolls.map((r) => kgNum(r.kg)).join(" · "), lots.length && `mẻ ${lots.join(", ")}`]
          .filter(Boolean)
          .join(" "),
      };
      const kgCell: Cell = {
        text: kgNum(lineNet(l)),
        sub: cored(l) ? `cân ${kgNum(lineKg(l))}, lõi ${l.rolls.length}×${kgNum(l.core)}` : undefined,
      };
      const base = [first, color, String(l.rolls.length), kgCell];
      return hide ? base : [...base, `${num(l.price)} đ/kg`, money(lineTotal(l))];
    });
    const sum = (text: string, bold = true): Cell => ({ text, bold });
    const total: Cell[] = [
      { text: "Tổng cộng", bold: true, color: RED },
      "",
      sum(String(slipRolls(record))),
      sum(kgNum(slipNet(record))),
      ...(hide ? [] : ["", sum(money(record.total))]),
    ];
    y = redTable(p, y, {
      cols,
      heads: hide
        ? ["Sản phẩm", "Mầu sắc", "Cây", "Số ký"]
        : ["Sản phẩm", "Mầu sắc", "Cây", "Số ký", "Đơn giá", "Thành tiền"],
      align: hide ? ["left", "left", "right", "right"] : ["left", "left", "right", "right", "right", "right"],
      rows,
      // Một sản phẩm xuất nhiều màu: các dòng liền nhau gộp chung một ô tên sản phẩm.
      merge: sameRuns(record.lines.map((l) => l.label)),
      blanks: DOC_BLANKS,
      total,
    });
  }

  if ("items" in record && record.items.length) {
    const back = returnRows(record);
    y = redTable(p, y, {
      cols: [PAD, 128, 262, 308, 388, 488, right],
      heads: ["Hàng trả lại", "Mầu sắc", "Cây", "Số ký", "Đơn giá", "Thành tiền"],
      align: ["left", "left", "right", "right", "right", "right"],
      rows: back.map((r): Cell[] => [
        { text: r.item.label, bold: true },
        {
          lead: r.item.color ? returnItemColorCode(data, record, r.item) : "",
          text: r.item.color || "—",
          sub: [r.rolls.map((n) => kgNum(n)).join(" · "), r.cut > 0 && `cắt lẻ ${kgNum(r.cut)}`]
            .filter(Boolean)
            .join(", "),
        },
        r.rolls.length ? String(r.rolls.length) : "—",
        kgNum(r.kg),
        `${num(r.item.price)} đ/kg`,
        money(r.total),
      ]),
      merge: sameRuns(back.map((r) => r.item.label)),
      blanks: DOC_BLANKS,
    });
  }
  if ("items" in record && returnNote(data, record))
    y += p.wrap(returnNote(data, record), PAD, y, FULL, { size: 14 }) + 4;

  if ("method" in record) y += p.wrap(`Hình thức: ${METHOD_LABEL[record.method]}`, PAD, y, FULL) + 4;
  if ("note" in record && record.note) y += p.wrap(`Ghi chú: ${record.note}`, PAD, y, FULL, { size: 14 }) + 8;

  if (hide) {
    y += p.wrap("Phiếu giao hàng không ghi giá. Nhờ quý khách đếm cây và đối chiếu số ký.", PAD, y, FULL, {
      size: 14,
      color: MUTED,
    });
  } else {
    const { delta, after } = debt;
    const label = doc.kind === "receipt" ? "Đã thu" : doc.kind === "return" ? "Giảm trừ" : "Tiền hàng";
    y = redSummary(p, y, [
      ["Nợ trước đó:", money(after - delta), false],
      [`${label}:`, money(Math.abs(delta)), true],
      [after < 0 ? "Khách trả trước:" : "Còn nợ:", money(Math.abs(after)), true],
    ]);
    // Phiếu xuất có QR để khách chuyển đúng tiền hàng của phiếu này.
    if ("lines" in record && delta > 0) y = payQr(p, data, y, delta, `${record.no} ${customer.name}`);
  }

  if (doc.kind !== "receipt" && data.settings.slipNote) {
    for (const line of data.settings.slipNote.split("\n"))
      y += p.wrap(line, PAD, y, FULL, { size: 13, color: MUTED });
    y += 8;
  }
  return p.finish(signatures(p, y, SIGNERS[doc.kind]));
}

/** Số giao dịch gần nhất được liệt kê trên bảng công nợ. */
const RECENT = 12;

export async function debtImage(data: Data, customer: Customer) {
  const entries = ledger(data, customer);
  const recent = entries.slice(-RECENT);
  const before = entries.length > RECENT ? entries[entries.length - RECENT - 1].balance : customer.opening;
  const p = painter(560 + recent.length * 52);
  let y = await heading(p, data, "BẢNG CÔNG NỢ", [`Đến ngày ${date(today())}`]);
  y = customerBlock(p, customer, y);
  p.rule(y);
  y += 12;
  p.text(entries.length > RECENT ? "Dư nợ trước đó" : "Nợ đầu kỳ", PAD, y, { color: MUTED });
  p.text(money(before), right, y, { align: "right" });
  y += 28;
  p.rule(y);
  y += 10;
  for (const e of recent) {
    p.text(`${KIND_LABEL[e.kind]} ${e.no}`, PAD, y, { bold: true });
    p.text(`${e.delta > 0 ? "+" : "−"}${money(Math.abs(e.delta))}`, right, y, {
      bold: true,
      align: "right",
    });
    p.text(date(e.date), PAD, y + 22, { size: 13, color: MUTED });
    p.text(`còn ${money(e.balance)}`, right, y + 22, { size: 13, color: MUTED, align: "right" });
    y += 46;
    p.rule(y);
    y += 10;
  }
  const balance = balanceOf(data, customer);
  p.box(y + 4, 60, "#faf1d3");
  p.text(balance < 0 ? "Khách trả trước" : "Còn nợ", PAD + 16, y + 24, { size: 18, bold: true });
  p.text(money(Math.abs(balance)), right - 16, y + 21, { size: 24, bold: true, align: "right" });
  return p.finish(y + 64 + PAD);
}

/** Phiếu đặt hàng điện tử của một đơn, vẽ thành ảnh PNG để gửi khách hay in. */
export async function orderSlipImage(data: Data, order: Order, seller: string | null) {
  const customer: Customer = data.customers.find((c) => c.id === order.customerId) ?? {
    id: 0,
    name: order.customer,
    phone: "",
    address: "",
    note: "",
    opening: 0,
  };
  // Hàng của cùng đơn ban đầu đang nằm ở đơn tách khác: vẫn in cho đủ, kèm ghi chú, không tính tiền ở phiếu này.
  const family = splitFamily(data, order);
  const elsewhere = family.flatMap((x) => x.lines.map((l) => ({ l, note: splitNote(x) })));
  const p = painter(1000 + order.lines.length * 90 + elsewhere.length * 120);
  // Ngày in ở dòng khách hàng như phiếu giấy, đầu phiếu chỉ còn số phiếu.
  const branch = orderBranchName(data, order);
  let y = await heading(p, data, "PHIẾU ĐẶT HÀNG", [
    `Số ${order.no}`,
    ...(branch ? [`Chi nhánh ${branch}`] : []),
  ]);
  y = customerRow(p, customer, order.date, y);

  const sum = orderTotal(order);
  const foot: [string, string, boolean][] = [
    ["Tổng cộng:", sum === null ? "Tính khi hàng về" : money(sum), true],
    ["Cọc:", order.deposit > 0 ? money(order.deposit) : "Không cọc", false],
  ];
  if (sum !== null && order.deposit > 0)
    foot.push([sum < order.deposit ? "Cọc dư:" : "Còn lại:", money(Math.abs(sum - order.deposit)), true]);
  y = redTable(p, y, {
    cols: [PAD, 166, 298, 394, 498, right],
    heads: ["Sản phẩm", "Mầu sắc", "Số lượng", "Đơn giá", "Thành tiền"],
    align: ["left", "left", "right", "right", "right"],
    rows: [
      ...order.lines.map((l): Cell[] => {
        const amount = orderLineTotal(l);
        return [
          { text: l.product, bold: true },
          { lead: l.color ? orderLineColorCode(data, l) : "", text: l.color || "—" },
          l.qty > 0 ? `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}` : "—",
          { text: l.price > 0 ? `${num(l.price)} đ/${l.per}` : "—", size: 13 },
          amount === null ? "—" : money(amount),
        ];
      }),
      ...elsewhere.map(({ l, note }): Cell[] => [
        { text: l.product, sub: note, bold: true, color: MUTED },
        { lead: l.color ? orderLineColorCode(data, l) : "", text: l.color || "—", color: MUTED },
        { text: l.qty > 0 ? `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}` : "—", color: MUTED },
        { text: l.price > 0 ? `${num(l.price)} đ/${l.per}` : "—", size: 13, color: MUTED },
        { text: "—", color: MUTED },
      ]),
    ],
    // Một sản phẩm đặt nhiều màu: các dòng liền nhau gộp chung một ô tên sản phẩm.
    merge: [order, ...family].flatMap((x) => sameRuns(x.lines.map((l) => l.product))),
    blanks: SLIP_ROWS,
    foot,
  });

  if (order.note) y += p.wrap(`Ghi chú: ${order.note}`, PAD, y, FULL, { size: 14 }) + 8;
  // Số tiền trên mã QR: đã có thành tiền thì là số còn lại sau khi trừ cọc, chưa có thì là tiền cọc.
  const qr = orderQr(order);
  if (qr) y = payQr(p, data, y, qr.amount, `${order.no} ${order.customer}`, qr.label);
  return p.finish(signatures(p, y, ["Người nhận hàng", "Người bán hàng"], seller ?? undefined));
}
