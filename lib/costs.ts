import { fold } from "./format";
import type { Commit } from "./sync";
import type { Data, Order, OrderLine, Payment, Product, Roll, Slip } from "./types";

/**
 * Giá nhập, cước vận chuyển và mọi số suy ra được lãi chỉ dành cho quản lý và kế toán (`seesCost` trong
 * lib/permissions.ts). Với vai trò khác, máy chủ xoá các số này trước khi gửi sổ (`hideCosts`), và khi họ lưu thì
 * lấy lại số thật đang có trong sổ thay cho số 0 họ gửi lên (`restoreCosts`). Hai việc luôn đi cùng nhau.
 *
 * Nhà cung cấp, đơn vị vận chuyển và tỷ giá của đơn vẫn gửi đi (giao diện không hiện): các đơn tách cần chúng để biết
 * có gộp lại được không, và không có giá nhập thì chúng không nói lên lãi.
 */
export function hideCosts(d: Data) {
  for (const p of d.products) {
    p.costCny = 0;
    p.supplierId = null;
  }
  for (const r of d.rolls) r.cost = 0;
  for (const o of d.orders) {
    o.otherCost = 0;
    for (const l of o.lines) l.cost = l.costCny = l.shipCny = 0;
  }
  // Phiếu chi vẫn phải có mặt: đơn đã trả tiền nhà cung cấp thì không được xoá, và đơn tách gộp lại thì phiếu đi theo.
  for (const p of d.payments) {
    p.amount = 0;
    p.note = "";
  }
}

/** Phần sổ đang lưu cần để lấy lại số thật cho một lần lưu. */
export type SavedCosts = {
  /** Các đơn có trong lần lưu (kể cả đơn bị xoá) và mọi đơn cùng nhóm tách với chúng */
  orders: Order[];
  rolls: Roll[];
  payments: Payment[];
  /** Phiếu xuất của các phiếu trả hàng ghi trong lần lưu này */
  slips: Slip[];
  products: Pick<Product, "id" | "code">[];
};

type Costs = Pick<OrderLine, "cost" | "costCny" | "shipCny">;

const key = (s: string) => fold(String(s ?? "").trim());
const sameGoods = (a: OrderLine, b: OrderLine) =>
  key(a.product) === key(b.product) && key(a.color) === key(b.color);
const sameTerms = (a: OrderLine, b: OrderLine) =>
  a.unit === b.unit && a.per === b.per && a.price === b.price;
const sameNumbers = (a: OrderLine, b: OrderLine) =>
  sameTerms(a, b) && a.qty === b.qty && a.actual === b.actual;

const total = (lines: OrderLine[]) => lines.reduce((n, l) => n + (l.qty || 0), 0);

const costsOf = (l?: OrderLine): Costs => ({
  cost: l?.cost ?? 0,
  costCny: l?.costCny ?? 0,
  shipCny: l?.shipCny ?? 0,
});

/** Bình quân theo số lượng của các dòng gộp làm một, để tổng tiền vải và cước không đổi. */
function blend(lines: OrderLine[]): Costs {
  const weights = lines.map((l) => (l.unit === l.per ? l.qty : l.actual) || l.qty || 1);
  const all = weights.reduce((n, w) => n + w, 0);
  const mean = (k: keyof Costs) =>
    lines.every((l) => l[k] === lines[0][k])
      ? (lines[0][k] ?? 0)
      : lines.reduce((n, l, i) => n + (l[k] ?? 0) * weights[i], 0) / all;
  return { cost: Math.round(mean("cost")), costCny: mean("costCny"), shipCny: mean("shipCny") };
}

/** Điền lại giá nhập và cước cho các dòng gửi lên, dò theo mã vải và màu trong `saved`. */
function restoreLines(lines: OrderLine[], saved: OrderLine[], how: "edit" | "rename" | "join") {
  const taken = new Set<number>();
  const from = lines.map((l, i) => {
    if (how === "rename") return saved[i];
    if (how === "join" || !saved[i] || !sameGoods(l, saved[i])) return undefined;
    taken.add(i);
    return saved[i];
  });
  lines.forEach((l, i) => {
    if (how === "join") {
      const parts = saved.filter((x) => sameGoods(x, l) && sameTerms(x, l));
      if (parts.length) return void Object.assign(l, blend(parts));
    }
    let was = from[i];
    if (!was) {
      const free = saved.findIndex((x, at) => !taken.has(at) && sameGoods(x, l));
      if (free >= 0) taken.add(free);
      was = saved[free] ?? saved.find((x) => sameGoods(x, l));
    }
    Object.assign(l, costsOf(was));
    // Cước ghi theo mã vải, nên màu mới thêm của mã đang có cước thì mang cùng giá cước.
    if (!was) l.shipCny = saved.find((x) => key(x.product) === key(l.product) && x.shipCny > 0)?.shipCny ?? 0;
  });
}

/**
 * Lấy lại các số `hideCosts` đã xoá cho một lần lưu của người không được xem chúng, sửa thẳng vào `tables`. Số họ gửi
 * lên luôn bị bỏ qua. Dòng hàng mới thì chưa có giá nhập (đơn thành "Chờ chốt giá nhập"), cây mới lấy giá nhập của
 * dòng đơn hoặc của các cây khách vừa trả.
 */
export function restoreCosts(tables: Commit["tables"], saved: SavedCosts) {
  const rows = <T,>(k: keyof Commit["tables"]) => (tables[k]?.upsert ?? []) as unknown as T[];
  const byId = <T extends { id: number }>(list: T[]) => new Map(list.map((x) => [x.id, x]));

  const oldOrders = byId(saved.orders);
  const orders = rows<Order>("orders");
  const removed = new Set(tables.orders?.remove ?? []);
  // Đổi mã vải hoặc tên màu ở Bảng thông tin vải thì chữ trên các dòng đơn đổi theo, còn các số giữ nguyên.
  const renaming = rows("products").length > 0 || rows("palette").length > 0;
  for (const o of orders) {
    const lines = Array.isArray(o.lines) ? o.lines : [];
    const was = oldOrders.get(o.id);
    if (was) {
      // Đơn tách mất đi mà đơn gốc nhiều hàng lên: vừa gộp lại. Đơn gốc không thêm hàng thì đơn tách chỉ bị xoá.
      const joined =
        total(lines) > total(was.lines)
          ? saved.orders.filter((x) => removed.has(x.id) && x.splitFrom === o.id)
          : [];
      const renamed =
        renaming &&
        lines.length === was.lines.length &&
        lines.every((l, i) => sameNumbers(l, was.lines[i]));
      restoreLines(
        lines,
        [was, ...joined].flatMap((x) => x.lines),
        joined.length ? "join" : renamed ? "rename" : "edit",
      );
      o.otherCost = [was, ...joined].reduce((n, x) => n + (x.otherCost ?? 0), 0);
      continue;
    }
    // Đơn vừa tách ra: giá lấy của đơn bị tách, là đơn cùng nhóm cũng được sửa trong lần lưu này.
    const family =
      o.splitFrom == null
        ? []
        : saved.orders.filter((x) => x.id === o.splitFrom || x.splitFrom === o.splitFrom);
    const touched = family.filter((x) => orders.some((y) => y.id === x.id));
    const rest = family.filter((x) => !touched.includes(x));
    restoreLines(lines, [...touched, ...rest].flatMap((x) => x.lines), "edit");
    o.otherCost = 0;
  }

  const oldRolls = byId(saved.rolls);
  const codes = new Map(
    [...saved.products, ...rows<Product>("products")].map((p) => [p.id, key(p.code)]),
  );
  const slips = byId(saved.slips);
  const sentOrders = byId(orders);
  const returnedFrom = new Map(
    rows<Data["returns"][number]>("returns").flatMap((r) =>
      (r.items ?? []).map((i) => [i.rollId, slips.get(r.slipId ?? 0)?.lines[i.line]] as const),
    ),
  );
  for (const r of rows<Roll>("rolls")) {
    const was = oldRolls.get(r.id);
    const line = returnedFrom.get(r.id);
    if (was) r.cost = was.cost ?? 0;
    else if (line) {
      // Hàng khách cắt trả: bình quân các cây của dòng phiếu đó, như `createReturn`.
      const parts = line.rolls.flatMap(({ rollId, kg }) => {
        const cost = oldRolls.get(rollId ?? 0)?.cost ?? 0;
        return cost > 0 ? [{ kg, cost }] : [];
      });
      const weight = parts.reduce((n, x) => n + x.kg, 0);
      r.cost = weight ? Math.round(parts.reduce((n, x) => n + x.kg * x.cost, 0) / weight) : 0;
    } else {
      // Hàng về của đơn: giá nhập của dòng đơn cùng mã và màu, như `receiveOrder`.
      const order = sentOrders.get(r.orderId ?? 0) ?? oldOrders.get(r.orderId ?? 0);
      const mine = (order?.lines ?? []).filter(
        (l) => l.per === "kg" && key(l.product) === codes.get(r.productId),
      );
      r.cost = (mine.find((l) => key(l.color) === key(r.color)) ?? mine[0])?.cost ?? 0;
    }
  }

  const oldPayments = byId(saved.payments);
  for (const p of rows<Payment>("payments")) {
    const was = oldPayments.get(p.id);
    if (was) Object.assign(p, { amount: was.amount, note: was.note });
  }
}
