import { colorText } from "./fabrics";
import { addMonths, daysInMonth, today } from "./format";
import {
  awaitingPayment,
  heldRolls,
  isWaiting,
  movedAt,
  orderReady,
  orderTotal,
  STAGES,
} from "./orders";
import { balanceOf, canTake, daysSince, type OwnDebts } from "./queries";
import type { Data, Order, Stage } from "./types";

/** Số liệu của trang Tổng quan. Chỉ tính toán, không đụng giao diện, để kiểm tra riêng được. */

/** Một ngày trên biểu đồ cộng dồn: null = tháng đó không có ngày này, hoặc ngày chưa tới. */
export type PacePoint = { day: number; now: number | null; before: number | null };

const dayOf = (iso: string) => Number(iso.slice(8, 10));

/** Tổng `pick` của các dòng thuộc tháng `ym`, tính đến hết ngày `upTo`. */
function sumTo<T extends { date: string }>(
  rows: T[],
  ym: string,
  upTo: number,
  pick: (x: T) => number,
) {
  return rows.reduce(
    (n, x) => (x.date.startsWith(ym) && dayOf(x.date) <= upTo ? n + pick(x) : n),
    0,
  );
}

/**
 * Tháng này so với cùng kỳ tháng trước: hàng xuất và tiền thu tính đến hôm nay,
 * kèm đường cộng dồn hàng xuất từng ngày của hai tháng.
 */
export function monthPace(d: Data, now = today()) {
  const ym = now.slice(0, 7);
  const prev = addMonths(ym, -1);
  const day = dayOf(now);
  const prevLength = daysInMonth(prev);
  // Hôm nay là ngày 31 mà tháng trước chỉ có 30 ngày thì so với cả tháng trước.
  const prevDay = Math.min(day, prevLength);
  const span = Math.max(daysInMonth(ym), prevLength);

  const daily = (m: string) => {
    const out = Array<number>(span + 1).fill(0);
    for (const s of d.slips) if (s.date.startsWith(m)) out[dayOf(s.date)] += s.total;
    return out;
  };
  const a = daily(ym);
  const b = daily(prev);
  let runA = 0;
  let runB = 0;
  const points: PacePoint[] = Array.from({ length: span }, (_, i) => {
    runA += a[i + 1];
    runB += b[i + 1];
    return {
      day: i + 1,
      now: i + 1 <= day ? runA : null,
      before: i + 1 <= prevLength ? runB : null,
    };
  });

  return {
    ym,
    prev,
    day,
    points,
    sold: sumTo(d.slips, ym, day, (s) => s.total),
    soldBefore: sumTo(d.slips, prev, prevDay, (s) => s.total),
    collected: sumTo(d.receipts, ym, day, (r) => r.amount),
    collectedBefore: sumTo(d.receipts, prev, prevDay, (r) => r.amount),
  };
}

/** Phần trăm thay đổi so với kỳ trước, làm tròn; null khi kỳ trước không có số để so. */
export const changePct = (now: number, before: number) =>
  before > 0 ? Math.round(((now - before) / before) * 100) : null;

/** Tổng tiền khách đang nợ và số khách còn nợ; có `own` thì chỉ tính phần nợ của các đơn mình phụ trách. */
export function receivable(d: Data, own: OwnDebts | null = null) {
  const owed = (
    own ? [...own.values()].map((x) => x.left) : d.customers.map((c) => balanceOf(d, c))
  ).filter((b) => b > 0);
  return { total: owed.reduce((n, b) => n + b, 0), customers: owed.length };
}

/** Ngày đơn vào bước hiện tại (chưa chuyển bước lần nào thì lấy ngày lên đơn). */
export const stageSince = (o: Order) => (movedAt(o) || o.date).slice(0, 10);

/** Các bước của đơn còn đang chạy, kèm số đơn và số ngày đơn nằm lâu nhất ở bước đó. */
export function pipeline(d: Data) {
  const open = d.orders.filter((o) => o.stage !== "done");
  const steps = STAGES.filter((s) => s.id !== "done").map((s) => {
    const orders = open.filter((o) => o.stage === s.id);
    return {
      id: s.id as Stage,
      label: s.label,
      count: orders.length,
      oldest: orders.length ? Math.max(...orders.map((o) => daysSince(stageSince(o)))) : 0,
    };
  });
  return {
    steps,
    open: open.length,
    /** Giá bán tạm tính của các đơn đã đủ giá và số lượng */
    value: open.reduce((n, o) => n + (orderTotal(o) ?? 0), 0),
  };
}

/** Đơn đứng yên từ ngần này ngày thì nhắc hối nhà cung cấp. */
export const STUCK_DAYS = 3;

/** Đơn có hàng trong kho (giữ riêng hoặc kho có sẵn), hoặc đã về mà chưa nhập kho. */
export function ordersToShip(d: Data) {
  return d.orders
    .filter((o) => o.stage !== "done" && !awaitingPayment(d, o))
    .map((order) => ({
      order,
      held: heldRolls(d, order.id).length,
      ready: orderReady(d, order),
    }))
    .filter((x) => x.held > 0 || x.ready || x.order.stage === "arrived");
}

/** Đơn đã xuất hàng mà chưa có ảnh khách thanh toán để hoàn thành, chờ lâu nhất trước. */
export function unpaidOrders(d: Data) {
  return d.orders
    .filter((o) => awaitingPayment(d, o))
    .map((order) => ({ order, days: daysSince(stageSince(order)) }))
    .sort((a, b) => b.days - a.days);
}

/** Đơn còn chờ nhà cung cấp và đã đứng yên quá lâu, lâu nhất trước. */
export function stuckOrders(d: Data, shipping: Set<number>) {
  return d.orders
    .filter((o) => o.stage !== "done" && isWaiting(o) && !shipping.has(o.id))
    .map((order) => ({ order, days: daysSince(stageSince(order)) }))
    .filter((x) => x.days >= STUCK_DAYS)
    .sort((a, b) => b.days - a.days);
}

/**
 * Tồn kho theo từng màu của từng mã, tách hai nhóm: `low` còn hàng nhưng ở mức báo sắp hết,
 * `out` đã hết hẳn. Xưởng bán theo đơn đặt nên màu hết hàng là chuyện thường, chỉ nhóm `low` mới cần để ý.
 */
export function lowStock(d: Data) {
  const rows = d.products.flatMap((p) =>
    p.colors.map((c) => ({
      key: `${p.id}-${c.name}`,
      product: `${p.code} ${p.fabric}`,
      color: colorText(d, p, c.name),
      hex: c.hex,
      left: d.rolls.filter((r) => r.productId === p.id && r.color === c.name && canTake(r)).length,
    })),
  );
  return {
    low: rows
      .filter((x) => x.left > 0 && x.left <= d.settings.lowRolls)
      .sort((a, b) => a.left - b.left || a.product.localeCompare(b.product, "vi")),
    out: rows.filter((x) => x.left === 0).length,
  };
}

/** Lời chào theo giờ trên máy người dùng. */
export function greeting(hour = new Date().getHours()) {
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

/** "Thứ Ba, 22/12/2026" từ ngày dạng "YYYY-MM-DD". */
export function weekdayDate(iso: string) {
  const [y, m, day] = iso.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, day).getDay()]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${y}`;
}
