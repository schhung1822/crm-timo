import {
  createSlip,
  docNo,
  importRolls,
  need,
  nextId,
  saveCustomer,
  type SlipInput,
} from "./actions";
import { findColor, requireColors } from "./colors";
import { digits, fold, kg as kgText, money, num, sumKg, today } from "./format";
import {
  branchIdOf,
  branchWarehouse,
  inWarehouse,
  manyWarehouses,
  orderBranch,
  rollsByWarehouse,
  warehouseName,
} from "./places";
import { canTake, lastPrice } from "./queries";
import type {
  Data,
  Label,
  Order,
  OrderLine,
  PartyKind,
  Payer,
  Receipt,
  Roll,
  Stage,
  Unit,
} from "./types";

export const STAGES: { id: Stage; label: string }[] = [
  { id: "new", label: "Lên đơn" },
  { id: "reported", label: "Báo đơn xuất hàng" },
  { id: "gathered", label: "Đã gom" },
  { id: "arrived", label: "Đã về chờ thanh toán" },
  { id: "done", label: "Hoàn thành" },
];

const stageIndex = (id: Stage) => STAGES.findIndex((s) => s.id === id);
export const stageLabel = (id: Stage) => STAGES[stageIndex(id)].label;
export const nextStage = (id: Stage) => STAGES[stageIndex(id) + 1];
/** Đơn còn đang chờ hàng từ nhà cung cấp. */
export const isWaiting = (o: Pick<Order, "stage">) => stageIndex(o.stage) < stageIndex("arrived");

/**
 * Ảnh khách đã thanh toán còn hiệu lực, điều kiện để đơn được sang Hoàn thành. Đơn từng hoàn thành rồi bị mở
 * lại thì ảnh của lần trước không tính nữa, phải đính ảnh mới.
 */
export function paymentProofs(o: Pick<Order, "log">) {
  let since = 0;
  let wasDone = false;
  o.log.forEach((x, i) => {
    if (x.stage === "done") wasDone = true;
    else if (x.stage && wasDone) {
      since = i;
      wasDone = false;
    }
  });
  return o.log.slice(since).flatMap((x) => (x.proof === "done" ? (x.photos ?? []) : []));
}

/** Đã xuất hết hàng đang giữ, đơn chỉ còn chờ khách thanh toán. */
export const awaitingPayment = (d: Data, o: Order) =>
  o.stage === "arrived" &&
  d.slips.some((s) => s.orderId === o.id) &&
  heldRolls(d, o.id).length === 0;

/** Các chặng nên chụp ảnh xác minh (không bắt buộc). Ảnh thanh toán để Hoàn thành thì xem `paymentProofs`. */
export const needsProof = (id: Stage) => id === "reported" || id === "gathered" || id === "arrived";

export const proofPhotos = (o: Order, stage: Stage) =>
  o.log.flatMap((x) => (x.proof === stage ? (x.photos ?? []) : []));

/** Mọi ảnh đơn đang giữ trong kho ảnh: ảnh phiếu và ảnh xác minh. */
export const orderPhotoIds = (o: Order) => [...o.photos, ...o.log.flatMap((x) => x.photos ?? [])];

/** Phiếu đặt hàng ít dòng vẫn kẻ đủ chừng này hàng cho giống phiếu giấy. */
export const SLIP_ROWS = 8;

export const UNIT_LABEL: Record<Unit, string> = { roll: "cây", kg: "kg", m: "m" };
export const PAYER_LABEL: Record<Payer, string> = {
  shop: "Xưởng ứng trước",
  customer: "Khách thanh toán",
};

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
export const billed = (l: OrderLine) => (l.unit === l.per ? l.qty : l.actual || null);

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

/**
 * Số tiền ghi trên mã QR chuyển khoản của phiếu đặt hàng. Đã tính được thành tiền thì là số còn phải thu
 * (thành tiền trừ cọc); chưa tính được (đặt theo cây, chờ số ký thực về) thì là tiền cọc. `amount` = 0 là
 * mã không ghi số tiền; null là không in mã vì khách đã cọc đủ hoặc dư.
 */
export function orderQr(
  o: Pick<Order, "lines" | "deposit">,
): { amount: number; label: string } | null {
  const total = orderTotal(o);
  if (total === null) return { amount: o.deposit, label: "Tiền cọc" };
  if (o.deposit <= 0) return { amount: total, label: "Số tiền" };
  return total > o.deposit ? { amount: total - o.deposit, label: "Số tiền còn lại" } : null;
}

/** Tiền vải phải trả nhà cung cấp; null khi có dòng đã ghi giá nhập mà chưa đủ số để tính. */
export function orderCost(o: Pick<Order, "lines">) {
  let sum = 0;
  for (const l of o.lines) {
    if (!l.cost) continue;
    const amount = billed(l);
    if (!amount) return null;
    sum += Math.round(amount * l.cost);
  }
  return sum;
}

export const cnyMoney = (n: number) => `¥${qtyNum(n)}`;

const cents = (n: number) => Math.round(n * 100) / 100;

/** Thành tiền bằng tệ của một dòng: số ký (hoặc mét) × giá tệ; null khi chưa có giá tệ hoặc chưa đủ số ký. */
export function lineCny(l: OrderLine, kind: PartyKind) {
  const unit = kind === "shipping" ? l.shipCny : l.costCny;
  const amount = billed(l);
  return unit > 0 && amount ? cents(amount * unit) : null;
}

/**
 * Tổng tiền tệ của đơn với nhà cung cấp hoặc đơn vị vận chuyển, để đối soát với bảng kê của họ. null khi chưa có đủ:
 * chưa ghi giá tệ, chưa có số ký thực về, hoặc có dòng cũ chỉ ghi giá nhập bằng đồng.
 */
export function orderCny(o: Pick<Order, "lines">, kind: PartyKind) {
  const priced = o.lines.filter((l) =>
    kind === "shipping" ? l.shipCny > 0 : l.costCny > 0 || l.cost > 0,
  );
  const sums = priced.map((l) => lineCny(l, kind));
  if (!sums.length || sums.some((x) => x === null)) return null;
  return cents(sums.reduce<number>((n, x) => n + x!, 0));
}

/** Cước vận chuyển một ký hoặc mét bằng đồng: cước tệ × tỷ giá của đơn, làm tròn đến đồng; 0 = không có cước. */
export const lineShipVnd = (d: Data, o: Pick<Order, "fxRate">, l: Pick<OrderLine, "shipCny">) =>
  l.shipCny > 0 ? Math.round(l.shipCny * orderFx(d, o)) : 0;

/** Cước phải trả đơn vị vận chuyển; null khi có dòng đã ghi cước mà chưa đủ số ký hoặc mét để tính. */
export function orderShipping(d: Data, o: Pick<Order, "lines" | "fxRate">) {
  let sum = 0;
  for (const l of o.lines) {
    const unit = lineShipVnd(d, o, l);
    if (!unit) continue;
    const amount = billed(l);
    if (!amount) return null;
    sum += Math.round(amount * unit);
  }
  return sum;
}

/**
 * Các dòng của đơn gom theo mã vải (không kể hoa thường và dấu) và đơn vị tính giá, theo thứ tự xuất hiện:
 * mỗi nhóm ghi một giá cước vận chuyển. `lines` là vị trí các dòng của nhóm trong đơn.
 */
export function shipGroups(lines: Pick<OrderLine, "product" | "per">[]) {
  const groups: { product: string; per: OrderLine["per"]; lines: number[] }[] = [];
  lines.forEach((l, i) => {
    const name = l.product.trim();
    const group = groups.find((g) => fold(g.product) === fold(name) && g.per === l.per);
    if (group) group.lines.push(i);
    else groups.push({ product: name, per: l.per, lines: [i] });
  });
  return groups;
}

/** Loại của một bên nhận tiền theo mã; bên không còn trong danh sách thì coi là nhà cung cấp vải. */
export const partyKind = (d: Data, id: number): PartyKind =>
  d.suppliers.find((s) => s.id === id)?.kind ?? "fabric";

export const orderLineText = (l: OrderLine) =>
  [l.product, l.color, l.qty > 0 && `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}`]
    .filter(Boolean)
    .join(", ");

/**
 * Tóm tắt hàng của đơn cho thẻ và bảng, vd "2 mã, 3 màu, 11 cây". Màu đếm theo từng mã: hai mã cùng có màu đen là
 * hai màu, vì là hai loại vải khác nhau. Đơn đặt lẫn cây, ký, mét thì ghi tổng của từng đơn vị.
 */
export function orderSummary(lines: Pick<OrderLine, "product" | "color" | "qty" | "unit">[]) {
  const codes = new Set<string>();
  const colors = new Set<string>();
  const totals: Partial<Record<Unit, number>> = {};
  for (const l of lines) {
    const code = fold(l.product.trim());
    const color = fold(l.color.trim());
    if (code) codes.add(code);
    if (color) colors.add(`${code}|${color}`);
    if (l.qty > 0) totals[l.unit] = (totals[l.unit] ?? 0) + l.qty;
  }
  return [
    codes.size > 0 && `${codes.size} mã`,
    colors.size > 0 && `${colors.size} màu`,
    ...(Object.keys(UNIT_LABEL) as Unit[]).map(
      (u) => totals[u] && `${qtyNum(totals[u])} ${UNIT_LABEL[u]}`,
    ),
  ]
    .filter(Boolean)
    .join(", ");
}

/** Lúc đơn vào trạng thái hiện tại, để đơn mới chuyển nằm trên cùng. */
export const movedAt = (o: Order) => o.log.findLast((x) => x.stage)?.at ?? "";

const now = () => new Date().toISOString();

/** Mã hàng trong kho ứng với chữ gõ trên đơn: đúng mã, hoặc đủ "mã + tên vải". */
export function findProduct(d: Data, text: string) {
  const t = fold(text.trim());
  if (!t) return undefined;
  return d.products.find((p) => fold(p.code) === t || fold(`${p.code} ${p.fabric}`) === t);
}

/**
 * Mã này đặt hàng được không: phải có trong Bảng thông tin vải. Đơn cũ đang sửa mà đã ghi sẵn một mã ngoài bảng
 * thì được giữ mã đó, để vẫn sửa được cọc, ghi chú hay số lượng.
 */
export const canOrder = (d: Data, product: string, was?: Pick<Order, "lines"> | null) =>
  !!findProduct(d, product) ||
  !!was?.lines.some((l) => fold(l.product.trim()) === fold(product.trim()));

/**
 * Cây trong kho mà một dòng của đơn lấy được. Dòng không ghi màu thì tính mọi màu.
 * `warehouseId` khác null thì chỉ tính cây đang ở kho đó.
 */
export function lineStock(
  d: Data,
  line: Pick<OrderLine, "product" | "color">,
  orderId: number | null = null,
  warehouseId: number | null = null,
) {
  const product = findProduct(d, line.product);
  const wanted = fold(line.color.trim());
  const color = product?.colors.find((c) => fold(c.name) === wanted);
  const rolls: Roll[] = product
    ? d.rolls.filter(
        (r) =>
          r.productId === product.id &&
          canTake(r, orderId) &&
          (!wanted || r.color === color?.name) &&
          inWarehouse(d, r, warehouseId),
      )
    : [];
  return { product, color, rolls, kg: sumKg(rolls.map((r) => r.kg)) };
}

/** Kho có đủ cho mọi dòng của đơn, không cần đặt nhà cung cấp. Hàng đặt theo mét thì không so được. */
export function orderReady(d: Data, o: Order) {
  return (
    o.lines.length > 0 &&
    o.lines.every((l) => {
      const { rolls, kg } = lineStock(d, l, o.id);
      if (!rolls.length || l.unit === "m") return false;
      return l.unit === "roll" ? rolls.length >= l.qty : kg >= l.qty;
    })
  );
}

export type LastSale = { price: number; per: OrderLine["per"]; no: string; date: string };

/** Trong một đơn hay phiếu: lấy dòng cùng màu nếu có, vì mỗi màu có thể một giá; không thì dòng cuối. */
function pickLine<T extends { color: string }>(lines: T[], color: string) {
  const wanted = fold(color.trim());
  return (wanted && lines.findLast((l) => fold(l.color) === wanted)) || lines.at(-1);
}

/**
 * Giá bán gần nhất của một mã hàng cho đúng khách này, lấy từ đơn đặt hàng hoặc phiếu xuất (phiếu xuất
 * luôn tính theo ký). Hàng đặt theo ký hay mét thì chỉ lấy giá cùng đơn vị. Bỏ qua đơn `except`, là đơn
 * đang sửa. null khi khách chưa mua mã này lần nào.
 */
export function lastSale(
  d: Data,
  customerId: number,
  line: Pick<OrderLine, "product" | "color" | "unit">,
  except: number | null = null,
): LastSale | null {
  const code = fold(line.product.trim());
  if (!code) return null;
  const fits = (per: LastSale["per"]) => line.unit === "roll" || line.unit === per;
  const productId = findProduct(d, line.product)?.id;
  let best: (LastSale & { id: number }) | null = null;
  const take = (x: LastSale & { id: number }) => {
    if (!best || x.date > best.date || (x.date === best.date && x.id > best.id)) best = x;
  };
  for (const o of d.orders) {
    if (o.customerId !== customerId || o.id === except) continue;
    const mine = o.lines.filter((l) => l.price > 0 && fold(l.product) === code && fits(l.per));
    const l = pickLine(mine, line.color);
    if (l) take({ price: l.price, per: l.per, no: o.no, date: o.date, id: o.id });
  }
  if (fits("kg"))
    for (const s of d.slips) {
      if (s.customerId !== customerId) continue;
      const mine = s.lines.filter(
        (l) =>
          l.price > 0 &&
          (productId !== undefined ? l.productId === productId : fold(l.label) === code),
      );
      const l = pickLine(mine, line.color);
      if (l) take({ price: l.price, per: "kg", no: s.no, date: s.date, id: s.id });
    }
  // TypeScript không theo được phép gán trong `take`, nên nói rõ kiểu ở đây.
  const found = best as (LastSale & { id: number }) | null;
  return found && { price: found.price, per: found.per, no: found.no, date: found.date };
}

/** Đơn của một khách: đơn đang làm lên trước, rồi mới tới đơn xong; trong mỗi nhóm đơn mới nhất trước. */
export const ordersOf = (d: Data, customerId: number) =>
  d.orders
    .filter((o) => o.customerId === customerId)
    .sort(
      (a, b) =>
        Number(a.stage === "done") - Number(b.stage === "done") ||
        b.date.localeCompare(a.date) ||
        b.id - a.id,
    );

/** Cây đã về kho và đang giữ cho đơn này. */
export const heldRolls = (d: Data, orderId: number) =>
  d.rolls.filter((r) => r.orderId === orderId && r.slipId === null);

/**
 * Kho gắn với một đơn, để điền sẵn lúc nhận hàng về và lúc xuất cho khách: kho đang giữ nhiều cây của đơn nhất;
 * đơn chưa giữ cây nào thì kho của chi nhánh nhận đơn.
 */
export function orderWarehouse(d: Data, order: Pick<Order, "id" | "branchId">) {
  const top = [...rollsByWarehouse(d, heldRolls(d, order.id))].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : branchWarehouse(d, orderBranch(d, order));
}

/** Khách hay nhà cung cấp chọn trong danh sách, hoặc thêm mới ngay lúc lên đơn. */
export type PartyInput = { id: number } | { name: string; phone: string; address?: string };

export type OrderInput = Omit<
  Order,
  | "id"
  | "no"
  | "log"
  | "customer"
  | "customerId"
  | "supplierId"
  | "carrierId"
  | "fxRate"
  | "fxFinal"
  | "otherCost"
  | "branchId"
  | "splitFrom"
> & {
  /** Đơn vị vận chuyển; không ghi thì đơn mới chưa có, đơn đang sửa giữ nguyên (chọn ở Chốt giá nhập) */
  carrierId?: number | null;
  /** Chi nhánh nhận đơn; không ghi thì đơn mới vào chi nhánh mặc định, đơn đang sửa giữ nguyên chi nhánh */
  branchId?: number | null;
  customer: PartyInput;
  /** null nếu lấy hàng sẵn trong kho, không đặt nhà cung cấp */
  supplier: PartyInput | null;
  depositMethod: Receipt["method"];
};

/** Số điện thoại tối thiểu bao nhiêu chữ số mới coi là đã nhập. */
export const PHONE_DIGITS = 8;

/** Khách có sẵn theo mã, hoặc thêm khách mới; khách mới phải có số điện thoại và không trùng khách cũ. */
function linkCustomer(d: Data, input: PartyInput) {
  if ("id" in input) {
    const found = d.customers.find((c) => c.id === input.id);
    need(found, "Không tìm thấy khách này, có thể vừa bị xoá. Hãy chọn lại khách.");
    return found;
  }
  need(input.name.trim(), "Chưa nhập tên khách mới.");
  const phone = digits(input.phone);
  need(phone.length >= PHONE_DIGITS, "Khách mới cần số điện thoại, ví dụ 0901 234 567.");
  const same = d.customers.find((c) => digits(c.phone) === phone);
  need(!same, `Số ${input.phone.trim()} đã là của khách "${same?.name}". Hãy chọn khách đó.`);
  return saveCustomer(d, null, { ...input, address: input.address ?? "", note: "", opening: 0 });
}

function linkSupplier(d: Data, input: PartyInput | null) {
  if (!input) return null;
  if ("id" in input) {
    const found = d.suppliers.find((s) => s.id === input.id);
    need(found, "Không tìm thấy nhà cung cấp này, có thể vừa bị xoá. Hãy chọn lại.");
    return found;
  }
  const name = input.name.trim();
  need(name, "Chưa nhập tên nhà cung cấp mới.");
  need(
    !d.suppliers.some((s) => s.kind === "fabric" && fold(s.name) === fold(name)),
    `Đã có nhà cung cấp tên "${name}". Hãy chọn trong danh sách.`,
  );
  const supplier = {
    id: nextId(d),
    name,
    phone: input.phone.trim(),
    note: "",
    kind: "fabric" as const,
  };
  d.suppliers.push(supplier);
  return supplier;
}

/** Đơn lưu từ bản trước chỉ có tên khách: tìm theo tên, không có thì thêm khách mới. */
function customerByName(d: Data, name: string) {
  const found = d.customers.find((c) => fold(c.name) === fold(name));
  if (found) return found;
  const customer = { id: nextId(d), name, phone: "", address: "", note: "", opening: 0 };
  d.customers.push(customer);
  return customer;
}

/** `was`: đơn đang sửa. Màu đã có sẵn trong đơn đó được giữ nguyên dù chưa vào danh sách màu. */
function build(d: Data, input: OrderInput, was?: Order) {
  const keep = was?.lines.map((l) => l.color) ?? [];
  need(input.date, "Chưa chọn ngày đặt.");
  const branchId = input.branchId === undefined ? (was?.branchId ?? null) : input.branchId;
  need(
    branchId === null || d.branches.some((b) => b.id === branchId),
    "Chi nhánh của đơn không còn trong danh sách, hãy chọn lại.",
  );
  const carrierId = input.carrierId === undefined ? (was?.carrierId ?? null) : input.carrierId;
  need(
    carrierId === null || d.suppliers.some((s) => s.id === carrierId && s.kind === "shipping"),
    "Đơn vị vận chuyển của đơn không còn trong danh sách, hãy chọn lại ở Chốt giá nhập.",
  );
  const lines = input.lines
    .map((l) => ({ ...l, product: l.product.trim(), color: l.color.trim() }))
    .filter((l) => l.product || l.color || l.qty || l.price || l.cost || l.costCny)
    // Màu trong danh sách thì ghi đúng tên chuẩn của danh sách.
    .map((l) => ({ ...l, color: findColor(d, l.color)?.name ?? l.color }));
  requireColors(d, lines.map((l) => l.color), keep);
  for (const l of lines) {
    need(l.product, "Có dòng chưa nhập sản phẩm.");
    need(
      canOrder(d, l.product, was),
      `Mã ${l.product} chưa có trong Bảng thông tin vải nên chưa đặt được. Hãy chọn mã khác, hoặc thêm vải này vào bảng trước.`,
    );
    need(
      !Number.isNaN(l.qty) && !Number.isNaN(l.actual),
      `${l.product}: số lượng chưa đúng. Ví dụ 2, 110,5 hoặc 2.000.`,
    );
  }
  const customer = linkCustomer(d, input.customer);
  return {
    customer: customer.name,
    customerId: customer.id,
    supplierId: linkSupplier(d, input.supplier)?.id ?? null,
    carrierId,
    payer: input.payer,
    date: input.date,
    stage: input.stage,
    lines,
    deposit: input.deposit,
    note: input.note.trim(),
    labels: input.labels,
    photos: input.photos,
    staffId: input.staffId,
    branchId: branchIdOf(d, branchId),
  };
}

/** Giữ cho tiền cọc của đơn luôn có đúng một phiếu thu trong công nợ của khách. */
function syncDeposit(d: Data, order: Order, method: Receipt["method"], date: string) {
  const at = d.receipts.findIndex((r) => r.orderId === order.id);
  if (order.deposit <= 0) {
    if (at >= 0) d.receipts.splice(at, 1);
  } else if (at >= 0) {
    Object.assign(d.receipts[at], { customerId: order.customerId, amount: order.deposit, method });
  } else {
    d.receipts.push({
      id: nextId(d),
      no: docNo("PT", ++d.seq.receipt),
      customerId: order.customerId,
      date,
      amount: order.deposit,
      method,
      note: `Tiền cọc đơn ${order.no}`,
      orderId: order.id,
    });
  }
}

/** Chặn chuyển một đơn sang Hoàn thành khi chưa có ảnh khách thanh toán. Đơn đã hoàn thành sẵn thì bỏ qua. */
function needPayment(order: Order, stage: Stage) {
  if (stage === "done" && order.stage !== "done")
    need(
      paymentProofs(order).length,
      "Cần ảnh xác minh thanh toán của khách mới chuyển đơn sang Hoàn thành được.",
    );
}

function setStage(d: Data, order: Order, stage: Stage) {
  if (order.stage === stage) return;
  order.stage = stage;
  order.log.push({ at: now(), stage });
  // Đơn xong rồi thì cây còn lại trở về hàng bán tự do.
  if (stage === "done") for (const r of heldRolls(d, order.id)) r.orderId = null;
}

/**
 * Chuyển bước một đơn. Đơn tách mà nhờ vậy cả nhóm về lại cùng một trạng thái thì các đơn tự gộp làm một (xem
 * `rejoin`). Trả về đơn còn lại sau khi chuyển: chính đơn này, hoặc đơn đã gộp.
 */
function changeStage(d: Data, order: Order, stage: Stage) {
  if (order.stage === stage) return order;
  setStage(d, order, stage);
  return rejoin(d, order);
}

export function createOrder(d: Data, input: OrderInput) {
  need(input.stage !== "done", "Đơn mới chưa thể Hoàn thành: cần ảnh thanh toán của khách trước.");
  const order: Order = {
    ...build(d, input),
    fxRate: 0,
    fxFinal: false,
    otherCost: 0,
    splitFrom: null,
    id: nextId(d),
    no: docNo("DH", ++d.seq.order),
    log: [{ at: now(), stage: input.stage }],
  };
  d.orders.push(order);
  syncDeposit(d, order, input.depositMethod, order.date);
  return order;
}

function find(d: Data, id: number) {
  const order = d.orders.find((o) => o.id === id);
  need(order, "Không tìm thấy đơn này.");
  return order;
}

export function updateOrder(d: Data, id: number, input: OrderInput) {
  const order = find(d, id);
  const { stage, ...next } = build(d, input, order);
  needPayment(order, stage);
  Object.assign(order, next);
  syncDeposit(d, order, input.depositMethod, today());
  // Các đơn tách vẫn là một đơn của khách: khách, người phụ trách và chi nhánh đi cùng nhau, để còn gộp lại được.
  for (const x of splitFamily(d, order)) {
    x.customer = order.customer;
    x.customerId = order.customerId;
    x.staffId = order.staffId;
    x.branchId = order.branchId;
    for (const r of d.receipts) if (r.orderId === x.id) r.customerId = order.customerId;
  }
  return changeStage(d, order, stage);
}

export function moveOrder(
  d: Data,
  id: number,
  stage: Stage,
  {
    payment = [],
    trusted = false,
  }: {
    /** Ảnh khách thanh toán vừa tải lên, ghi vào đơn cùng lúc chuyển bước */
    payment?: string[];
    /** Chỉ dữ liệu mẫu dùng: bỏ qua điều kiện ảnh thanh toán */
    trusted?: boolean;
  } = {},
) {
  const order = find(d, id);
  if (payment.length) addProof(d, id, "done", payment);
  if (!trusted) needPayment(order, stage);
  return changeStage(d, order, stage);
}

/** Tỷ giá đồng/¥ gần nhất đã chốt cho một đơn, để điền sẵn cho đơn sau; chưa có thì lấy mặc định ở Cài đặt. */
export function lastFxRate(d: Data, except?: number) {
  const done = d.orders.findLast((o) => o.id !== except && o.fxRate > 0);
  return done?.fxRate ?? d.settings.fxRate;
}

/** Tỷ giá dùng để tính giá vốn của đơn: đã chốt thì lấy của đơn, chưa thì lấy mặc định. */
export const orderFx = (d: Data, o: Pick<Order, "fxRate">) => o.fxRate > 0 ? o.fxRate : d.settings.fxRate;

/**
 * Nhà cung cấp, giá nhập, đơn vị vận chuyển, cước vận chuyển và tỷ giá của đơn, điền sau khi lên đơn (nhân viên
 * bán hàng không phải nhập). Giá nhập và cước đều ghi bằng tệ, theo thứ tự các dòng của đơn.
 *  - `costsCny`: dòng để 0 mà trước đó chỉ có giá bằng đồng thì giữ giá cũ. Giá đồng của mỗi dòng có giá tệ
 *    = giá tệ × tỷ giá, làm tròn đến đồng.
 *  - `shipsCny`: cước của từng dòng; không truyền thì giữ cước đang ghi. Có cước thì phải có đơn vị vận chuyển,
 *    để cước vào được công nợ vận chuyển.
 */
export function setOrderSupply(
  d: Data,
  id: number,
  input: {
    supplierId: number | null;
    payer: Payer;
    costsCny: number[];
    /** Không truyền thì giữ đơn vị vận chuyển đang ghi */
    carrierId?: number | null;
    shipsCny?: number[];
    fxRate: number;
    fxFinal: boolean;
    otherCost: number;
  },
) {
  const order = find(d, id);
  const carrierId = input.carrierId === undefined ? order.carrierId : input.carrierId;
  const shipsCny = input.shipsCny ?? order.lines.map((l) => l.shipCny);
  need(
    input.supplierId === null ||
      d.suppliers.some((s) => s.id === input.supplierId && s.kind === "fabric"),
    "Không tìm thấy nhà cung cấp này, có thể vừa bị xoá. Hãy chọn lại.",
  );
  need(
    carrierId === null || d.suppliers.some((s) => s.id === carrierId && s.kind === "shipping"),
    "Không tìm thấy đơn vị vận chuyển này, có thể vừa bị xoá. Hãy chọn lại.",
  );
  const paid = (kind: PartyKind) =>
    d.payments.filter((p) => p.orderId === id && partyKind(d, p.supplierId) === kind);
  need(
    paid("fabric").every((p) => p.supplierId === input.supplierId),
    "Đơn đã có lần trả tiền cho nhà cung cấp khác nên không đổi được.",
  );
  need(
    paid("shipping").every((p) => p.supplierId === carrierId),
    "Đơn đã có lần trả cước cho đơn vị vận chuyển khác nên không đổi được.",
  );
  need(input.costsCny.length === order.lines.length, "Số dòng giá nhập không khớp với đơn.");
  need(
    input.costsCny.every((c) => Number.isFinite(c) && c >= 0),
    "Giá nhập tệ chưa đúng.",
  );
  need(shipsCny.length === order.lines.length, "Số dòng cước vận chuyển không khớp với đơn.");
  need(
    shipsCny.every((c) => Number.isFinite(c) && c >= 0),
    "Cước vận chuyển tệ chưa đúng.",
  );
  need(
    carrierId !== null || !shipsCny.some((c) => c > 0),
    "Có cước vận chuyển thì cần chọn đơn vị vận chuyển, để cước được ghi vào công nợ vận chuyển.",
  );
  need(Number.isFinite(input.fxRate) && input.fxRate >= 0, "Tỷ giá chưa đúng.");
  need(
    input.fxRate > 0 || ![...input.costsCny, ...shipsCny].some((c) => c > 0),
    "Có giá nhập hoặc cước vận chuyển bằng tệ thì cần nhập tỷ giá đồng/¥.",
  );
  need(Number.isFinite(input.otherCost) && input.otherCost >= 0, "Chi phí khác chưa đúng.");
  need(!input.fxFinal || input.fxRate > 0, "Chưa nhập tỷ giá thì chưa chốt được.");

  const before = { fx: order.fxRate, final: order.fxFinal };
  const shippingChanged =
    order.carrierId !== carrierId || order.lines.some((l, i) => l.shipCny !== shipsCny[i]);
  order.supplierId = input.supplierId;
  order.carrierId = carrierId;
  order.payer = input.payer;
  order.fxRate = input.fxRate;
  order.fxFinal = input.fxFinal;
  order.otherCost = Math.round(input.otherCost);
  order.lines.forEach((l, i) => {
    const cny = input.costsCny[i];
    if (cny > 0) {
      l.costCny = cny;
      l.cost = Math.round(cny * input.fxRate);
    } else if (l.costCny > 0) {
      l.costCny = 0;
      l.cost = 0;
    }
    l.shipCny = shipsCny[i];
  });
  const fxNote =
    input.fxRate > 0
      ? `Tỷ giá ${num(input.fxRate)} đ/¥${input.fxFinal ? ", đã chốt theo số thực trả" : ", tạm tính"}`
      : "";
  const changedFx = before.fx !== input.fxRate || before.final !== input.fxFinal;
  order.log.push({
    at: now(),
    text: [
      shippingChanged
        ? "Cập nhật nhà cung cấp, giá nhập và cước vận chuyển"
        : "Cập nhật nhà cung cấp và giá nhập",
      changedFx && fxNote,
    ]
      .filter(Boolean)
      .join(". "),
  });
  return order;
}

/**
 * Ghi một ghi chú vào nhật ký đơn. `authorId` là người ghi; `mentions` là những người được nhắc tên trong
 * ghi chú (gõ @), máy chủ sẽ gửi thông báo cho họ khi lưu sổ.
 */
export function commentOrder(
  d: Data,
  id: number,
  text: string,
  { authorId, mentions = [] }: { authorId?: number; mentions?: number[] } = {},
) {
  need(text.trim(), "Chưa nhập ghi chú.");
  const who = [...new Set(mentions)];
  find(d, id).log.push({
    at: now(),
    text: text.trim(),
    ...(authorId !== undefined && { authorId }),
    ...(who.length > 0 && { mentions: who }),
  });
}

export function addProof(d: Data, id: number, stage: Stage, photos: string[]) {
  find(d, id).log.push({ at: now(), proof: stage, photos });
}

/** Đính ảnh vào nhật ký đơn: phiếu giấy, tin nhắn của khách, ảnh hàng… */
export function attachLogPhotos(d: Data, id: number, photos: string[]) {
  need(photos.length, "Chưa chọn ảnh nào.");
  find(d, id).log.push({ at: now(), text: "Đính kèm ảnh", photos });
}

/** Xoá một ảnh trong nhật ký (ảnh xác minh hay ảnh đính kèm), vẫn để lại dấu. */
export function removeLogPhoto(d: Data, id: number, photo: string) {
  const order = find(d, id);
  const entry = order.log.find((x) => x.photos?.includes(photo));
  need(entry, "Không tìm thấy ảnh này.");
  if (order.stage === "done" && entry.proof === "done")
    need(
      paymentProofs(order).some((x) => x !== photo),
      "Đơn đã hoàn thành phải giữ ít nhất một ảnh thanh toán. Thêm ảnh đúng trước rồi xoá ảnh này.",
    );
  entry.photos = entry.photos!.filter((x) => x !== photo);
  order.log.push({
    at: now(),
    text:
      entry.proof === "done"
        ? "Xoá 1 ảnh thanh toán của khách"
        : entry.proof
          ? `Xoá 1 ảnh xác minh “${stageLabel(entry.proof)}”`
          : "Xoá 1 ảnh đính kèm",
  });
}

export function deleteOrder(d: Data, id: number) {
  const order = find(d, id);
  need(
    !d.slips.some((s) => s.orderId === id),
    "Đơn đã xuất hàng cho khách nên không xoá được. Hãy chuyển sang Hoàn thành.",
  );
  need(
    !d.payments.some((p) => p.orderId === id),
    "Đơn đã có lần trả tiền nhà cung cấp hoặc đơn vị vận chuyển nên không xoá được.",
  );
  d.orders = d.orders.filter((o) => o !== order);
  d.receipts = d.receipts.filter((r) => r.orderId !== id);
  for (const r of d.rolls) if (r.orderId === id) r.orderId = null;
  // Xoá đơn gốc của một nhóm tách thì đơn kế tiếp làm gốc; nhóm chỉ còn một đơn thì đơn đó lấy lại số ban đầu.
  const left = d.orders.filter((o) => splitRoot(o) === splitRoot(order)).sort((a, b) => a.id - b.id);
  if (order.splitFrom === null)
    left.forEach((o, i) => {
      o.splitFrom = i ? left[0].id : null;
    });
  if (left.length === 1 && left[0].splitFrom === null) left[0].no = baseNo(left[0].no);
  return order;
}

/**
 * Số ký từng cây đã nhập kho cho mỗi dòng của đơn ở các lần trước, kể cả cây đã xuất.
 * Hai dòng trùng mã và màu thì tính hết cho dòng đầu.
 */
export function receivedByLine(d: Data, order: Order) {
  const mine = d.rolls.filter((r) => r.orderId === order.id);
  const keys = order.lines.map((l) => `${findProduct(d, l.product)?.id}|${fold(l.color.trim())}`);
  return order.lines.map((l, i) => {
    const product = findProduct(d, l.product);
    if (!product || keys.indexOf(keys[i]) !== i) return [];
    const wanted = fold(l.color.trim());
    return mine
      .filter((r) => r.productId === product.id && (!wanted || fold(r.color) === wanted))
      .map((r) => r.kg);
  });
}

// ---------------------------------------------------------------------------
// Tách đơn: hàng về trước tách thành đơn riêng để khách thanh toán trước
// ---------------------------------------------------------------------------

/** Sai số khi so số ký, số mét gõ tay. */
const QTY_EPS = 0.005;
/** Chọn cây theo số ký tách: cho lệch tới chừng này ký. */
const ROLL_SLACK = 0.05;
/** Đặt theo ký thì hàng về không bao giờ khớp từng ký: về thiếu trong khoảng này vẫn coi là đã về đủ. */
const KG_SHORT = 0.05;

/** Đơn gốc của một nhóm đơn tách: chính đơn đó nếu nó không tách từ đơn nào. */
export const splitRoot = (o: Pick<Order, "id" | "splitFrom">) => o.splitFrom ?? o.id;

/** Các đơn cùng nhóm tách với một đơn (đơn gốc và các đơn tách ra từ nó), trừ chính đơn này; đơn gốc đứng đầu. */
export function splitFamily(d: Data, o: Pick<Order, "id" | "splitFrom">) {
  const root = splitRoot(o);
  return d.orders
    .filter((x) => x.id !== o.id && splitRoot(x) === root)
    .sort((a, b) => Number(b.id === root) - Number(a.id === root) || a.id - b.id);
}

/** Số đơn ban đầu, bỏ chữ cái của đơn tách: "DH0013A" và "DH0013B" đều là "DH0013". */
export const baseNo = (no: string) => no.replace(/(\d)[A-Z]$/, "$1");

/**
 * Số của hai đơn sau khi tách `order`: phần ở lại (`keep`) và đơn mới (`made`). DH0013 tách ra DH0013A và DH0013B;
 * tách tiếp DH0013A thì đơn đó giữ số, đơn mới lấy chữ cái kế tiếp của cả nhóm là DH0013C.
 */
export function splitNos(d: Data, order: Order) {
  const parts = [order, ...splitFamily(d, order)];
  const base = baseNo((parts.find((x) => x.splitFrom === null) ?? order).no);
  const lettered = (no: string) => no !== base && baseNo(no) === base;
  let last = Math.max(
    64,
    ...parts.filter((x) => lettered(x.no)).map((x) => x.no.charCodeAt(base.length)),
  );
  const next = () => {
    need(last < 90, `Đơn ${base} đã tách quá nhiều lần, không tách thêm được.`);
    return base + String.fromCharCode(++last);
  };
  const keep = lettered(order.no) ? order.no : next();
  return { keep, made: next() };
}

/** Câu ghi dưới mã sản phẩm của phần hàng nằm ở đơn tách khác: "Ở đơn DH0013B, chờ hàng về". */
export const splitNote = (o: Pick<Order, "no" | "stage">) =>
  `Ở đơn ${o.no}, ${
    o.stage === "done" ? "đã hoàn thành" : o.stage === "arrived" ? "hàng đã về" : "chờ hàng về"
  }`;

/**
 * Vì sao các đơn tách không gộp lại được: một đơn chỉ có một nhà cung cấp, một đơn vị vận chuyển và một tỷ giá, gộp
 * hai số khác nhau thì tiền đã chốt của một bên sẽ sai. Bên nào chưa ghi thì không tính là khác. null là gộp được.
 */
export function splitConflict(parts: Order[]): string | null {
  const differ = (pick: (o: Order) => number | null) =>
    new Set(parts.map(pick).filter(Boolean)).size > 1;
  const what = [
    differ((o) => o.customerId) && "khách hàng",
    differ((o) => o.supplierId) && "nhà cung cấp",
    differ((o) => o.carrierId) && "đơn vị vận chuyển",
    differ((o) => o.fxRate) && "tỷ giá",
  ].filter(Boolean);
  return what.length ? what.join(", ") : null;
}

/** Cộng các dòng của đơn tách vào đơn gốc: dòng cùng hàng, cùng giá thì cộng số, khác thì xếp cạnh dòng cùng mã. */
function joinLines(into: OrderLine[], from: OrderLine[]) {
  const same = (a: OrderLine, b: OrderLine) =>
    fold(a.product) === fold(b.product) &&
    fold(a.color) === fold(b.color) &&
    (["unit", "per", "price", "cost", "costCny", "shipCny"] as const).every((k) => a[k] === b[k]);
  for (const l of from) {
    const mine = into.find((x) => same(x, l));
    if (mine) {
      mine.qty = sumKg([mine.qty, l.qty]);
      mine.actual = sumKg([mine.actual, l.actual]);
      continue;
    }
    const at = into.findLastIndex((x) => fold(x.product) === fold(l.product));
    into.splice(at < 0 ? into.length : at + 1, 0, { ...l });
  }
}

/** Nhật ký của đơn gốc sau khi gộp: thêm nhật ký của các đơn tách, ghi rõ của đơn nào, theo thứ tự thời gian. */
function joinLogs(root: Order, others: Order[]): Order["log"] {
  const moved = movedAt(root);
  const added = others.flatMap((x) => {
    const lastStage = x.log.findLastIndex((e) => e.stage);
    // Mục đầu là lúc tách ra, đơn gốc đã ghi rồi. Các lần đổi bước chỉ còn là ghi chú, để không lẫn với các bước
    // của đơn gốc; riêng lần cuối (đã cùng bước với đơn gốc) thì giữ nếu xảy ra sau, vì đó là lúc cả đơn tới bước này.
    return x.log.slice(1).map((e, i): Order["log"][number] => {
      if (!e.stage) return e.text ? { ...e, text: `${x.no}: ${e.text}` } : e;
      if (i + 1 === lastStage && e.at > moved) return e;
      return { at: e.at, text: `${x.no}: chuyển sang ${stageLabel(e.stage)}` };
    });
  });
  return [...root.log, ...added].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Các đơn tách đã về lại cùng một trạng thái thì gộp làm một, lấy lại số đơn ban đầu. Hàng, tiền cọc, phiếu thu cọc,
 * phiếu xuất, cây đang giữ, các lần trả tiền, chi phí khác, ảnh và nhật ký đều dồn về đơn gốc. Trả về đơn gốc sau khi
 * gộp, hoặc chính `order` khi chưa gộp: còn đơn ở trạng thái khác, hoặc hai bên khác nhau ở `splitConflict`.
 * Chỉ gọi sau khi một đơn đổi bước: vừa tách xong thì hai đơn vốn đang cùng bước.
 */
function rejoin(d: Data, order: Order): Order {
  const parts = [order, ...splitFamily(d, order)];
  const root = parts.find((x) => x.splitFrom === null);
  if (!root || parts.length < 2 || parts.some((x) => x.stage !== order.stage)) return order;
  if (splitConflict(parts)) return order;
  const others = parts.filter((x) => x !== root).sort((a, b) => a.id - b.id);
  const ids = new Set(others.map((x) => x.id));
  const nos = [root, ...others].map((x) => x.no);

  root.log = joinLogs(root, others);
  root.fxFinal = parts.every((x) => x.fxFinal || !x.fxRate) && parts.some((x) => x.fxFinal);
  const notes = [root.note];
  for (const x of others) {
    joinLines(root.lines, x.lines);
    root.supplierId ??= x.supplierId;
    root.carrierId ??= x.carrierId;
    root.fxRate ||= x.fxRate;
    root.otherCost += x.otherCost;
    root.deposit += x.deposit;
    root.photos.push(...x.photos);
    root.labels.push(...x.labels.filter((id) => !root.labels.includes(id)));
    if (x.note && !notes.includes(x.note)) notes.push(x.note);
  }
  root.note = notes.filter(Boolean).join("\n");
  root.no = baseNo(root.no);

  // Mỗi đơn chỉ có một phiếu thu cọc: dồn tiền về phiếu của đơn gốc, tổng khách đã trả không đổi.
  const deposits = d.receipts.filter(
    (r) => r.orderId === root.id || (r.orderId !== null && ids.has(r.orderId)),
  );
  const kept = deposits.find((r) => r.orderId === root.id) ?? deposits[0];
  if (kept) {
    kept.amount = deposits.reduce((n, r) => n + r.amount, 0);
    kept.orderId = root.id;
    d.receipts = d.receipts.filter((r) => r === kept || !deposits.includes(r));
  }
  for (const list of [d.rolls, d.slips, d.payments])
    for (const x of list) if (x.orderId !== null && ids.has(x.orderId)) x.orderId = root.id;
  d.orders = d.orders.filter((o) => !ids.has(o.id));
  root.log.push({
    at: now(),
    text: `Gộp ${nos.join(", ")} thành ${root.no}, vì đã cùng ở bước ${stageLabel(root.stage)}`,
  });
  return root;
}

/** Tình hình hàng về của một dòng trong đơn, để biết tách được bao nhiêu. Số lượng tính theo đơn vị đặt của dòng. */
export type SplitLine = {
  /** Đã xuất cho khách bao nhiêu: số cây, hoặc số ký; đặt theo mét thì không đo được nên là 0 */
  sent: number;
  /** Số cây đã xuất cho khách */
  sentRolls: number;
  /** Cây đã về kho, đang giữ cho dòng này và chưa xuất, cây về trước đứng trước */
  held: Roll[];
  /** Số đang giữ: số cây, hoặc số ký; đặt theo mét thì 0 */
  heldQty: number;
  /** Tách sang đơn mới được nhiều nhất bao nhiêu: phần chưa xuất, kể cả hàng về dư */
  max: number;
  /** Gợi ý điền sẵn: đúng phần hàng đã về đang giữ; đặt theo mét mà có cây về thì là cả phần còn lại của dòng */
  suggest: number;
};

/**
 * Hàng đã về của từng dòng trong đơn. Mỗi cây chỉ tính cho một dòng: dòng có ghi màu nhận cây đúng màu trước,
 * dòng không ghi màu nhận các cây còn lại của mã đó; hai dòng trùng mã và màu thì dòng đầu nhận hết.
 */
export function splitPlan(d: Data, order: Order): SplitLine[] {
  const mine = d.rolls.filter((r) => r.orderId === order.id).sort((a, b) => a.id - b.id);
  const taken = new Set<number>();
  const rolls: Roll[][] = order.lines.map(() => []);
  for (const withColor of [true, false])
    order.lines.forEach((l, i) => {
      const wanted = fold(l.color.trim());
      const product = findProduct(d, l.product);
      if (!product || !!wanted !== withColor) return;
      for (const r of mine)
        if (!taken.has(r.id) && r.productId === product.id && (!wanted || fold(r.color) === wanted)) {
          taken.add(r.id);
          rolls[i].push(r);
        }
    });
  return order.lines.map((l, i) => {
    const held = rolls[i].filter((r) => r.slipId === null);
    const out = rolls[i].filter((r) => r.slipId !== null);
    const measure = (list: Roll[]) =>
      l.unit === "roll" ? list.length : l.unit === "kg" ? sumKg(list.map((r) => r.kg)) : 0;
    const sent = measure(out);
    const heldQty = measure(held);
    const max = Math.max(sumKg([l.qty, -sent]), heldQty, 0);
    return {
      sent,
      sentRolls: out.length,
      held,
      heldQty,
      max,
      suggest: l.unit === "m" ? (held.length ? max : 0) : heldQty,
    };
  });
}

/**
 * Hàng của đơn mới về một phần: trả về số lượng tách gợi ý cho từng dòng (đúng phần đã về đang giữ), để nhắc
 * tách phần đó thành đơn riêng. null khi chưa có cây nào về, hàng đã về đủ, hoặc đơn đã hoàn thành.
 */
export function arrivedPart(d: Data, order: Order): number[] | null {
  if (order.stage === "done") return null;
  const plan = splitPlan(d, order);
  if (!plan.some((p) => p.held.length)) return null;
  const pending = order.lines.some((l, i) => {
    const p = plan[i];
    if (l.unit === "roll") return p.held.length + p.sentRolls < l.qty;
    if (l.unit === "kg") return p.heldQty + p.sent < l.qty * (1 - KG_SHORT);
    return p.held.length + p.sentRolls === 0;
  });
  return pending ? plan.map((p) => p.suggest) : null;
}

/** Cây đang giữ đi theo phần tách của một dòng. */
function splitRolls(l: OrderLine, p: SplitLine, move: number) {
  if (l.unit === "roll") return p.held.slice(0, move);
  // Đặt theo mét thì kho không đo được: tách hết phần còn lại của dòng mới chuyển cây theo.
  if (l.unit === "m") return move >= p.max - QTY_EPS ? p.held : [];
  if (move >= p.heldQty - QTY_EPS) return p.held;
  const picked: Roll[] = [];
  let sum = 0;
  for (const r of p.held)
    if (sum + r.kg <= move + ROLL_SLACK) {
      picked.push(r);
      sum += r.kg;
    }
  return picked;
}

export type SplitParts = {
  /** Các dòng của đơn mới */
  made: OrderLine[];
  /** Các dòng còn lại ở đơn gốc */
  rest: OrderLine[];
  /** Cây đang giữ chuyển sang đơn mới */
  rolls: Roll[];
  /** Cây đi theo từng dòng của đơn mới, cùng thứ tự với `made` */
  madeRolls: Roll[][];
  /** Hàng của đơn mới đã nhập kho đủ: đơn mới vào thẳng "Đã về chờ thanh toán" */
  arrived: boolean;
};

/**
 * Chia các dòng của một đơn làm hai phần theo số lượng tách của từng dòng (`moves`, theo đơn vị đặt của dòng,
 * 0 = dòng ở lại). Chỉ tính, không ghi gì vào sổ, để hộp tách đơn xem trước được. Sai thì ném lỗi kèm câu báo.
 *  - Dòng tách hết thì rời hẳn đơn gốc; tách một phần thì hai đơn mỗi bên một dòng, cùng giá bán, giá nhập, cước.
 *  - Cây đã về đang giữ đi theo phần tách: đặt theo cây thì lấy các cây về trước, theo ký thì lấy các cây vừa số ký.
 *  - Số ký thực về (đơn đặt theo cây, tính tiền theo ký) chia theo đúng các cây mỗi bên giữ.
 */
export function splitParts(d: Data, order: Order, moves: number[]): SplitParts {
  need(order.stage !== "done", "Đơn đã hoàn thành thì không tách được nữa.");
  need(moves.length === order.lines.length, "Các dòng của đơn vừa đổi, hãy mở lại hộp tách đơn.");
  const plan = splitPlan(d, order);
  const made: OrderLine[] = [];
  const rest: OrderLine[] = [];
  const madeRolls: Roll[][] = [];
  let arrived = true;
  order.lines.forEach((l, i) => {
    const move = moves[i];
    const p = plan[i];
    const name = [l.product, l.color].filter(Boolean).join(" ") || `Dòng ${i + 1}`;
    need(Number.isFinite(move) && move >= 0, `${name}: số lượng tách chưa đúng.`);
    if (!move) return void rest.push({ ...l });
    need(l.unit !== "roll" || Number.isInteger(move), `${name}: số cây tách phải là số nguyên.`);
    need(
      move <= p.max + QTY_EPS,
      p.max > 0
        ? `${name}: chỉ tách được tối đa ${qtyNum(p.max)} ${UNIT_LABEL[l.unit]}.`
        : `${name}: dòng này đã xuất hết cho khách, không còn gì để tách.`,
    );
    const picked = splitRolls(l, p, move);
    madeRolls.push(picked);
    // Đủ hàng trong kho: đủ số cây, hoặc đủ số ký; đặt theo mét thì chỉ biết là có cây đi theo.
    const pickedKg = sumKg(picked.map((r) => r.kg));
    const covered =
      l.unit === "roll"
        ? picked.length >= move
        : l.unit === "kg"
          ? pickedKg >= move * (1 - KG_SHORT)
          : picked.length > 0;
    if (!covered) arrived = false;

    // Số thực về: đã có cây nhập kho thì chia theo cây, chưa có (số gõ tay) thì chia theo tỷ lệ số lượng.
    let movedActual = 0;
    if (l.unit !== l.per && l.actual > 0) {
      const weighed = l.per === "kg" && p.held.length + p.sentRolls > 0;
      movedActual = weighed
        ? pickedKg
        : l.qty > 0
          ? sumKg([(l.actual * Math.min(move, l.qty)) / l.qty])
          : 0;
    }
    made.push({ ...l, qty: move, actual: movedActual });
    const left = Math.max(sumKg([l.qty, -move]), p.sent);
    // Dòng không ghi số lượng thì còn cây đang giữ là còn ở lại.
    if (left > QTY_EPS || (l.qty === 0 && picked.length < p.held.length))
      rest.push({ ...l, qty: left, actual: Math.max(0, sumKg([l.actual, -movedActual])) });
  });
  need(made.length, "Chưa nhập số lượng tách cho dòng nào.");
  need(
    rest.length,
    "Tách hết mọi dòng thì đơn gốc không còn gì. Hãy để lại ít nhất một phần hàng ở đơn gốc.",
  );
  return { made, rest, rolls: madeRolls.flat(), madeRolls, arrived };
}

/**
 * Tách một phần hàng của đơn thành đơn mới, thường là phần đã về trước, để khách thanh toán phần đó trước trong
 * khi phần còn lại chờ hàng. Đơn mới giữ nguyên khách, nhà cung cấp, đơn vị vận chuyển, tỷ giá, giá bán, giá nhập,
 * cước, người phụ trách, chi nhánh và ngày đặt; có phiếu, mã QR, ảnh thanh toán và phiếu xuất của riêng nó.
 *  - `moves`: số lượng tách của từng dòng (xem `splitParts`). Cây đang giữ đi theo sang đơn mới.
 *  - Đơn mới chỉ vào thẳng "Đã về chờ thanh toán" khi hàng của nó đã nhập kho đủ. Chưa thì ở cùng cột với đơn gốc,
 *    hàng về vẫn phải qua bước Kiểm hàng về như mọi đơn.
 *  - Số đơn: xem `splitNos`. Các đơn tách về lại cùng một trạng thái thì tự gộp (xem `rejoin`).
 *  - `deposit`: phần tiền cọc của đơn gốc chuyển sang đơn mới; phiếu thu cọc được chia lại theo, tổng không đổi.
 *  - Chi phí khác, ảnh, phiếu đã xuất và các lần trả tiền nhà cung cấp ở lại đơn gốc.
 */
export function splitOrder(
  d: Data,
  id: number,
  input: { moves: number[]; deposit?: number },
) {
  const order = find(d, id);
  const parts = splitParts(d, order, input.moves);
  const deposit = input.deposit ?? 0;
  need(Number.isInteger(deposit) && deposit >= 0, "Tiền cọc chuyển sang đơn mới chưa đúng.");
  need(
    deposit <= order.deposit,
    order.deposit > 0
      ? `Đơn ${order.no} chỉ có cọc ${money(order.deposit)}, không chuyển nhiều hơn được.`
      : `Đơn ${order.no} không có tiền cọc để chuyển.`,
  );
  const at = now();
  const stage: Stage = isWaiting(order) && parts.arrived ? "arrived" : order.stage;
  const summary = parts.made.map(orderLineText).join("; ");
  const was = order.no;
  const nos = splitNos(d, order);
  order.no = nos.keep;
  const made: Order = {
    id: nextId(d),
    no: nos.made,
    customer: order.customer,
    customerId: order.customerId,
    supplierId: order.supplierId,
    carrierId: order.carrierId,
    payer: order.payer,
    date: order.date,
    stage,
    lines: parts.made,
    fxRate: order.fxRate,
    fxFinal: order.fxFinal,
    otherCost: 0,
    deposit: 0,
    note: order.note,
    labels: [...order.labels],
    photos: [],
    staffId: order.staffId,
    branchId: order.branchId,
    splitFrom: splitRoot(order),
    log: [
      { at, stage },
      { at, text: `Tách từ ${was}: ${summary}` },
    ],
  };
  d.orders.push(made);
  order.lines = parts.rest;
  for (const r of parts.rolls) r.orderId = made.id;
  if (deposit > 0) {
    // Phiếu thu cọc chia lại cho hai đơn, giữ ngày và hình thức của lần cọc gốc.
    const receipt = d.receipts.find((r) => r.orderId === order.id);
    const method = receipt?.method ?? "bank";
    const day = receipt?.date ?? order.date;
    order.deposit -= deposit;
    made.deposit = deposit;
    syncDeposit(d, order, method, day);
    syncDeposit(d, made, method, day);
  }
  order.log.push({
    at,
    text:
      `Tách sang ${made.no}: ${summary}` +
      (was === order.no ? "" : `. Phần còn lại đổi số từ ${was} thành ${order.no}`) +
      (deposit > 0 ? `. Chuyển ${money(deposit)} tiền cọc sang đơn đó` : ""),
  });
  // Đơn gốc chỉ còn lại phần đã xuất cho khách: coi là đã giao xong, chờ thanh toán, như sau một phiếu xuất.
  if (
    isWaiting(order) &&
    d.slips.some((s) => s.orderId === order.id) &&
    heldRolls(d, order.id).length === 0 &&
    !partlyShipped(d, order)
  )
    setStage(d, order, "arrived");
  return { order, made, rolls: parts.rolls.length };
}

/**
 * Hàng thực về lệch bao nhiêu so với số đặt của một dòng: âm là thiếu, dương là dư.
 * Đặt theo cây thì so số cây, theo ký thì so số ký. null khi dòng không ghi số lượng,
 * hoặc đặt theo mét, vì kho chỉ cân ký.
 */
export function arrivalGap(line: Pick<OrderLine, "qty" | "unit">, rolls: number, kg: number) {
  if (!line.qty || line.unit === "m") return null;
  return line.unit === "roll" ? rolls - line.qty : sumKg([kg, -line.qty]);
}

export const gapText = (gap: number, unit: Unit) =>
  gap ? `${gap < 0 ? "thiếu" : "dư"} ${qtyNum(Math.abs(gap))} ${UNIT_LABEL[unit]}` : "đủ";

export type ReceiveInput = {
  date: string;
  /** Kho nhận hàng; không ghi thì vào kho mặc định */
  warehouseId?: number | null;
  /** Có chuyển đơn sang "Đã về" sau khi nhập kho không */
  move: boolean;
  lines: {
    /** Vị trí dòng trong đơn */
    line: number;
    color: string;
    hex: string;
    lot: string;
    kgs: number[];
  }[];
};

/**
 * Hàng của đơn về tới: ghi từng cây vào tồn kho và giữ riêng cho đơn này. Tên vải lấy theo
 * Bảng thông tin vải; mã chưa có trong bảng thì được thêm vào, tên vải bổ sung sau ở đó.
 */
export function receiveOrder(d: Data, id: number, input: ReceiveInput) {
  const order = find(d, id);
  const lines = input.lines.filter((l) => l.kgs.length);
  need(lines.length, "Chưa nhập số ký của cây nào.");
  const again = d.rolls.some((r) => r.orderId === id);
  // Đối chiếu với số đặt, tính cả các lần về trước, để nhật ký ghi lại dòng nào thiếu hay dư.
  const before = receivedByLine(d, order);
  const gaps = order.lines.flatMap((l, i) => {
    const got = [...before[i], ...lines.filter((x) => x.line === i).flatMap((x) => x.kgs)];
    const gap = arrivalGap(l, got.length, sumKg(got));
    return gap ? [`${[l.product, l.color].filter(Boolean).join(" ")} ${gapText(gap, l.unit)}`] : [];
  });

  // Mỗi mã hàng một phiếu nhập, như khi nhập kho bằng tay.
  const groups = new Map<string, typeof lines>();
  for (const l of lines) {
    const code = fold(order.lines[l.line].product);
    groups.set(code, [...(groups.get(code) ?? []), l]);
  }
  const all: number[] = [];
  for (const group of groups.values()) {
    const text = order.lines[group[0].line].product;
    const known = findProduct(d, text);
    importRolls(d, {
      product: known ? { id: known.id } : { code: text },
      date: input.date,
      note: `Hàng về đơn ${order.no}, ${order.customer}`,
      orderId: id,
      warehouseId: input.warehouseId,
      lines: group.map((l) => {
        const ordered = order.lines[l.line];
        return {
          color: l.color,
          hex: l.hex,
          lot: l.lot,
          kgs: l.kgs,
          cost: ordered.per === "kg" ? ordered.cost : 0,
        };
      }),
    });
    for (const l of group) {
      all.push(...l.kgs);
      const ordered = order.lines[l.line];
      // Đặt theo cây, tính tiền theo ký: số ký thực về chính là tổng cân các cây.
      if (ordered.unit === "roll" && ordered.per === "kg")
        ordered.actual = sumKg([again ? ordered.actual : 0, ...l.kgs]);
    }
  }
  order.log.push({
    at: now(),
    text:
      `Nhập kho ${all.length} cây, ${kgText(sumKg(all))}` +
      (manyWarehouses(d) ? ` vào ${warehouseName(d, input.warehouseId)}` : "") +
      (gaps.length ? `. Lệch so với đơn: ${gaps.join("; ")}` : ""),
  });
  // Đơn tách có thể vừa gộp lại, nên trả về đơn còn trong sổ.
  const left = input.move ? changeStage(d, order, "arrived") : order;
  return { order: left, rolls: all.length, kg: sumKg(all) };
}

/**
 * Các dòng điền sẵn cho phiếu xuất của một đơn: cây đang giữ cho đơn, rồi tới hàng có sẵn trong kho.
 * `warehouseId` khác null thì chỉ lấy cây của kho đó, vì mỗi phiếu chỉ xuất từ một kho.
 */
export function slipDraftOf(d: Data, order: Order, warehouseId: number | null = null) {
  const draft: { productId: number; color: string; picked: number[]; price: number }[] = [];
  const priceOf = (productId: number, color: string) => {
    const mine = order.lines.filter(
      (l) => l.per === "kg" && l.price > 0 && findProduct(d, l.product)?.id === productId,
    );
    const line = mine.find((l) => fold(l.color) === fold(color)) ?? mine[0];
    return line?.price ?? lastPrice(d, productId, order.customerId);
  };
  const add = (productId: number, color: string, picked: number[]) => {
    const line = draft.find((x) => x.productId === productId && x.color === color);
    if (line) line.picked.push(...picked);
    else draft.push({ productId, color, picked, price: priceOf(productId, color) });
  };
  for (const r of heldRolls(d, order.id))
    if (inWarehouse(d, r, warehouseId)) add(r.productId, r.color, [r.id]);
  for (const l of order.lines) {
    const { product, color, rolls } = lineStock(d, l, order.id, warehouseId);
    if (product && color && rolls.length) add(product.id, color.name, []);
  }
  return draft;
}

/**
 * Đơn chưa đánh dấu hàng về mà mới giao được một phần: còn dòng chưa xuất cây nào, hoặc đặt theo cây mà
 * xuất chưa đủ cây. Đơn như vậy còn chờ hàng, xuất hết số đang giữ cũng chưa phải đã giao xong.
 */
function partlyShipped(d: Data, order: Order) {
  if (!isWaiting(order)) return false;
  const sent = d.slips.filter((s) => s.orderId === order.id).flatMap((s) => s.lines);
  return order.lines.some((line) => {
    const code = fold(line.product.trim());
    const color = fold(line.color.trim());
    const id = findProduct(d, line.product)?.id;
    const rolls = sent
      .filter(
        (s) =>
          (!color || fold(s.color.trim()) === color) &&
          // Hàng giao thẳng không có mã trong kho, chỉ còn chữ trên phiếu để so.
          (s.productId === null ? fold(s.label).includes(code) : s.productId === id),
      )
      .reduce((n, s) => n + s.rolls.length, 0);
    // Hai dòng cùng mã cùng màu thì số cây đặt cộng lại.
    const wanted = order.lines
      .filter((x) => x.unit === "roll" && fold(x.product.trim()) === code && fold(x.color.trim()) === color)
      .reduce((n, x) => n + x.qty, 0);
    return rolls === 0 || rolls < wanted;
  });
}

/**
 * Tạo phiếu xuất cho một đơn. Giao hết hàng đang giữ: đã có ảnh khách thanh toán thì đơn tự sang Hoàn thành,
 * chưa có thì đơn sang (hoặc ở lại) "Đã về chờ thanh toán".
 */
export function createOrderSlip(d: Data, orderId: number, input: SlipInput) {
  const order = find(d, orderId);
  const slip = createSlip(d, { ...input, orderId });
  order.log.push({ at: now(), text: `Xuất phiếu ${slip.no}, ${money(slip.total)}` });
  const shipped =
    order.stage !== "done" && heldRolls(d, orderId).length === 0 && !partlyShipped(d, order);
  const done = shipped && paymentProofs(order).length > 0;
  // Đơn tách có thể vừa gộp lại, nên trả về đơn còn trong sổ.
  let left = order;
  if (done) left = changeStage(d, order, "done");
  else if (shipped && isWaiting(order)) left = changeStage(d, order, "arrived");
  return { slip, done, awaiting: shipped && !done, order: left };
}

/** Đơn lưu từ bản trước: gắn với khách trong danh sách và đưa tiền cọc vào công nợ. */
export function upgradeOrder(d: Data, o: Order) {
  o.supplierId ??= null;
  o.carrierId ??= null;
  o.staffId ??= null;
  o.branchId ??= null;
  o.splitFrom ??= null;
  o.payer ??= "shop";
  for (const l of o.lines) {
    l.cost ??= 0;
    l.costCny ??= 0;
    l.shipCny ??= 0;
  }
  o.fxRate ??= 0;
  o.fxFinal ??= false;
  o.otherCost ??= 0;
  if (o.customerId != null) return;
  const name = fold(o.customer.trim());
  // Đơn cũ hay ghi tên gọi tắt, nên nhận cả khi chỉ có một khách mang tên chứa chữ đó.
  const close = d.customers.filter((c) => fold(c.name).includes(name));
  const customer =
    d.customers.find((c) => fold(c.name) === name) ??
    (name && close.length === 1 ? close[0] : customerByName(d, o.customer.trim() || "Khách lẻ"));
  o.customerId = customer.id;
  o.customer = customer.name;
  syncDeposit(d, o, "cash", o.date);
}

/** Ghi lại danh sách nhãn; nhãn có id = 0 là nhãn mới, nhãn bị bỏ thì gỡ khỏi mọi đơn. */
export function saveLabels(d: Data, labels: Label[]) {
  for (const l of labels) need(l.name.trim(), "Có nhãn chưa đặt tên.");
  d.labels = labels.map((l) => ({ ...l, name: l.name.trim(), id: l.id || nextId(d) }));
  const ids = new Set(d.labels.map((l) => l.id));
  for (const o of d.orders) o.labels = o.labels.filter((id) => ids.has(id));
  return true;
}
