import { kg as kgText, sumKg, today } from "./format";
import { inWarehouse } from "./places";
import type { Customer, Data, Product, Receipt, Return, Roll, Slip, SlipLine } from "./types";

export type Level = "ok" | "low" | "out";

export type ColorStock = {
  name: string;
  hex: string;
  rolls: Roll[];
  kg: number;
  sold: number;
};
export type ProductStock = {
  product: Product;
  colors: ColorStock[];
  rolls: number;
  kg: number;
  /** Số cây đã xuất và chưa bị trả về kho */
  sold: number;
  level: Level;
};

export const levelOf = (d: Data, rolls: number): Level =>
  rolls === 0 ? "out" : rolls <= d.settings.lowRolls ? "low" : "ok";

/** Tồn của một mã hàng. `warehouseId` khác null thì chỉ tính cây của kho đó (cây đã xuất: tính theo kho đã xuất). */
export function stockOf(d: Data, product: Product, warehouseId: number | null = null): ProductStock {
  const mine = d.rolls.filter((r) => r.productId === product.id && inWarehouse(d, r, warehouseId));
  const inStock = mine.filter((r) => r.slipId === null);
  const colors = product.colors.map((c) => {
    const rolls = inStock.filter((r) => r.color === c.name);
    const sold = mine.filter((r) => r.color === c.name && r.slipId !== null).length;
    return { ...c, rolls, kg: sumKg(rolls.map((r) => r.kg)), sold };
  });
  return {
    product,
    colors,
    rolls: inStock.length,
    kg: sumKg(inStock.map((r) => r.kg)),
    sold: mine.length - inStock.length,
    level: levelOf(d, inStock.length),
  };
}

/** Cây còn trong kho mà phiếu lấy được: hàng tự do, hoặc hàng đang giữ cho chính đơn đó. */
export const canTake = (r: Roll, orderId: number | null = null) =>
  r.slipId === null && (r.orderId === null || r.orderId === orderId);

/** Số ký tính tiền của một cây sau khi trừ lõi. */
export const netKg = (kg: number, core: number) => Math.max(0, sumKg([kg, -core]));

/** Số ký cân cả lõi. */
export const lineKg = (line: SlipLine) => sumKg(line.rolls.map((r) => r.kg));
/** Số ký tính tiền, đã trừ lõi từng cây. */
export const lineNet = (line: SlipLine) => sumKg(line.rolls.map((r) => netKg(r.kg, line.core)));
export const lineTotal = (line: SlipLine) => Math.round(lineNet(line) * line.price);
export const slipKg = (slip: Slip) => sumKg(slip.lines.map(lineKg));
export const slipNet = (slip: Slip) => sumKg(slip.lines.map(lineNet));
export const slipRolls = (slip: Slip) => slip.lines.reduce((n, l) => n + l.rolls.length, 0);

export type DocKind = "slip" | "receipt" | "return";
export type Entry = {
  kind: DocKind;
  id: number;
  no: string;
  date: string;
  /** Dương = khách nợ thêm, âm = giảm nợ */
  delta: number;
  balance: number;
  detail: string;
};

export const KIND_LABEL: Record<DocKind, string> = {
  slip: "Xuất hàng",
  receipt: "Thu tiền",
  return: "Trả hàng",
};

export const METHOD_LABEL: Record<Receipt["method"], string> = {
  cash: "Tiền mặt",
  bank: "Chuyển khoản",
};

const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(", ");

const slipDetail = (s: Slip) =>
  join(`${s.lines.length} mặt hàng`, `${slipRolls(s)} cây`, kgText(slipNet(s)));

function returnDetail(r: Return) {
  const weight = kgText(sumKg(r.items.map((i) => i.kg)));
  if (!r.items.length) return join("Giảm tiền", r.note);
  if (r.items[0].roll === null) return join(`Cắt lỗi ${weight}`, r.note);
  return join(`${r.items.length} cây`, weight, r.restocked && "đã nhập lại kho", r.note);
}

/** Sổ nợ của một khách, cũ nhất trước, kèm số dư sau từng giao dịch. */
export function ledger(d: Data, customer: Customer): Entry[] {
  const mine = (x: { customerId: number }) => x.customerId === customer.id;
  const entries = [
    ...d.slips.filter(mine).map((s) => ({
      kind: "slip" as const,
      ...s,
      delta: s.total,
      detail: slipDetail(s),
    })),
    ...d.receipts.filter(mine).map((r) => ({
      kind: "receipt" as const,
      ...r,
      delta: -r.amount,
      detail: join(METHOD_LABEL[r.method], r.note),
    })),
    ...d.returns.filter(mine).map((r) => ({
      kind: "return" as const,
      ...r,
      delta: -r.amount,
      detail: returnDetail(r),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  let balance = customer.opening;
  return entries.map(({ kind, id, no, date, delta, detail }) => {
    balance += delta;
    return { kind, id, no, date, delta, balance, detail };
  });
}

export const balanceOf = (d: Data, customer: Customer) =>
  ledger(d, customer).at(-1)?.balance ?? customer.opening;

/** Tổng kết một khách: đã mua, đã trả tiền, đã trả hàng và còn nợ. */
export function summaryOf(d: Data, customer: Customer) {
  const entries = ledger(d, customer);
  const total = (kind: DocKind) =>
    entries.filter((e) => e.kind === kind).reduce((n, e) => n + Math.abs(e.delta), 0);
  return {
    entries,
    bought: total("slip"),
    paid: total("receipt"),
    returned: total("return"),
    balance: entries.at(-1)?.balance ?? customer.opening,
  };
}

/**
 * Ngày của khoản nợ cũ nhất chưa trả hết, coi tiền trả là trừ vào khoản cũ trước.
 * null = không nợ, "" = còn nợ từ đầu kỳ.
 */
export function owedSince(d: Data, customer: Customer) {
  const debts: { date: string; left: number }[] = [];
  let credit = Math.max(0, -customer.opening);
  if (customer.opening > 0) debts.push({ date: "", left: customer.opening });
  for (const e of ledger(d, customer)) {
    if (e.delta > 0) debts.push({ date: e.date, left: e.delta });
    else credit -= e.delta;
    while (credit > 0 && debts.length) {
      const paid = Math.min(credit, debts[0].left);
      debts[0].left -= paid;
      credit -= paid;
      if (debts[0].left === 0) debts.shift();
    }
  }
  return debts[0]?.date ?? null;
}

export const daysSince = (iso: string) =>
  Math.max(0, Math.round((Date.parse(today()) - Date.parse(iso)) / 86_400_000));

/** Nợ lâu hơn ngần này ngày thì đưa vào danh sách nhắc. */
export const LATE_DAYS = 30;

/** Khách còn khoản nợ quá hạn, khoản cũ nhất đứng trước. */
export function lateCustomers(d: Data) {
  return d.customers
    .map((customer) => ({
      customer,
      balance: balanceOf(d, customer),
      since: owedSince(d, customer),
    }))
    .filter(
      (r): r is typeof r & { since: string } =>
        r.balance > 0 && r.since !== null && (r.since === "" || daysSince(r.since) > LATE_DAYS),
    )
    .sort((a, b) => a.since.localeCompare(b.since) || b.balance - a.balance);
}

/** Số ký của một dòng trong phiếu đã được trả, gồm cả nguyên cây lẫn ký lẻ. */
export const returnedKg = (d: Data, slipId: number, line: number) =>
  sumKg(
    d.returns
      .filter((r) => r.slipId === slipId)
      .flatMap((r) => r.items.filter((i) => i.line === line).map((i) => i.kg)),
  );

/** Các mẻ nhuộm có trong một dòng phiếu. */
export const lotsOf = (d: Data, line: SlipLine) => [
  ...new Set(line.rolls.flatMap(({ rollId }) => d.rolls.find((r) => r.id === rollId)?.lot || [])),
];

/** Những cây trong phiếu đã được trả lại, dạng "dòng-cây". */
export const returnedKeys = (d: Data, slipId: number) =>
  new Set(
    d.returns
      .filter((r) => r.slipId === slipId)
      .flatMap((r) => r.items.map((i) => `${i.line}-${i.roll}`)),
  );

/** Giá gần nhất đã bán mặt hàng này, ưu tiên đúng khách đang chọn. */
export function lastPrice(d: Data, productId: number, customerId: number | null) {
  let any = 0;
  for (let i = d.slips.length - 1; i >= 0; i--) {
    const line = d.slips[i].lines.find((l) => l.productId === productId);
    if (!line) continue;
    if (d.slips[i].customerId === customerId) return line.price;
    any ||= line.price;
  }
  return any;
}

/** Màu hiển thị theo tên màu: lấy ở danh sách màu dùng chung, màu cũ chưa vào danh sách thì lấy ở mã hàng. */
export function knownColors(d: Data) {
  const map = new Map<string, string>();
  for (const p of d.products) for (const c of p.colors) map.set(c.name, c.hex);
  for (const c of d.palette) map.set(c.name, c.hex);
  return map;
}
