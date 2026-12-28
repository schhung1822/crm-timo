import { docNo, need, nextId } from "./actions";
import { orderLineFull } from "./fabrics";
import { fold } from "./format";
import { orderCny, orderCost, orderFx, orderShipping, partyKind, PAYER_LABEL } from "./orders";
import { METHOD_LABEL } from "./queries";
import type { Data, Order, PartyKind, Payment, Supplier } from "./types";

/**
 * Hai loại bên mà xưởng phải trả tiền, cùng nằm trong `Data.suppliers`:
 *   - "fabric": nhà cung cấp vải. Nợ là tiền vải của các đơn đặt ở đó (`Order.supplierId`).
 *   - "shipping": đơn vị vận chuyển. Nợ là cước của các đơn họ chở (`Order.carrierId`).
 * Cả hai dùng chung phiếu chi (`Payment`) và chung một cách tính sổ nợ ở dưới.
 */
export const PARTY_KINDS: PartyKind[] = ["fabric", "shipping"];

/** Chữ trên giao diện cho từng loại. */
export const PARTY_LABEL: Record<
  PartyKind,
  { title: string; one: string; owed: string; entry: string }
> = {
  fabric: { title: "Nhà cung cấp", one: "nhà cung cấp", owed: "tiền vải", entry: "Đặt hàng" },
  shipping: {
    title: "Đơn vị vận chuyển",
    one: "đơn vị vận chuyển",
    owed: "cước vận chuyển",
    entry: "Cước vận chuyển",
  },
};

export const partiesOf = (d: Data, kind: PartyKind) => d.suppliers.filter((s) => s.kind === kind);

/** Bên của một loại mà đơn đang gắn với: nhà cung cấp vải, hoặc đơn vị vận chuyển. */
const linked = (o: Pick<Order, "supplierId" | "carrierId">, kind: PartyKind) =>
  kind === "shipping" ? o.carrierId : o.supplierId;

/** Các đơn gắn với một nhà cung cấp hoặc đơn vị vận chuyển. */
export const ordersOfParty = (d: Data, party: Pick<Supplier, "id" | "kind">) =>
  d.orders.filter((o) => linked(o, party.kind) === party.id);

/**
 * Thêm hoặc sửa một nhà cung cấp hay đơn vị vận chuyển. Loại chỉ chọn lúc thêm (`input.kind`, mặc định là nhà cung
 * cấp vải); đã có đơn và công nợ theo loại đó nên sửa thì giữ nguyên loại. Tên không trùng trong cùng một loại.
 */
export function saveSupplier(
  d: Data,
  id: number | null,
  input: Omit<Supplier, "id" | "kind"> & { kind?: PartyKind },
) {
  const existing = d.suppliers.find((s) => s.id === id);
  const kind = existing?.kind ?? input.kind ?? "fabric";
  const label = PARTY_LABEL[kind].one;
  const name = input.name.trim();
  need(name, `Chưa nhập tên ${label}.`);
  need(
    !d.suppliers.some((s) => s.id !== id && s.kind === kind && fold(s.name) === fold(name)),
    `Đã có ${label} tên "${name}".`,
  );
  const clean = { name, phone: input.phone.trim(), note: input.note.trim() };
  if (existing) return Object.assign(existing, clean);
  const supplier: Supplier = { id: nextId(d), ...clean, kind };
  d.suppliers.push(supplier);
  return supplier;
}

export function deleteSupplier(d: Data, id: number) {
  const used =
    d.orders.some((o) => o.supplierId === id || o.carrierId === id) ||
    d.payments.some((p) => p.supplierId === id);
  need(
    !used,
    `${PARTY_LABEL[partyKind(d, id)].title} đã có đơn hoặc đã trả tiền nên không xoá được.`,
  );
  d.suppliers = d.suppliers.filter((s) => s.id !== id);
  // Mã vải đang ghi nhà cung cấp này thì chỉ mất lựa chọn đó.
  for (const p of d.products) if (p.supplierId === id) p.supplierId = null;
}

/** Ghi một lần trả tiền: tiền vải cho nhà cung cấp, hoặc cước cho đơn vị vận chuyển (theo loại của bên nhận). */
export function createPayment(d: Data, input: Omit<Payment, "id" | "no">) {
  const party = d.suppliers.find((s) => s.id === input.supplierId);
  need(party, "Chưa chọn nhà cung cấp hoặc đơn vị vận chuyển để trả tiền.");
  need(input.amount > 0, "Chưa nhập số tiền trả.");
  need(input.date, "Chưa chọn ngày trả.");
  const order = d.orders.find((o) => o.id === input.orderId);
  need(
    input.orderId === null || (order && linked(order, party.kind) === party.id),
    party.kind === "shipping"
      ? "Đơn này không đi qua đơn vị vận chuyển đã chọn."
      : "Đơn này không đặt ở nhà cung cấp đã chọn.",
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

/** Số tiền một đơn làm phát sinh với một loại bên: tiền vải hoặc cước; null khi chưa đủ số ký để tính. */
const owedBy = (d: Data, o: Order, kind: PartyKind) =>
  kind === "shipping" ? orderShipping(d, o) : orderCost(o);

export type SupplierEntry = {
  kind: "order" | "payment";
  id: number;
  no: string;
  date: string;
  /** Dương = nợ thêm, âm = đã trả */
  delta: number;
  /** Tiền tệ của đơn, để đối soát; null với lần trả tiền và đơn chưa đủ giá tệ */
  cny: number | null;
  balance: number;
  detail: string;
  /** Đơn có giá nhập (hoặc cước) nhưng chưa đủ số ký để tính tiền */
  pending: boolean;
};

const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(", ");

/** Sổ nợ với một nhà cung cấp hoặc một đơn vị vận chuyển, cũ nhất trước. */
export function supplierLedger(d: Data, supplier: Supplier): SupplierEntry[] {
  const shipping = supplier.kind === "shipping";
  const entries = [
    ...ordersOfParty(d, supplier)
      .filter(owes)
      .map((o) => {
        const cost = owedBy(d, o, supplier.kind);
        return {
          kind: "order" as const,
          id: o.id,
          no: o.no,
          date: o.date,
          delta: cost ?? 0,
          cny: orderCny(o, supplier.kind),
          pending: cost === null,
          detail: join(o.customer, ...o.lines.map((l) => orderLineFull(d, l))),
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
        cny: null,
        pending: false,
        detail: join(
          // Cước luôn do xưởng trả, không cần ghi ai bỏ tiền.
          !shipping && PAYER_LABEL[p.source],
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
    /** Tiền vải đã đặt, hoặc cước đã phát sinh với đơn vị vận chuyển */
    bought: orders.reduce((n, e) => n + e.delta, 0),
    /** Cùng khoản trên bằng tệ; null khi có đơn phát sinh nợ mà chưa đủ giá tệ, để không ra số thiếu */
    boughtCny: orders.some((e) => e.delta > 0 && e.cny === null)
      ? null
      : Math.round(orders.reduce((n, e) => n + (e.cny ?? 0), 0) * 100) / 100,
    paid: sum(mine),
    /** Phần xưởng đã bỏ tiền ra trả */
    advanced: sum(mine.filter((p) => p.source === "shop")),
    balance: entries.at(-1)?.balance ?? 0,
    pending: orders.filter((e) => e.pending).length,
  };
}

/** Tổng còn phải trả cho một loại (nhà cung cấp vải hoặc vận chuyển) và số bên đang nợ. */
export function payable(d: Data, kind: PartyKind) {
  const owed = partiesOf(d, kind)
    .map((s) => supplierSummary(d, s).balance)
    .filter((b) => b > 0);
  return { total: owed.reduce((n, b) => n + b, 0), parties: owed.length };
}

/**
 * Khoản phải trả của một đơn theo loại: tiền vải cho nhà cung cấp (mặc định) hoặc cước cho đơn vị vận chuyển.
 * Gồm số phải trả, đã trả và ai trả. `cny` là số phải trả bằng tệ, để đối soát; phiếu chi ghi bằng đồng nên phần đã trả
 * (`paidCny`) quy ra tệ theo tỷ giá của đơn, chỉ là số gần đúng.
 */
export function orderPayable(d: Data, order: Order, kind: PartyKind = "fabric") {
  const mine = d.payments.filter(
    (p) => p.orderId === order.id && partyKind(d, p.supplierId) === kind,
  );
  const sum = (list: Payment[]) => list.reduce((n, p) => n + p.amount, 0);
  const cost = owedBy(d, order, kind);
  const paid = sum(mine);
  const cny = cost === null ? null : orderCny(order, kind);
  const fx = orderFx(d, order);
  const paidCny = cny === null || fx <= 0 ? null : Math.round((paid / fx) * 100) / 100;
  return {
    cost,
    paid,
    cny,
    paidCny,
    leftCny:
      cny === null || paidCny === null
        ? null
        : cost === paid
          ? 0
          : Math.round((cny - paidCny) * 100) / 100,
    byShop: sum(mine.filter((p) => p.source === "shop")),
    byCustomer: sum(mine.filter((p) => p.source === "customer")),
    left: cost === null ? null : cost - paid,
  };
}
