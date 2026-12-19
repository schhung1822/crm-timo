"use client";

/** Vẽ phiếu và bảng công nợ thành ảnh PNG để gửi cho khách qua Zalo. */
import logo from "@/public/img/logo/timo-nen-vang.png";
import { date, kgNum, money, num, today } from "./format";
import {
  balanceOf,
  KIND_LABEL,
  ledger,
  lineKg,
  lineNet,
  lineTotal,
  METHOD_LABEL,
  slipNet,
  slipRolls,
} from "./queries";
import type { Customer, Data, Receipt, Return, Slip } from "./types";

const WIDTH = 640;
const PAD = 28;
const SCALE = 2;
const NAVY = "#162351";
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
  /** Chữ dài thì tự xuống dòng; trả về chiều cao đã dùng. */
  const wrap = (value: string, x: number, y: number, width: number, style: Style = {}) => {
    font(style);
    const step = (style.size ?? 15) * 1.45;
    let line = "";
    let used = 0;
    for (const word of value.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) {
        ctx.fillText(line, x, y + used);
        used += step;
        line = word;
      } else line = next;
    }
    ctx.fillText(line, x, y + used);
    return used + step;
  };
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
  return { ctx, text, wrap, rule, box, finish };
}

type Painter = ReturnType<typeof painter>;

const right = WIDTH - PAD;

function loadLogo() {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = logo.src;
  });
}

/** Đầu trang chung: logo, tên cơ sở bên trái, tên chứng từ bên phải. Trả về dòng tiếp theo. */
async function heading(p: Painter, data: Data, title: string, sub: string[]) {
  await document.fonts.ready;
  const image = await loadLogo();
  if (image) p.ctx.drawImage(image, PAD, PAD, 52, 52);
  const x = image ? PAD + 64 : PAD;
  const { shopName, phone, address } = data.settings;
  p.text(shopName, x, PAD + 2, { size: 19, bold: true });
  let y = PAD + 28;
  for (const info of [address, phone && `ĐT: ${phone}`].filter(Boolean)) {
    p.text(info as string, x, y, { size: 13, color: MUTED });
    y += 18;
  }
  p.text(title, right, PAD + 2, { size: 19, bold: true, align: "right" });
  sub.forEach((s, i) =>
    p.text(s, right, PAD + 28 + i * 18, { size: 13, color: MUTED, align: "right" }),
  );
  y = Math.max(y, PAD + 28 + sub.length * 18, PAD + 56) + 8;
  p.rule(y, NAVY, 2);
  return y + 14;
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

/** `hide` = phiếu giao hàng, không ghi giá và công nợ. */
export async function documentImage(
  data: Data,
  doc: DocImage,
  customer: Customer,
  debt: { delta: number; after: number },
  hide: boolean,
) {
  const { record } = doc;
  const rows =
    "lines" in record
      ? record.lines.reduce((n, l) => n + 6 + l.rolls.length / 6, 0)
      : "items" in record
        ? record.items.length * 3
        : 0;
  const p = painter(1100 + rows * 26);
  let y = await heading(p, data, TITLE[doc.kind], [`Số ${record.no}`, `Ngày ${date(record.date)}`]);
  y = customerBlock(p, customer, y);
  const full = WIDTH - PAD * 2;

  if ("lines" in record) {
    p.rule(y);
    y += 12;
    for (const l of record.lines) {
      const total = lineTotal(l);
      if (!hide) p.text(money(total), right, y, { size: 16, bold: true, align: "right" });
      y += p.wrap([l.label, l.color].filter(Boolean).join(", "), PAD, y, full - 150, {
        size: 16,
        bold: true,
      });
      y += p.wrap(
        `${l.rolls.length} cây: ${l.rolls.map((r) => kgNum(r.kg)).join(" · ")}`,
        PAD,
        y,
        full,
        { size: 14, color: MUTED },
      );
      const weight =
        l.core > 0
          ? `Cân ${kgNum(lineKg(l))} kg, trừ lõi ${l.rolls.length} × ${kgNum(l.core)} = ${kgNum(lineNet(l))} kg`
          : `${kgNum(lineNet(l))} kg`;
      y += p.wrap(hide ? weight : `${weight} × ${num(l.price)} đ`, PAD, y, full, { size: 14 });
      y += 8;
      p.rule(y);
      y += 12;
    }
    p.text(`Tổng ${slipRolls(record)} cây, ${kgNum(slipNet(record))} kg`, PAD, y, { bold: true });
    if (!hide) p.text(money(record.total), right, y, { size: 17, bold: true, align: "right" });
    y += 32;
  }

  if ("items" in record) {
    p.rule(y);
    y += 12;
    for (const i of record.items) {
      p.text(`${kgNum(i.kg)} kg × ${num(i.price)} đ`, right, y, { size: 14, align: "right" });
      y += p.wrap([i.label, i.color].filter(Boolean).join(", "), PAD, y, full - 200, { size: 15 });
      y += 4;
    }
    y += 6;
  }

  if ("method" in record) {
    p.text(`Hình thức: ${METHOD_LABEL[record.method]}`, PAD, y);
    y += 24;
  }
  if ("note" in record && record.note) y += p.wrap(`Ghi chú: ${record.note}`, PAD, y, full) + 8;

  if (hide) {
    y += p.wrap("Phiếu giao hàng không ghi giá. Nhờ quý khách đếm cây và đối chiếu số ký.", PAD, y, full, {
      size: 14,
      color: MUTED,
    });
  } else {
    const { delta, after } = debt;
    const label = doc.kind === "receipt" ? "Đã thu" : doc.kind === "return" ? "Giảm trừ" : "Tiền hàng";
    p.box(y, 108, "#f3f4fa");
    const inner = PAD + 16;
    const edge = right - 16;
    p.text("Nợ trước đó", inner, y + 14, { color: MUTED });
    p.text(money(after - delta), edge, y + 14, { align: "right" });
    p.text(label, inner, y + 38, { color: MUTED });
    p.text(money(Math.abs(delta)), edge, y + 38, { align: "right" });
    p.text(after < 0 ? "Khách trả trước" : "Còn nợ", inner, y + 70, { size: 18, bold: true });
    p.text(money(Math.abs(after)), edge, y + 68, { size: 22, bold: true, align: "right" });
    y += 122;
  }

  if (doc.kind !== "receipt" && data.settings.slipNote) {
    for (const line of data.settings.slipNote.split("\n"))
      y += p.wrap(line, PAD, y, full, { size: 13, color: MUTED });
  }
  return p.finish(y + PAD);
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
