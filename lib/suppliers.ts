import { docNo, need, nextId } from "./actions";
import { fold } from "./format";
import { orderCost, orderLineText, PAYER_LABEL } from "./orders";
import { METHOD_LABEL } from "./queries";
import type { Data, Order, Payment, Supplier } from "./types";

export function saveSupplier(d: Data, id: number | null, input: Omit<Supplier, "id">) {
  const name = input.name.trim();
  need(name, "Chưa nhập tên nhà cung cấp.");
  need(
    !d.suppliers.some((s) => s.id !== id && fold(s.name) === fold(name)),
    `Đã có nhà cung cấp tên "${name}".`,
  );
  const clean = { name, phone: input.phone.trim(), note: input.note.trim() };
  const existing = d.suppliers.find((s) => s.id === id);
  if (existing) return Object.assign(existing, clean);
  const supplier = { id: nextId(d), ...clean };
  d.suppliers.push(supplier);
  return supplier;
}

export function deleteSupplier(d: Data, id: number) {
  const used =
    d.orders.some((o) => o.supplierId === id) || d.payments.some((p) => p.supplierId === id);
  need(!used, "Nhà cung cấp đã có đơn hoặc đã trả tiền nên không xoá được.");
  d.suppliers = d.suppliers.filter((s) => s.id !== id);
  // Mã vải đang ghi nhà cung cấp này thì chỉ mất lựa chọn đó.
  for (const p of d.products) if (p.supplierId === id) p.supplierId = null;
}

export function createPayment(d: Data, input: Omit<Payment, "id" | "no">) {
  need(
    d.suppliers.some((s) => s.id === input.supplierId),
    "Chưa chọn nhà cung cấp.",
  );
  need(input.amount > 0, "Chưa nhập số tiền trả.");
  need(input.date, "Chưa chọn ngày trả.");
  const order = d.orders.find((o) => o.id === input.orderId);
  need(
    input.orderId === null || order?.supplierId === input.supplierId,
    "Đơn này không đặt ở nhà cung cấp đã chọn.",
  );
  const payment = {
    ...input,
    note: input.note.trim(),
    id: nextId(d),
    no: docNo("PC", ++d.seq.payment),
  };
  d.payments.push(payment);
  return payment;
}

/** Đơn đã báo cho nhà cung cấp mới tính là nợ; đơn còn ở cột "Lên đơn" thì chưa. */
const owes = (o: Order) => o.stage !== "new";

export type SupplierEntry = {
  kind: "order" | "payment";
  id: number;
  no: string;
  date: string;
  /** Dương = nợ nhà cung cấp thêm, âm = đã trả */
  delta: number;
  balance: number;
  detail: string;
  /** Đơn có giá nhập nhưng chưa đủ số ký để tính tiền */
  pending: boolean;
};

const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(", ");

/** Sổ nợ với một nhà cung cấp, cũ nhất trước. */
export function supplierLedger(d: Data, supplier: Supplier): SupplierEntry[] {
  const entries = [
    ...d.orders
      .filter((o) => o.supplierId === supplier.id && owes(o))
      .map((o) => {
        const cost = orderCost(o);
        return {
          kind: "order" as const,
          id: o.id,
          no: o.no,
          date: o.date,
          delta: cost ?? 0,
          pending: cost === null,
          detail: join(o.customer, ...o.lines.map(orderLineText)),
        };
      }),
    ...d.payments
      .filter((p) => p.supplierId === supplier.id)
      .map((p) => ({
        kind: "payment" as const,
        id: p.id,
        no: p.no,
        date: p.date,
        delta: -p.amount,
        pending: false,
        detail: join(
          PAYER_LABEL[p.source],
          METHOD_LABEL[p.method],
          d.orders.find((o) => o.id === p.orderId)?.no,
          p.note,
        ),
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  let balance = 0;
  return entries.map((e) => ({ ...e, balance: (balance += e.delta) }));
}

export function supplierSummary(d: Data, supplier: Supplier) {
  const entries = supplierLedger(d, supplier);
  const orders = entries.filter((e) => e.kind === "order");
  const mine = d.payments.filter((p) => p.supplierId === supplier.id);
  const sum = (list: Payment[]) => list.reduce((n, p) => n + p.amount, 0);
  return {
    entries,
    orders: orders.length,
    bought: orders.reduce((n, e) => n + e.delta, 0),
    paid: sum(mine),
    /** Phần xưởng đã bỏ tiền ra trả */
    advanced: sum(mine.filter((p) => p.source === "shop")),
    balance: entries.at(-1)?.balance ?? 0,
    pending: orders.filter((e) => e.pending).length,
  };
}

/** Tiền vải của một đơn: phải trả, đã trả và ai trả. */
export function orderPayable(d: Data, order: Order) {
  const mine = d.payments.filter((p) => p.orderId === order.id);
  const sum = (list: Payment[]) => list.reduce((n, p) => n + p.amount, 0);
  const cost = orderCost(order);
  return {
    cost,
    paid: sum(mine),
    byShop: sum(mine.filter((p) => p.source === "shop")),
    byCustomer: sum(mine.filter((p) => p.source === "customer")),
    left: cost === null ? null : cost - sum(mine),
  };
}
