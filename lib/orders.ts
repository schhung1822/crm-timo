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
import { canTake, lastPrice } from "./queries";
import type {
  Data,
  Label,
  Order,
  OrderLine,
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

export const orderLineText = (l: OrderLine) =>
  [l.product, l.color, l.qty > 0 && `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}`]
    .filter(Boolean)
    .join(", ");

/** Lúc đơn vào trạng thái hiện tại, để đơn mới chuyển nằm trên cùng. */
export const movedAt = (o: Order) => o.log.findLast((x) => x.stage)?.at ?? "";

const now = () => new Date().toISOString();

/** Mã hàng trong kho ứng với chữ gõ trên đơn: đúng mã, hoặc đủ "mã + tên vải". */
export function findProduct(d: Data, text: string) {
  const t = fold(text.trim());
  if (!t) return undefined;
  return d.products.find((p) => fold(p.code) === t || fold(`${p.code} ${p.fabric}`) === t);
}

/** Cây trong kho mà một dòng của đơn lấy được. Dòng không ghi màu thì tính mọi màu. */
export function lineStock(
  d: Data,
  line: Pick<OrderLine, "product" | "color">,
  orderId: number | null = null,
) {
  const product = findProduct(d, line.product);
  const wanted = fold(line.color.trim());
  const color = product?.colors.find((c) => fold(c.name) === wanted);
  const rolls: Roll[] = product
    ? d.rolls.filter(
        (r) =>
          r.productId === product.id && canTake(r, orderId) && (!wanted || r.color === color?.name),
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

/** Khách hay nhà cung cấp chọn trong danh sách, hoặc thêm mới ngay lúc lên đơn. */
export type PartyInput = { id: number } | { name: string; phone: string; address?: string };

export type OrderInput = Omit<
  Order,
  "id" | "no" | "log" | "customer" | "customerId" | "supplierId" | "fxRate" | "fxFinal" | "otherCost"
> & {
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
    !d.suppliers.some((s) => fold(s.name) === fold(name)),
    `Đã có nhà cung cấp tên "${name}". Hãy chọn trong danh sách.`,
  );
  const supplier = { id: nextId(d), name, phone: input.phone.trim(), note: "" };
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

/** `keep`: màu đã có sẵn trong đơn đang sửa, được giữ nguyên dù chưa vào danh sách màu. */
function build(d: Data, input: OrderInput, keep: string[] = []) {
  need(input.date, "Chưa chọn ngày đặt.");
  const lines = input.lines
    .map((l) => ({ ...l, product: l.product.trim(), color: l.color.trim() }))
    .filter((l) => l.product || l.color || l.qty || l.price || l.cost || l.costCny)
    // Màu trong danh sách thì ghi đúng tên chuẩn của danh sách.
    .map((l) => ({ ...l, color: findColor(d, l.color)?.name ?? l.color }));
  requireColors(d, lines.map((l) => l.color), keep);
  for (const l of lines) {
    need(l.product, "Có dòng chưa nhập sản phẩm.");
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
    payer: input.payer,
    date: input.date,
    stage: input.stage,
    lines,
    deposit: input.deposit,
    note: input.note.trim(),
    labels: input.labels,
    photos: input.photos,
    staffId: input.staffId,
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

export function createOrder(d: Data, input: OrderInput) {
  need(input.stage !== "done", "Đơn mới chưa thể Hoàn thành: cần ảnh thanh toán của khách trước.");
  const order: Order = {
    ...build(d, input),
    fxRate: 0,
    fxFinal: false,
    otherCost: 0,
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
  const { stage, ...next } = build(d, input, order.lines.map((l) => l.color));
  needPayment(order, stage);
  Object.assign(order, next);
  setStage(d, order, stage);
  syncDeposit(d, order, input.depositMethod, today());
  return order;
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
  setStage(d, order, stage);
  return order;
}

/** Tỷ giá đồng/¥ gần nhất đã chốt cho một đơn, để điền sẵn cho đơn sau; chưa có thì lấy mặc định ở Cài đặt. */
export function lastFxRate(d: Data, except?: number) {
  const done = d.orders.findLast((o) => o.id !== except && o.fxRate > 0);
  return done?.fxRate ?? d.settings.fxRate;
}

/** Tỷ giá dùng để tính giá vốn của đơn: đã chốt thì lấy của đơn, chưa thì lấy mặc định. */
export const orderFx = (d: Data, o: Pick<Order, "fxRate">) => o.fxRate > 0 ? o.fxRate : d.settings.fxRate;

/**
 * Nhà cung cấp, giá nhập (tệ) và tỷ giá của đơn, điền sau khi lên đơn (nhân viên bán hàng không phải nhập).
 * `costsCny` theo thứ tự các dòng của đơn; dòng để 0 mà trước đó chỉ có giá bằng đồng thì giữ giá cũ.
 * Giá đồng của mỗi dòng có giá tệ = giá tệ × tỷ giá, làm tròn đến đồng.
 */
export function setOrderSupply(
  d: Data,
  id: number,
  input: {
    supplierId: number | null;
    payer: Payer;
    costsCny: number[];
    fxRate: number;
    fxFinal: boolean;
    otherCost: number;
  },
) {
  const order = find(d, id);
  need(
    input.supplierId === null || d.suppliers.some((s) => s.id === input.supplierId),
    "Không tìm thấy nhà cung cấp này, có thể vừa bị xoá. Hãy chọn lại.",
  );
  need(
    !d.payments.some((p) => p.orderId === id && p.supplierId !== input.supplierId),
    "Đơn đã có lần trả tiền cho nhà cung cấp khác nên không đổi được.",
  );
  need(input.costsCny.length === order.lines.length, "Số dòng giá nhập không khớp với đơn.");
  need(
    input.costsCny.every((c) => Number.isFinite(c) && c >= 0),
    "Giá nhập tệ chưa đúng.",
  );
  need(Number.isFinite(input.fxRate) && input.fxRate >= 0, "Tỷ giá chưa đúng.");
  need(
    input.fxRate > 0 || !input.costsCny.some((c) => c > 0),
    "Có giá nhập bằng tệ thì cần nhập tỷ giá đồng/¥.",
  );
  need(Number.isFinite(input.otherCost) && input.otherCost >= 0, "Chi phí khác chưa đúng.");
  need(!input.fxFinal || input.fxRate > 0, "Chưa nhập tỷ giá thì chưa chốt được.");

  const before = { fx: order.fxRate, final: order.fxFinal };
  order.supplierId = input.supplierId;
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
  });
  const fxNote =
    input.fxRate > 0
      ? `Tỷ giá ${num(input.fxRate)} đ/¥${input.fxFinal ? ", đã chốt theo số thực trả" : ", tạm tính"}`
      : "";
  const changedFx = before.fx !== input.fxRate || before.final !== input.fxFinal;
  order.log.push({
    at: now(),
    text: ["Cập nhật nhà cung cấp và giá nhập", changedFx && fxNote].filter(Boolean).join(". "),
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
    "Đơn đã có lần trả tiền nhà cung cấp nên không xoá được.",
  );
  d.orders = d.orders.filter((o) => o !== order);
  d.receipts = d.receipts.filter((r) => r.orderId !== id);
  for (const r of d.rolls) if (r.orderId === id) r.orderId = null;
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
      (gaps.length ? `. Lệch so với đơn: ${gaps.join("; ")}` : ""),
  });
  if (input.move) setStage(d, order, "arrived");
  return { order, rolls: all.length, kg: sumKg(all) };
}

/** Các dòng điền sẵn cho phiếu xuất của một đơn: cây đang giữ cho đơn, rồi tới hàng có sẵn trong kho. */
export function slipDraftOf(d: Data, order: Order) {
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
  for (const r of heldRolls(d, order.id)) add(r.productId, r.color, [r.id]);
  for (const l of order.lines) {
    const { product, color, rolls } = lineStock(d, l, order.id);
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
  if (done) setStage(d, order, "done");
  else if (shipped && stageIndex(order.stage) < stageIndex("arrived")) setStage(d, order, "arrived");
  return { slip, done, awaiting: shipped && !done };
}

/** Đơn lưu từ bản trước: gắn với khách trong danh sách và đưa tiền cọc vào công nợ. */
export function upgradeOrder(d: Data, o: Order) {
  o.supplierId ??= null;
  o.staffId ??= null;
  o.payer ??= "shop";
  for (const l of o.lines) {
    l.cost ??= 0;
    l.costCny ??= 0;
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
