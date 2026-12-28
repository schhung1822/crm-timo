import { fold, kg as kgText, sumKg, today } from "./format";
import { inWarehouse, warehouseName } from "./places";
import type {
  Customer,
  Data,
  Product,
  Receipt,
  Return,
  ReturnItem,
  Roll,
  Slip,
  SlipLine,
} from "./types";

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

/** Lý do trả hàng để chọn; chọn lý do cuối thì phải ghi rõ ở ghi chú. */
export const RETURN_REASONS = ["Lỗi vải", "Sai màu, sai mã", "Giao dư", "Khách đổi ý", "Khác"];
export const OTHER_REASON = RETURN_REASONS[RETURN_REASONS.length - 1];

/** Lý do viết giữa câu: "lỗi vải". Rỗng khi chưa ghi hoặc chọn "Khác", lúc đó xem ghi chú. */
export const reasonText = (r: Pick<Return, "reason">) =>
  r.reason && r.reason !== OTHER_REASON ? r.reason.toLowerCase() : "";

/**
 * Món hàng trả này đã về lại tồn kho hay chưa. Cơ sở dữ liệu chưa chạy migration 0023 thì không có `rollId`, khi đó
 * cây nguyên theo cờ chung của phiếu (hồi đó ký lẻ không nhập kho).
 */
export const itemRestocked = (r: Pick<Return, "restocked">, i: ReturnItem) =>
  i.rollId === undefined ? r.restocked && i.roll !== null : i.rollId !== null;

/** "2 cây, cắt lẻ 2,5 kg": số hàng trong một hay nhiều phiếu trả. */
export function returnSize(items: ReturnItem[]) {
  const whole = items.filter((i) => i.roll !== null).length;
  const cut = sumKg(items.filter((i) => i.roll === null).map((i) => i.kg));
  return join(whole > 0 && `${whole} cây`, cut > 0 && `cắt lẻ ${kgText(cut)}`);
}

function returnDetail(r: Return) {
  if (!r.items.length) return join("Giảm tiền", reasonText(r), r.note);
  return join(
    returnSize(r.items),
    r.items.some((i) => i.roll !== null) && kgText(sumKg(r.items.map((i) => i.kg))),
    r.restocked && "đã nhập lại kho",
    reasonText(r),
    r.note,
  );
}

export type ReturnRow = {
  /** Một món trong dòng, để tra mã màu */
  item: ReturnItem;
  /** Số ký tính tiền của từng cây trả nguyên */
  rolls: number[];
  /** Số ký cắt trả lẻ */
  cut: number;
  kg: number;
  total: number;
};

/** Hàng trong một phiếu trả gộp theo dòng của phiếu xuất gốc, làm tròn tiền theo dòng như lúc tính `amount`. */
export function returnRows(r: Pick<Return, "items">): ReturnRow[] {
  return [...new Set(r.items.map((i) => i.line))].map((line) => {
    const items = r.items.filter((i) => i.line === line);
    const kg = sumKg(items.map((i) => i.kg));
    return {
      item: items[0],
      rolls: items.filter((i) => i.roll !== null).map((i) => i.kg),
      cut: sumKg(items.filter((i) => i.roll === null).map((i) => i.kg)),
      kg,
      total: Math.round(kg * items[0].price),
    };
  });
}

/** Trả từ phiếu nào, vì sao và hàng đã về kho nào, in trên phiếu trả hàng. */
export function returnNote(d: Data, r: Return) {
  if (r.slipId === null) return reasonText(r) ? `Lý do: ${reasonText(r)}.` : "";
  const out = r.items.filter((i) => !itemRestocked(r, i));
  const place = (r.warehouseId != null && warehouseName(d, r.warehouseId)) || "kho";
  return [
    `Trả từ phiếu ${d.slips.find((s) => s.id === r.slipId)?.no ?? ""}.`,
    reasonText(r) && `Lý do: ${reasonText(r)}.`,
    !out.length
      ? `Hàng đã nhập lại ${place}.`
      : out.length === r.items.length
        ? "Hàng không nhập lại kho."
        : `Hàng đã nhập lại ${place}, trừ ${[...new Set(out.map((i) => i.label))].join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Các phiếu trả hàng từ những phiếu xuất của một đơn. */
export function orderReturns(d: Data, orderId: number) {
  const slips = new Set(d.slips.filter((s) => s.orderId === orderId).map((s) => s.id));
  return slips.size ? d.returns.filter((r) => r.slipId !== null && slips.has(r.slipId)) : [];
}

/** Cây đang trong kho là hàng khách trả, theo mã cây; cây trả nhiều lần thì lấy lần sau cùng. */
export function returnedRolls(d: Data) {
  const map = new Map<number, Return>();
  for (const r of d.returns) for (const i of r.items) if (i.rollId != null) map.set(i.rollId, r);
  return map;
}

/** Nhãn ngắn trên ô cây trong kho: "Trả, lỗi vải". */
export const returnTag = (r: Return) => join("Trả", reasonText(r));

/**
 * Mã vải và màu trong kho nhận được một dòng hàng trả, hoặc null. Hàng giao thẳng không có cây trong kho: chỉ nhập
 * được khi tên hàng và màu trùng với một mã trong Bảng thông tin vải.
 */
export function returnTarget(d: Data, line: Pick<SlipLine, "productId" | "label" | "color">) {
  const label = fold(line.label.trim());
  const product =
    line.productId !== null
      ? d.products.find((p) => p.id === line.productId)
      : d.products.find(
          (p) => fold(p.code) === label || fold(`${p.code} ${p.fabric}`.trim()) === label,
        );
  const color = product?.colors.find((c) => fold(c.name) === fold(line.color.trim()));
  return product && color ? { product, color: color.name } : null;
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

/** Công nợ của một khách, chỉ tính phần thuộc các đơn trong sổ người xem. */
export type OwnDebt = {
  /** Tiền hàng đã xuất của các đơn đó mà khách chưa trả */
  left: number;
  /** Tiền cọc của những đơn chưa xuất hàng */
  deposit: number;
  /** Ngày xuất cũ nhất còn nợ; null = không còn nợ */
  since: string | null;
};
/** Mã khách → công nợ với đơn của mình; khách không còn gì với đơn của mình thì không có mặt. */
export type OwnDebts = Map<number, OwnDebt>;

/**
 * Công nợ gắn với các đơn trong `d.orders`, dùng cho nhân viên chỉ được thấy đơn của mình (máy chủ chỉ gửi những đơn
 * họ phụ trách). Tiền thu ghi cho đơn nào thì trừ vào đơn đó trước; tiền thu chung, giảm tiền và phần trả dư trừ dần
 * vào khoản nợ cũ nhất của khách, giống cách tính nợ quá hạn (`owedSince`).
 */
export function ownDebts(d: Data): OwnDebts {
  const own = new Set(d.orders.map((o) => o.id));
  const mine = (id: number | null) => id !== null && own.has(id);
  const out: OwnDebts = new Map();
  const related = new Set(
    [...d.slips, ...d.receipts].filter((x) => mine(x.orderId)).map((x) => x.customerId),
  );
  for (const c of d.customers) {
    if (!related.has(c.id)) continue;
    const debts = d.slips
      .filter((s) => s.customerId === c.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
      .map((s) => ({ slipId: s.id as number | null, orderId: s.orderId, date: s.date, left: s.total }));
    if (c.opening > 0) debts.unshift({ slipId: null, orderId: null, date: "", left: c.opening });
    let pool = Math.max(0, -c.opening);
    let deposit = 0;
    /** Trừ `amount` vào các khoản nợ theo thứ tự, trả về phần còn dư. */
    const settle = (list: typeof debts, amount: number) => {
      for (const x of list) {
        const cut = Math.min(x.left, amount);
        x.left -= cut;
        amount -= cut;
      }
      return amount;
    };
    for (const r of d.returns)
      if (r.customerId === c.id)
        pool += settle(r.slipId === null ? [] : debts.filter((x) => x.slipId === r.slipId), r.amount);
    for (const r of d.receipts) {
      if (r.customerId !== c.id) continue;
      const of = r.orderId === null ? [] : debts.filter((x) => x.orderId === r.orderId);
      // Đơn chưa xuất hàng thì tiền thu là tiền cọc, còn giữ cho đơn đó chứ chưa trừ vào khoản nợ khác.
      if (r.orderId !== null && !of.length) deposit += mine(r.orderId) ? r.amount : 0;
      else pool += settle(of, r.amount);
    }
    settle(debts, pool);
    const open = debts.filter((x) => mine(x.orderId) && x.left > 0);
    const left = open.reduce((n, x) => n + x.left, 0);
    if (left > 0 || deposit > 0) out.set(c.id, { left, deposit, since: open[0]?.date ?? null });
  }
  return out;
}

/**
 * Khách còn khoản nợ quá hạn, khoản cũ nhất đứng trước. Có `own` (người chỉ thấy đơn của mình) thì chỉ tính phần nợ
 * của các đơn đó.
 */
export function lateCustomers(d: Data, own: OwnDebts | null = null) {
  return d.customers
    .map((customer) => ({
      customer,
      balance: own ? (own.get(customer.id)?.left ?? 0) : balanceOf(d, customer),
      since: own ? (own.get(customer.id)?.since ?? null) : owedSince(d, customer),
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
