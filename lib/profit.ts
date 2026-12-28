import {
  awaitingPayment,
  billed,
  findProduct,
  heldRolls,
  lineShipVnd,
  orderFx,
  orderReady,
} from "./orders";
import { colorText } from "./fabrics";
import { fold, sumKg } from "./format";
import { branchName, orderBranch } from "./places";
import { itemRestocked, lineNet, lineTotal } from "./queries";
import type { Data, Order, OrderLine, Product, Return, Roll, Slip } from "./types";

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

/** Giá vốn của một dòng lấy từ đâu, theo thứ tự ưu tiên. Hai nguồn sau là số ước, chưa phải giá đã chốt. */
export type CostSource =
  /** Giá nhập ghi trên đơn */
  | "order"
  /** Giá nhập ghi trên chính các cây đã xuất hoặc đang giữ cho đơn */
  | "stock"
  /** Bình quân giá nhập các cây cùng mã vải trong sổ */
  | "average"
  /** Giá nhập tệ của mã vải trong Bảng thông tin vải, nhân tỷ giá */
  | "fabric";

/** Doanh thu, chi phí và lãi của một dòng hàng (một màu của một mã vải) trên đơn hoặc phiếu. */
export type LineEconomics = {
  /** Mã vải trong Bảng thông tin vải; không có thì là hàng ngoài bảng, xem `text` */
  product: Product | undefined;
  /** Tên hàng ghi trên đơn hoặc phiếu */
  text: string;
  color: string;
  /** Số ký hoặc mét bán ra, đã trừ hàng trả; null = chưa biết */
  amount: number | null;
  per: "kg" | "m";
  /** Tiền bán sau khi trừ hàng trả */
  revenue: number | null;
  /** Tiền hàng khách trả lại hoặc được giảm, đã trừ trong `revenue` */
  returned: number;
  cost: number | null;
  costFrom: CostSource | null;
  shipping: number;
  /** Phần chi phí khác của đơn chia cho dòng này, theo doanh thu */
  other: number;
  /** null khi dòng chưa đủ số liệu, hoặc cả đơn chưa tính được lãi */
  profit: number | null;
  estimated: boolean;
};

export type Economics = {
  /** Doanh thu theo giá bán, đã trừ hàng trả; null khi còn dòng chưa có giá bán hoặc chưa tính được số lượng */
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
  /** Có dòng chưa chốt giá nhập, đang ước theo kho hoặc theo Bảng thông tin vải */
  assumed: boolean;
  /** Hàng đã giao xong: doanh thu tính theo phiếu xuất thật. Còn lại là số dự kiến */
  settled: boolean;
  /** Lý do chưa tính được lãi */
  missing: "price" | "cost" | "qty" | null;
  lines: LineEconomics[];
};

/** Tra nhanh cây, phiếu và hàng trả khi tính lãi cho nhiều đơn, để không dò lại cả sổ với từng đơn. */
export type ProfitIndex = {
  rolls: Map<number, Roll>;
  byProduct: Map<number, Roll[]>;
  slips: Map<number, Slip[]>;
  returns: Map<number, Return[]>;
};

export function profitIndex(d: Data): ProfitIndex {
  const group = <T,>(list: T[], key: (x: T) => number | null) => {
    const map = new Map<number, T[]>();
    for (const x of list) {
      const k = key(x);
      if (k === null) continue;
      const mine = map.get(k);
      if (mine) mine.push(x);
      else map.set(k, [x]);
    }
    return map;
  };
  return {
    rolls: new Map(d.rolls.map((r) => [r.id, r])),
    byProduct: group(d.rolls, (r) => r.productId),
    slips: group(d.slips, (s) => s.orderId),
    returns: group(d.returns, (r) => r.slipId),
  };
}

type UnitCost = { unit: number; from: CostSource };

/**
 * Giá vốn một ký hoặc mét khi đơn hay cây chưa ghi giá nhập: bình quân các cây đơn đang giữ, rồi các cây cùng màu,
 * rồi cả mã vải, cuối cùng là giá nhập tệ ở Bảng thông tin vải. Cây ghi giá theo ký nên hàng tính mét chỉ có
 * nguồn cuối.
 */
function fallbackCost(
  d: Data,
  ix: ProfitIndex,
  product: Product | undefined,
  color: string,
  per: "kg" | "m",
  fx: number,
  orderId: number | null,
): UnitCost | null {
  if (!product) return null;
  if (per === "kg") {
    const priced = (ix.byProduct.get(product.id) ?? []).filter((r) => r.cost > 0 && r.kg > 0);
    const same = priced.filter((r) => fold(r.color) === fold(color.trim()));
    const mean = (rolls: Roll[], from: CostSource): UnitCost | null => {
      const kg = rolls.reduce((n, r) => n + r.kg, 0);
      return kg > 0 ? { unit: rolls.reduce((n, r) => n + r.kg * r.cost, 0) / kg, from } : null;
    };
    const held = orderId === null ? [] : same.filter((r) => r.orderId === orderId);
    const found = mean(held, "stock") ?? mean(same, "average") ?? mean(priced, "average");
    if (found) return found;
  }
  return product.costCny > 0 && product.per === per
    ? { unit: product.costCny * fx, from: "fabric" }
    : null;
}

/** Một dòng phiếu xuất: tiền đã trừ lõi và hàng trả, giá vốn theo từng cây. `gross`, `back`: số ký cân cả lõi. */
function shippedLine(d: Data, ix: ProfitIndex, slip: Slip, at: number) {
  const l = slip.lines[at];
  const product = d.products.find((p) => p.id === l.productId) ?? findProduct(d, l.label);
  let returned = 0;
  let returnedKg = 0;
  // Hàng khách trả đã nhập lại kho thì không còn là hàng đã bán, không tính giá vốn.
  const restocked = new Set<number>();
  // Số ký cắt trả lẻ đã nhập lại kho: trừ vốn theo bình quân các cây còn lại của dòng.
  let cut = 0;
  for (const ret of ix.returns.get(slip.id) ?? []) {
    const items = ret.items.filter((i) => i.line === at);
    const kg = sumKg(items.map((i) => i.kg));
    returned += Math.round(kg * l.price);
    returnedKg += kg;
    for (const i of items)
      if (itemRestocked(ret, i)) {
        if (i.roll !== null) restocked.add(i.roll);
        else cut += i.kg;
      }
  }
  let cost: number | null = 0;
  let from: CostSource = "stock";
  let gross = 0;
  let back = 0;
  l.rolls.forEach((r, i) => {
    gross += r.kg;
    if (restocked.has(i)) {
      back += r.kg;
      return;
    }
    const own = r.rollId === null ? 0 : (ix.rolls.get(r.rollId)?.cost ?? 0);
    if (own > 0) {
      if (cost !== null) cost += r.kg * own;
      return;
    }
    const guess = fallbackCost(d, ix, product, l.color, "kg", d.settings.fxRate, null);
    if (!guess) cost = null;
    else {
      from = guess.from;
      if (cost !== null) cost += r.kg * guess.unit;
    }
  });
  if (cut > 0) {
    const sold = gross - back;
    if (cost !== null && sold > 0) cost *= Math.max(0, 1 - cut / sold);
    back += cut;
  }
  const line: LineEconomics = {
    product,
    text: l.label,
    color: l.color,
    amount: sumKg([lineNet(l), -returnedKg]),
    per: "kg",
    revenue: lineTotal(l) - returned,
    returned,
    cost: cost === null ? null : Math.round(cost),
    costFrom: cost === null ? null : from,
    shipping: 0,
    other: 0,
    profit: null,
    estimated: false,
  };
  return { line, gross, back };
}

/** Chia một số tiền nguyên theo tỷ trọng; phần lẻ dồn vào phần cuối để tổng luôn khớp. */
function share(total: number, weights: number[]) {
  const all = weights.reduce((n, w) => n + w, 0);
  let left = total;
  return weights.map((w, i) => {
    const part =
      i === weights.length - 1 ? left : Math.round(all > 0 ? (total * w) / all : total / weights.length);
    left -= part;
    return part;
  });
}

const lineKey = (product: Product | undefined, text: string, color: string) =>
  `${product ? product.id : fold(text.trim())}|${fold(color.trim())}`;

/**
 * Doanh thu, giá vốn, cước vận chuyển và lãi tạm tính của một đơn, kèm từng dòng.
 *  - Đơn đang chạy: doanh thu theo giá bán và số lượng trên đơn, là số dự kiến.
 *  - Đơn đã giao (hoàn thành, hoặc đã xuất hết chờ khách trả tiền): dòng nào có phiếu xuất thì theo phiếu, tức đã trừ
 *    lõi và hàng khách trả. Dòng không có phiếu thì vẫn theo đơn.
 *  - Giá vốn theo giá nhập trên đơn; đơn lấy hàng trong kho thì theo giá nhập của các cây. Chưa có cả hai thì ước
 *    theo `fallbackCost`, trừ khi `strict` (hộp chốt giá nhập cần thấy dòng nào chưa nhập).
 */
export function orderEconomics(
  d: Data,
  o: Order,
  { strict = false, index = profitIndex(d) }: { strict?: boolean; index?: ProfitIndex } = {},
): Economics {
  const slips = index.slips.get(o.id) ?? [];
  const settled = o.stage === "done" || (slips.length > 0 && awaitingPayment(d, o));
  const fx = orderFx(d, o);

  const lines = o.lines.map((l): LineEconomics & { unit: number; ship: number } => {
    const product = findProduct(d, l.product);
    let amount = billed(l);
    let estimated = false;
    if (amount === null && l.unit === "roll" && l.per === "kg" && l.qty > 0) {
      amount = l.qty * rollKgEstimate(d, l.product);
      estimated = true;
    }
    amount ||= null;
    const own = lineCostVnd(d, o, l);
    const price: UnitCost | null =
      own > 0
        ? { unit: own, from: "order" }
        : strict
          ? null
          : fallbackCost(d, index, product, l.color, l.per, fx, o.id);
    const ship = lineShipVnd(d, o, l);
    return {
      product,
      text: l.product,
      color: l.color,
      amount,
      per: l.per,
      revenue: amount && l.price > 0 ? Math.round(amount * l.price) : null,
      returned: 0,
      cost: amount && price ? Math.round(amount * price.unit) : null,
      costFrom: price?.from ?? null,
      shipping: amount ? Math.round(amount * ship) : 0,
      other: 0,
      profit: null,
      estimated,
      unit: price?.unit ?? 0,
      ship,
    };
  });
  const extra: LineEconomics[] = [];

  if (settled && slips.length) {
    const shipped = new Map<string, ReturnType<typeof shippedLine>[]>();
    for (const slip of slips)
      slip.lines.forEach((_, at) => {
        const s = shippedLine(d, index, slip, at);
        const key = lineKey(s.line.product, s.line.text, s.line.color);
        shipped.set(key, [...(shipped.get(key) ?? []), s]);
      });
    for (const [key, parts] of shipped) {
      const mine = lines.filter((l) => lineKey(l.product, l.text, l.color) === key);
      if (!mine.length) {
        extra.push(...parts.map((s) => s.line));
        continue;
      }
      const total = (pick: (s: (typeof parts)[number]) => number) =>
        parts.reduce((n, s) => n + pick(s), 0);
      const weights = mine.map((l) => l.revenue ?? l.amount ?? 0);
      const split = (n: number) => share(Math.round(n), weights);
      const revenue = split(total((s) => s.line.revenue ?? 0));
      const returned = split(total((s) => s.line.returned));
      // Chia số ký đến phần trăm ký, cùng tỷ trọng với tiền.
      const net = split(total((s) => s.line.amount ?? 0) * 100);
      const gross = split(total((s) => s.gross) * 100);
      const back = split(total((s) => s.back) * 100);
      const cost = parts.some((s) => s.line.cost === null) ? null : split(total((s) => s.line.cost!));
      const from = parts.find((s) => s.line.costFrom !== "stock")?.line.costFrom ?? "stock";
      mine.forEach((l, i) => {
        l.revenue = revenue[i];
        l.returned = returned[i];
        if (l.costFrom === "order") {
          // Tiền vải trả nhà cung cấp theo số ký của đơn; chưa ghi số ký thực về thì theo số ký đã xuất.
          if (l.per === "kg") {
            const bought = l.estimated || !l.amount ? gross[i] / 100 : l.amount;
            l.cost = Math.round(bought * l.unit) - Math.round((back[i] / 100) * l.unit);
            l.shipping = Math.round(bought * l.ship);
          }
        } else if (!strict) {
          l.cost = cost?.[i] ?? null;
          l.costFrom = cost ? from : null;
        }
        if (l.per === "kg" || l.costFrom !== "order") {
          l.amount = net[i] / 100;
          l.per = "kg";
        }
        l.estimated = false;
      });
    }
  }

  const all: LineEconomics[] = [...lines, ...extra];
  let missing: Economics["missing"] = null;
  for (const l of all) {
    if (l.amount === null) missing = "qty";
    else if (l.revenue === null) missing ??= "price";
    else if (l.cost === null) missing ??= "cost";
  }
  const sum = (pick: (l: LineEconomics) => number | null) =>
    all.length && all.every((l) => pick(l) !== null)
      ? all.reduce((n, l) => n + pick(l)!, 0)
      : null;
  const revenue = sum((l) => l.revenue);
  const cost = sum((l) => l.cost);
  const shipping = all.reduce((n, l) => n + l.shipping, 0);
  const profit = revenue !== null && cost !== null ? revenue - cost - shipping - o.otherCost : null;
  const others = share(o.otherCost, all.map((l) => Math.max(0, l.revenue ?? 0)));
  return {
    revenue,
    cost,
    shipping,
    other: o.otherCost,
    profit,
    margin: profit !== null && revenue ? profit / revenue : null,
    estimated: all.some((l) => l.estimated),
    provisional: o.lines.some((l) => l.costCny > 0 || l.shipCny > 0) && !o.fxFinal,
    assumed: all.some((l) => l.costFrom === "average" || l.costFrom === "fabric"),
    settled,
    missing: profit === null ? (missing ?? "qty") : null,
    lines: all.map((l, i) => ({
      product: l.product,
      text: l.text,
      color: l.color,
      amount: l.amount,
      per: l.per,
      revenue: l.revenue,
      returned: l.returned,
      cost: l.cost,
      costFrom: l.costFrom,
      shipping: l.shipping,
      other: others[i],
      profit: profit === null ? null : l.revenue! - l.cost! - l.shipping - others[i],
      estimated: l.estimated,
    })),
  };
}

/** Một đơn, một phiếu bán thẳng (không theo đơn nào), hoặc một lần giảm trừ công nợ không gắn phiếu. */
export type ProfitDoc = {
  key: string;
  kind: "order" | "slip" | "discount";
  id: number;
  no: string;
  date: string;
  customerId: number;
  /** Chi nhánh của đơn, hoặc của kho xuất; null = kho dùng chung */
  branchId: number | null;
  supplierId: number | null;
  settled: boolean;
  estimated: boolean;
  provisional: boolean;
  assumed: boolean;
  missing: Economics["missing"];
  lines: LineEconomics[];
};

/** Số cộng dồn của các dòng đã tính được lãi. `revenue` đã trừ `returned`. */
export type ProfitSum = {
  revenue: number;
  returned: number;
  cost: number;
  shipping: number;
  other: number;
  profit: number;
  margin: number | null;
  kg: number;
  m: number;
};

export function profitSum(lines: LineEconomics[]): ProfitSum {
  const counted = lines.filter((l) => l.profit !== null);
  const sum = (pick: (l: LineEconomics) => number | null) =>
    counted.reduce((n, l) => n + (pick(l) ?? 0), 0);
  const revenue = sum((l) => l.revenue);
  const profit = sum((l) => l.profit);
  return {
    revenue,
    returned: sum((l) => l.returned),
    cost: sum((l) => l.cost),
    shipping: sum((l) => l.shipping),
    other: sum((l) => l.other),
    profit,
    margin: revenue > 0 ? profit / revenue : null,
    kg: sum((l) => (l.per === "kg" ? l.amount : 0)),
    m: sum((l) => (l.per === "m" ? l.amount : 0)),
  };
}

/** Phiếu xuất không theo đơn nào: dòng chưa rõ giá nhập thì chỉ bỏ riêng dòng đó, các dòng khác vẫn tính. */
function slipDoc(d: Data, ix: ProfitIndex, s: Slip): ProfitDoc {
  const lines = s.lines.map((_, at) => {
    const { line } = shippedLine(d, ix, s, at);
    return { ...line, profit: line.cost === null ? null : line.revenue! - line.cost };
  });
  const warehouse = d.warehouses.find((w) => w.id === s.warehouseId);
  return {
    key: `slip-${s.id}`,
    kind: "slip",
    id: s.id,
    no: s.no,
    date: s.date,
    customerId: s.customerId,
    branchId: warehouse?.branchId ?? null,
    supplierId: null,
    settled: true,
    estimated: false,
    provisional: false,
    assumed: lines.some((l) => l.costFrom === "average" || l.costFrom === "fabric"),
    missing: lines.some((l) => l.profit === null) ? "cost" : null,
    lines,
  };
}

/**
 * Lãi tạm tính của một tháng ("YYYY-MM"): các đơn đặt trong tháng, cộng các phiếu xuất trong tháng không theo đơn nào,
 * trừ các lần giảm trừ công nợ không gắn phiếu. Phiếu của đơn đã nằm trong đơn nên không cộng hai lần; hàng trả được
 * trừ vào đúng đơn hoặc phiếu đã bán, dù khách trả ở tháng sau.
 */
export function monthProfit(d: Data, ym: string, index = profitIndex(d)) {
  const inMonth = (x: { date: string }) => x.date.startsWith(ym);
  const orders = d.orders.filter(inMonth).map((o): ProfitDoc => {
    const e = orderEconomics(d, o, { index });
    return {
      key: `order-${o.id}`,
      kind: "order",
      id: o.id,
      no: o.no,
      date: o.date,
      customerId: o.customerId,
      branchId: orderBranch(d, o),
      supplierId: o.supplierId,
      settled: e.settled,
      estimated: e.estimated,
      provisional: e.provisional,
      assumed: e.assumed,
      missing: e.missing,
      lines: e.lines,
    };
  });
  const direct = d.slips
    .filter((s) => s.orderId === null && inMonth(s))
    .map((s) => slipDoc(d, index, s));
  const discounts = d.returns
    .filter((r) => r.slipId === null && inMonth(r))
    .map(
      (r): ProfitDoc => ({
        key: `discount-${r.id}`,
        kind: "discount",
        id: r.id,
        no: r.no,
        date: r.date,
        customerId: r.customerId,
        branchId: null,
        supplierId: null,
        settled: true,
        estimated: false,
        provisional: false,
        assumed: false,
        missing: null,
        lines: [
          {
            product: undefined,
            text: "Giảm trừ không gắn phiếu",
            color: "",
            amount: 0,
            per: "kg",
            revenue: -r.amount,
            returned: r.amount,
            cost: 0,
            costFrom: null,
            shipping: 0,
            other: 0,
            profit: -r.amount,
            estimated: false,
          },
        ],
      }),
    );
  const docs = [...orders, ...direct, ...discounts];
  const sum = (list: ProfitDoc[]) => profitSum(list.flatMap((x) => x.lines));
  const counted = docs.filter((x) => x.lines.some((l) => l.profit !== null));
  return {
    docs,
    /** Đơn, phiếu có ít nhất một dòng đã tính được lãi */
    counted,
    /** Đơn, phiếu còn dòng chưa tính được lãi */
    lacking: docs.filter((x) => x.missing !== null),
    total: sum(docs),
    orders: sum(orders),
    direct: sum([...direct, ...discounts]),
    /** Hàng đã giao: doanh thu là số thật trên phiếu */
    settled: sum(docs.filter((x) => x.settled)),
    /** Đơn đang chạy: số dự kiến */
    running: sum(docs.filter((x) => !x.settled)),
    estimated: counted.filter((x) => x.estimated).length,
    provisional: counted.filter((x) => x.provisional).length,
    assumed: counted.filter((x) => x.assumed).length,
  };
}

export type MonthProfit = ReturnType<typeof monthProfit>;

export type ProfitDim = "fabric" | "color" | "customer" | "doc" | "supplier" | "branch";

export type ProfitGroup = {
  key: string;
  name: string;
  /** Các đơn, phiếu góp vào nhóm này */
  docs: ProfitDoc[];
  lines: LineEconomics[];
  sum: ProfitSum;
};

/** Chia lãi của tháng theo mã vải, màu, khách, chứng từ, nhà cung cấp hoặc chi nhánh. Cộng các nhóm lại đúng bằng tổng. */
export function profitGroups(d: Data, docs: ProfitDoc[], dim: ProfitDim): ProfitGroup[] {
  const groups = new Map<string, Omit<ProfitGroup, "sum">>();
  const fabric = (l: LineEconomics) =>
    l.product ? [l.product.code, l.product.fabric].filter(Boolean).join(" ") : l.text;
  const place = (x: ProfitDoc, l: LineEconomics): [key: string, name: string] => {
    switch (dim) {
      case "fabric":
        return [l.product ? `p${l.product.id}` : fold(l.text), fabric(l)];
      case "color":
        return [
          lineKey(l.product, l.text, l.color),
          [l.product?.code ?? l.text, colorText(d, l.product, l.color)].filter(Boolean).join(", "),
        ];
      case "customer":
        return [
          `c${x.customerId}`,
          d.customers.find((c) => c.id === x.customerId)?.name ?? "Khách đã xoá",
        ];
      case "doc":
        return [x.key, x.no];
      case "supplier":
        return x.supplierId === null
          ? ["stock", "Hàng có sẵn trong kho"]
          : [
              `s${x.supplierId}`,
              d.suppliers.find((s) => s.id === x.supplierId)?.name ?? "Nhà cung cấp đã xoá",
            ];
      case "branch":
        return x.branchId === null
          ? ["none", "Bán thẳng từ kho dùng chung"]
          : [`b${x.branchId}`, branchName(d, x.branchId)];
    }
  };
  for (const x of docs)
    for (const l of x.lines) {
      if (l.profit === null) continue;
      const [key, name] = place(x, l);
      const g = groups.get(key) ?? { key, name, docs: [], lines: [] };
      if (g.docs.at(-1) !== x) g.docs.push(x);
      g.lines.push(l);
      groups.set(key, g);
    }
  return [...groups.values()].map((g) => ({ ...g, sum: profitSum(g.lines) }));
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
 * trước; dòng "chưa giao cho ai" luôn đứng cuối. Cùng cách tính với phần đơn đặt hàng của
 * `monthProfit`; phiếu bán thẳng không ghi người phụ trách nên không có ở đây.
 */
export function staffSales(d: Data, ym: string): StaffSales[] {
  const map = new Map<number | null, StaffSales>();
  const index = profitIndex(d);
  for (const o of d.orders) {
    if (!o.date.startsWith(ym)) continue;
    const e = orderEconomics(d, o, { index });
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
