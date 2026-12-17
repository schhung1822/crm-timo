import { docNo, need, nextId } from "./actions";
import type { Data, Label, Order, OrderLine, Stage, Unit } from "./types";

export const STAGES: { id: Stage; label: string }[] = [
  { id: "new", label: "Lên đơn" },
  { id: "reported", label: "Báo đơn xuất hàng" },
  { id: "gathered", label: "Đã gom" },
  { id: "arrived", label: "Đã về chờ thanh toán" },
  { id: "done", label: "Hoàn thành" },
];

export const stageLabel = (id: Stage) => STAGES.find((s) => s.id === id)!.label;
export const nextStage = (id: Stage) => STAGES[STAGES.findIndex((s) => s.id === id) + 1];

export const UNIT_LABEL: Record<Unit, string> = { roll: "cây", kg: "kg", m: "m" };

const qtyFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
export const qtyNum = (n: number) => qtyFormat.format(n);

/** Đọc số lượng gõ tay: "2.000" là hai nghìn, "2,5" và "2.5" là hai rưỡi. NaN nếu không đọc được. */
export function parseQty(text: string) {
  const t = text.trim();
  if (!t) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : NaN;
}

/** Số ký/mét dùng để tính tiền; null khi đặt theo cây mà chưa có số thực về. */
const billed = (l: OrderLine) => (l.unit === l.per ? l.qty : l.actual || null);

export function orderLineTotal(l: OrderLine) {
  const amount = billed(l);
  return amount && l.price ? Math.round(amount * l.price) : null;
}

/** Tổng tiền đơn; null khi còn dòng chưa đủ số để tính. */
export function orderTotal(o: Pick<Order, "lines">) {
  let sum = 0;
  for (const l of o.lines) {
    const total = orderLineTotal(l);
    if (total === null) return null;
    sum += total;
  }
  return o.lines.length ? sum : null;
}

export const orderLineText = (l: OrderLine) =>
  [l.product, l.color, l.qty > 0 && `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}`]
    .filter(Boolean)
    .join(", ");

/** Lúc đơn vào trạng thái hiện tại, để đơn mới chuyển nằm trên cùng. */
export const movedAt = (o: Order) => o.log.findLast((x) => x.stage)?.at ?? "";

const now = () => new Date().toISOString();

export type OrderInput = Omit<Order, "id" | "no" | "log">;

function clean(input: OrderInput): OrderInput {
  const customer = input.customer.trim();
  need(customer, "Chưa nhập tên khách hàng.");
  need(input.date, "Chưa chọn ngày đặt.");
  const lines = input.lines
    .map((l) => ({ ...l, product: l.product.trim(), color: l.color.trim() }))
    .filter((l) => l.product || l.color || l.qty || l.price);
  for (const l of lines) {
    need(l.product, "Có dòng chưa nhập sản phẩm.");
    need(
      !Number.isNaN(l.qty) && !Number.isNaN(l.actual),
      `${l.product}: số lượng chưa đúng. Ví dụ 2, 110,5 hoặc 2.000.`,
    );
  }
  return { ...input, customer, lines, note: input.note.trim() };
}

export function createOrder(d: Data, input: OrderInput) {
  const order: Order = {
    ...clean(input),
    id: nextId(d),
    no: docNo("DH", ++d.seq.order),
    log: [{ at: now(), stage: input.stage }],
  };
  d.orders.push(order);
  return order;
}

function find(d: Data, id: number) {
  const order = d.orders.find((o) => o.id === id);
  need(order, "Không tìm thấy đơn này.");
  return order;
}

export function updateOrder(d: Data, id: number, input: OrderInput) {
  const order = find(d, id);
  const next = clean(input);
  if (next.stage !== order.stage) order.log.push({ at: now(), stage: next.stage });
  return Object.assign(order, next);
}

export function moveOrder(d: Data, id: number, stage: Stage) {
  const order = find(d, id);
  if (order.stage === stage) return order;
  order.stage = stage;
  order.log.push({ at: now(), stage });
  return order;
}

export function commentOrder(d: Data, id: number, text: string) {
  need(text.trim(), "Chưa nhập ghi chú.");
  find(d, id).log.push({ at: now(), text: text.trim() });
}

export function deleteOrder(d: Data, id: number) {
  const order = find(d, id);
  d.orders = d.orders.filter((o) => o !== order);
  return order;
}

/** Ghi lại danh sách nhãn; nhãn có id = 0 là nhãn mới, nhãn bị bỏ thì gỡ khỏi mọi đơn. */
export function saveLabels(d: Data, labels: Label[]) {
  for (const l of labels) need(l.name.trim(), "Có nhãn chưa đặt tên.");
  d.labels = labels.map((l) => ({ ...l, name: l.name.trim(), id: l.id || nextId(d) }));
  const ids = new Set(d.labels.map((l) => l.id));
  for (const o of d.orders) o.labels = o.labels.filter((id) => ids.has(id));
  return true;
}
