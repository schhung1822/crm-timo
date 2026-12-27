import {
  awaitingPayment,
  billed,
  findProduct,
  heldRolls,
  lineShipVnd,
  orderFx,
  orderReady,
} from "./orders";
import type { Data, Order, OrderLine } from "./types";

/**
 * Việc kế toán còn nợ trên một đơn đã báo nhà cung cấp: "cost" = chưa chốt nhà cung cấp hoặc giá nhập,
 * "fx" = hàng đã về mà tỷ giá vẫn là tạm tính. Đơn lấy hàng có sẵn trong kho thì không cần.
 */
export function costPending(d: Data, o: Order): "cost" | "fx" | null {
  if (!["reported", "gathered", "arrived"].includes(o.stage)) return null;
  if (heldRolls(d, o.id).length === 0 && orderReady(d, o)) return null;
  // Đơn lấy hàng trong kho đã xuất xong, chỉ còn chờ khách trả tiền.
  if (o.supplierId === null && awaitingPayment(d, o)) return null;
  if (o.supplierId === null || o.lines.some((l) => l.cost <= 0)) return "cost";
  if (o.stage === "arrived" && !o.fxFinal && o.lines.some((l) => l.costCny > 0 || l.shipCny > 0))
    return "fx";
  return null;
}

export const COST_PENDING_LABEL = { cost: "Chờ chốt giá nhập", fx: "Tỷ giá chưa chốt" } as const;

/** Số ký một cây khi chưa biết, dùng để ước tính đơn đặt theo cây mà tính giá theo ký. */
const FALLBACK_ROLL_KG = 20;

/** Số ký trung bình một cây của mã hàng: theo cây đã có trong sổ, chưa có thì theo cả kho. */
export function rollKgEstimate(d: Data, product: string) {
  const mean = (list: { kg: number }[]) => list.reduce((n, r) => n + r.kg, 0) / list.length;
  const found = findProduct(d, product);
  const mine = found ? d.rolls.filter((r) => r.productId === found.id) : [];
  if (mine.length) return mean(mine);
  return d.rolls.length ? mean(d.rolls) : FALLBACK_ROLL_KG;
}

/** Giá nhập một đơn vị bằng đồng: có giá tệ thì tính theo tỷ giá của đơn, không thì lấy giá đồng đã ghi. */
export const lineCostVnd = (d: Data, o: Pick<Order, "fxRate">, l: OrderLine) =>
  l.costCny > 0 ? Math.round(l.costCny * orderFx(d, o)) : l.cost;

export type Economics = {
  /** Doanh thu theo giá bán; null khi còn dòng chưa có giá bán hoặc chưa tính được số lượng */
  revenue: number | null;
  /** Giá vốn tiền vải; null khi còn dòng chưa có giá nhập hoặc chưa tính được số lượng */
  cost: number | null;
  /** Cước vận chuyển của các dòng đã tính được số lượng: cước tệ × tỷ giá của đơn */
  shipping: number;
  /** Chi phí khác (thuế, phí chuyển tiền…) */
  other: number;
  profit: number | null;
  /** Lãi trên doanh thu, 0 đến 1 */
  margin: number | null;
  /** Có dòng dùng số ký ước tính vì hàng chưa về để cân */
  estimated: boolean;
  /** Giá nhập hoặc cước tệ đang tính theo tỷ giá chưa chốt theo số thực trả */
  provisional: boolean;
  /** Lý do chưa tính được lãi */
  missing: "price" | "cost" | "qty" | null;
};

/** Doanh thu, giá vốn, cước vận chuyển và lãi tạm tính của một đơn. */
export function orderEconomics(d: Data, o: Order): Economics {
  let estimated = false;
  let revenue: number | null = 0;
  let cost: number | null = 0;
  let shipping = 0;
  let missing: Economics["missing"] = null;
  for (const l of o.lines) {
    let amount = billed(l);
    if (amount === null && l.unit === "roll" && l.per === "kg" && l.qty > 0) {
      amount = l.qty * rollKgEstimate(d, l.product);
      estimated = true;
    }
    if (!amount) {
      revenue = cost = null;
      missing = "qty";
      continue;
    }
    if (revenue !== null) {
      if (l.price > 0) revenue += Math.round(amount * l.price);
      else {
        revenue = null;
        missing ??= "price";
      }
    }
    if (cost !== null) {
      const unit = lineCostVnd(d, o, l);
      if (unit > 0) cost += Math.round(amount * unit);
      else {
        cost = null;
        missing ??= "cost";
      }
    }
    shipping += Math.round(amount * lineShipVnd(d, o, l));
  }
  if (!o.lines.length) revenue = cost = null;
  const profit =
    revenue !== null && cost !== null ? revenue - cost - shipping - o.otherCost : null;
  return {
    revenue,
    cost,
    shipping,
    other: o.otherCost,
    profit,
    margin: profit !== null && revenue ? profit / revenue : null,
    estimated,
    provisional: o.lines.some((l) => l.costCny > 0 || l.shipCny > 0) && !o.fxFinal,
    missing: profit === null ? (missing ?? "qty") : null,
  };
}

/** Cộng dồn các đơn của một tháng ("YYYY-MM") cho báo cáo lãi tạm tính. */
export function monthEconomics(d: Data, ym: string) {
  const orders = d.orders.filter((o) => o.date.startsWith(ym));
  const rows = orders.map((order) => ({ order, e: orderEconomics(d, order) }));
  const counted = rows.filter((r) => r.e.profit !== null);
  const sum = (pick: (e: Economics) => number | null) =>
    counted.reduce((n, r) => n + (pick(r.e) ?? 0), 0);
  const revenue = sum((e) => e.revenue);
  const profit = sum((e) => e.profit);
  return {
    rows,
    counted,
    revenue,
    cost: sum((e) => e.cost),
    shipping: sum((e) => e.shipping),
    other: sum((e) => e.other),
    profit,
    margin: revenue ? profit / revenue : null,
    /** Đơn chưa tính được lãi, theo lý do */
    waiting: {
      cost: rows.filter((r) => r.e.missing === "cost").length,
      price: rows.filter((r) => r.e.missing === "price").length,
      qty: rows.filter((r) => r.e.missing === "qty").length,
    },
    estimated: counted.filter((r) => r.e.estimated).length,
    provisional: counted.filter((r) => r.e.provisional).length,
  };
}

/** Doanh số và lãi các đơn của một người phụ trách trong một tháng. */
export type StaffSales = {
  /** Tài khoản phụ trách; null = các đơn chưa giao cho ai */
  staffId: number | null;
  /** Số đơn đặt trong tháng */
  orders: number;
  /** Doanh số: tổng giá bán của các đơn đã tính được */
  revenue: number;
  /** Số đơn chưa tính được doanh số vì thiếu giá bán hoặc số lượng */
  unpriced: number;
  /** Số đơn mà doanh số dùng số ký ước tính (đặt theo cây, hàng chưa về để cân) */
  estimated: number;
  /** Lãi tạm tính của các đơn đủ giá bán và giá nhập */
  profit: number;
  /** Doanh thu của riêng các đơn đã tính được lãi, để ra tỷ lệ lãi */
  costed: number;
  /** Số đơn đã tính được lãi */
  counted: number;
};

/**
 * Doanh số và lãi theo người phụ trách đơn, cho các đơn đặt trong tháng `ym` ("YYYY-MM"), doanh số cao
 * trước; dòng "chưa giao cho ai" luôn đứng cuối. Cùng cách tính với `monthEconomics`.
 */
export function staffSales(d: Data, ym: string): StaffSales[] {
  const map = new Map<number | null, StaffSales>();
  for (const o of d.orders) {
    if (!o.date.startsWith(ym)) continue;
    const e = orderEconomics(d, o);
    const row = map.get(o.staffId) ?? {
      staffId: o.staffId,
      orders: 0,
      revenue: 0,
      unpriced: 0,
      estimated: 0,
      profit: 0,
      costed: 0,
      counted: 0,
    };
    row.orders++;
    if (e.revenue === null) row.unpriced++;
    else {
      row.revenue += e.revenue;
      if (e.estimated) row.estimated++;
    }
    if (e.profit !== null) {
      row.profit += e.profit;
      row.costed += e.revenue ?? 0;
      row.counted++;
    }
    map.set(o.staffId, row);
  }
  return [...map.values()].sort(
    (a, b) =>
      Number(a.staffId === null) - Number(b.staffId === null) ||
      b.revenue - a.revenue ||
      b.profit - a.profit,
  );
}

/** Bỏ phần lãi khỏi số liệu gửi cho người không được xem giá nhập. */
export const withoutProfit = (rows: StaffSales[]): StaffSales[] =>
  rows.map((r) => ({ ...r, profit: 0, costed: 0, counted: 0 }));
