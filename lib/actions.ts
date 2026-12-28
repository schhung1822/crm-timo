import { findColor, requireColors } from "./colors";
import { fold, kg as kgText, sumKg } from "./format";
import { rollWarehouse, warehouseIdOf, warehouseName } from "./places";
import {
  balanceOf,
  canTake,
  lineNet,
  lineTotal,
  lotsOf,
  netKg,
  OTHER_REASON,
  returnedKeys,
  returnedKg,
  returnTarget,
} from "./queries";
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

/**
 * Các nghiệp vụ ghi dữ liệu. Mỗi hàm sửa trực tiếp bản nháp `d` và ném lỗi
 * kèm câu báo cho người dùng nếu không hợp lệ; `mutate` sẽ bỏ bản nháp khi có lỗi.
 */

export const nextId = (d: Data) => ++d.seq.id;
export const docNo = (prefix: string, n: number) => `${prefix}${String(n).padStart(4, "0")}`;

export function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Một mã vải mới, các thông tin còn lại của Bảng thông tin vải để trống. */
export const newProduct = (
  d: Data,
  info: Pick<Product, "code" | "fabric" | "width">,
): Product => ({
  id: nextId(d),
  ...info,
  composition: "",
  weight: "",
  price: 0,
  per: "kg",
  costCny: 0,
  supplierId: null,
  prices: [],
  note: "",
  colors: [],
  photos: [],
});

export type ImportInput = {
  /**
   * Mã có sẵn, hoặc mã chưa có trong Bảng thông tin vải: chỉ cần mã, nhập xong mã được thêm vào bảng,
   * tên vải và khổ bổ sung sau ở đó.
   */
  product: { id: number } | { code: string; fabric?: string; width?: string };
  date: string;
  note: string;
  /** Hàng về cho một đơn đặt hàng thì giữ riêng cho đơn đó */
  orderId?: number;
  /** Kho nhận hàng; không ghi thì vào kho mặc định (kho đầu danh sách) */
  warehouseId?: number | null;
  lines: { color: string; hex: string; lot: string; kgs: number[]; cost?: number }[];
};

export function importRolls(d: Data, input: ImportInput) {
  need(input.date, "Chưa chọn ngày nhập.");
  const lines = input.lines.filter((l) => l.color.trim() || l.kgs.length);
  need(lines.length, "Chưa có màu nào để nhập.");
  for (const l of lines) {
    need(l.color.trim(), "Có dòng đã nhập số ký nhưng chưa có tên màu.");
    need(l.kgs.length, `Màu ${l.color.trim()} chưa có số ký.`);
  }
  requireColors(d, lines.map((l) => l.color));
  need(
    input.warehouseId == null || d.warehouses.some((w) => w.id === input.warehouseId),
    "Kho nhập không còn trong danh sách, hãy chọn lại kho.",
  );
  const warehouseId = warehouseIdOf(d, input.warehouseId);

  let product;
  if ("id" in input.product) {
    const { id } = input.product;
    product = d.products.find((p) => p.id === id);
    need(product, "Chưa chọn mã hàng.");
  } else {
    const code = input.product.code.trim().toUpperCase();
    need(code, "Chưa nhập mã hàng.");
    need(
      !d.products.some((p) => p.code === code),
      `Mã ${code} đã có. Hãy chuyển sang "Mã có sẵn" để nhập thêm.`,
    );
    product = newProduct(d, {
      code,
      fabric: input.product.fabric?.trim() ?? "",
      width: input.product.width?.trim() ?? "",
    });
    d.products.push(product);
  }

  const all: number[] = [];
  for (const l of lines) {
    // Tên và màu hiển thị luôn lấy từ danh sách màu dùng chung.
    const listed = findColor(d, l.color)!;
    const name = listed.name;
    let color = product.colors.find((c) => fold(c.name) === fold(name));
    if (!color) {
      color = { name, hex: listed.hex };
      product.colors.push(color);
    }
    for (const kg of l.kgs) {
      all.push(kg);
      d.rolls.push({
        id: nextId(d),
        productId: product.id,
        color: color.name,
        kg,
        lot: l.lot.trim(),
        date: input.date,
        slipId: null,
        orderId: input.orderId ?? null,
        cost: l.cost ?? 0,
        warehouseId,
      });
    }
  }

  const doc = {
    id: nextId(d),
    no: docNo("PN", ++d.seq.import),
    productId: product.id,
    date: input.date,
    rolls: all.length,
    kg: sumKg(all),
    note: input.note.trim(),
    warehouseId,
  };
  d.imports.push(doc);
  return doc;
}

export function addProductPhotos(d: Data, productId: number, ids: string[]) {
  const product = d.products.find((p) => p.id === productId);
  need(product, "Không tìm thấy mã hàng này.");
  product.photos.push(...ids);
}

export function removeProductPhoto(d: Data, productId: number, id: string) {
  const product = d.products.find((p) => p.id === productId);
  need(product, "Không tìm thấy mã hàng này.");
  product.photos = product.photos.filter((x) => x !== id);
}

export function updateRoll(d: Data, id: number, patch: Pick<Roll, "kg" | "lot">) {
  const roll = d.rolls.find((r) => r.id === id);
  need(roll && roll.slipId === null, "Cây này không còn trong kho.");
  need(patch.kg > 0, "Số ký chưa hợp lệ.");
  roll.kg = patch.kg;
  roll.lot = patch.lot.trim();
}

export function deleteRoll(d: Data, id: number) {
  const roll = d.rolls.find((r) => r.id === id);
  need(roll && roll.slipId === null, "Cây này không còn trong kho.");
  d.rolls = d.rolls.filter((r) => r.id !== id);
}

export type SlipInput = {
  customerId: number | null;
  date: string;
  lines: SlipLine[];
  orderId?: number | null;
  /** Kho xuất hàng; không ghi thì là kho mặc định (kho đầu danh sách) */
  warehouseId?: number | null;
};

/** Kiểm tra và dựng phiếu xuất nhưng chưa ghi, dùng cho cả xem trước lẫn lưu. */
export function buildSlip(d: Data, input: SlipInput): Slip {
  need(
    input.customerId !== null && d.customers.some((c) => c.id === input.customerId),
    "Chưa chọn khách hàng.",
  );
  need(input.date, "Chưa chọn ngày xuất.");
  need(input.lines.length, "Phiếu chưa có mặt hàng nào.");
  need(
    input.warehouseId == null || d.warehouses.some((w) => w.id === input.warehouseId),
    "Kho xuất không còn trong danh sách, hãy chọn lại kho.",
  );
  const warehouseId = warehouseIdOf(d, input.warehouseId);
  const used = new Set<number>();
  for (const l of input.lines) {
    const name = [l.label.trim(), l.color.trim()].filter(Boolean).join(" – ");
    need(l.label.trim(), "Có dòng giao thẳng chưa nhập tên hàng.");
    need(l.rolls.length, `${name}: chưa có cây nào.`);
    need(l.price > 0, `${name}: chưa nhập đơn giá.`);
    need(l.core >= 0, `${name}: số ký trừ lõi chưa hợp lệ.`);
    for (const { rollId, kg } of l.rolls) {
      need(
        kg > l.core,
        `${name}: cây ${kgText(kg)} không nặng hơn lõi ${kgText(l.core)}, hãy xem lại số trừ lõi.`,
      );
      if (rollId === null) continue;
      const roll = d.rolls.find((r) => r.id === rollId);
      need(
        roll && roll.slipId === null && !used.has(rollId),
        `${name}: có cây không còn trong kho, hãy chọn lại.`,
      );
      need(canTake(roll, input.orderId ?? null), `${name}: có cây đang giữ cho đơn đặt hàng khác.`);
      // Mỗi phiếu chỉ xuất từ một kho, để tồn của từng kho trừ đúng.
      need(
        rollWarehouse(d, roll) === warehouseId,
        `${name}: có cây không nằm ở ${warehouseName(d, warehouseId) || "kho xuất của phiếu"}. Mỗi phiếu chỉ xuất hàng từ một kho, hãy chọn lại cây hoặc lập phiếu riêng cho kho kia.`,
      );
      used.add(rollId);
    }
  }
  return {
    id: 0,
    no: "Bản nháp",
    customerId: input.customerId,
    date: input.date,
    lines: input.lines,
    total: input.lines.reduce((sum, l) => sum + lineTotal(l), 0),
    orderId: input.orderId ?? null,
    // Phiếu chỉ có hàng giao thẳng thì không đụng tới kho nào.
    warehouseId: used.size ? warehouseId : null,
  };
}

export function createSlip(d: Data, input: SlipInput) {
  const slip = buildSlip(d, input);
  slip.id = nextId(d);
  slip.no = docNo("PX", ++d.seq.slip);
  for (const line of slip.lines)
    for (const { rollId } of line.rolls) {
      const roll = d.rolls.find((r) => r.id === rollId);
      if (roll) roll.slipId = slip.id;
    }
  d.slips.push(slip);
  return slip;
}

export function createReceipt(d: Data, input: Omit<Receipt, "id" | "no" | "orderId">) {
  need(input.amount > 0, "Chưa nhập số tiền thu.");
  need(input.date, "Chưa chọn ngày thu.");
  const receipt = {
    ...input,
    note: input.note.trim(),
    id: nextId(d),
    no: docNo("PT", ++d.seq.receipt),
    orderId: null,
  };
  d.receipts.push(receipt);
  return receipt;
}

export type ReturnInput = {
  customerId: number;
  date: string;
  /** Lý do chọn trong `RETURN_REASONS` */
  reason: string;
  note: string;
} & (
  | {
      slipId: number;
      /** Cây trả nguyên, dạng "dòng-cây" */
      keys: string[];
      /** Phần cắt trả lẻ của từng dòng, số ký tính tiền */
      cuts?: { line: number; kg: number }[];
      /** Đưa hàng về tồn kho để bán tiếp */
      restock: boolean;
      /** Kho nhận lại hàng; không ghi thì về kho đã xuất phiếu đó */
      warehouseId?: number | null;
    }
  | { slipId: null; amount: number }
);

/** Giá nhập bình quân mỗi ký của các cây trong một dòng phiếu, cho cây lẻ cắt ra từ đó. 0 = chưa biết. */
function lineCost(d: Data, line: SlipLine) {
  const rolls = line.rolls.flatMap(({ rollId, kg }) => {
    const cost = d.rolls.find((r) => r.id === rollId)?.cost ?? 0;
    return cost > 0 ? [{ kg, cost }] : [];
  });
  const weight = sumKg(rolls.map((r) => r.kg));
  return weight ? Math.round(rolls.reduce((n, r) => n + r.kg * r.cost, 0) / weight) : 0;
}

/**
 * Khách trả hàng đã xuất, hoặc giảm trừ công nợ không gắn phiếu. Trả hàng chỉ đi từ phiếu xuất: đơn chưa xuất thì hàng
 * vẫn là của kho, chỉ cần sửa đơn. Đơn giữ nguyên bước; cây về kho thành hàng bán tự do.
 */
export function createReturn(d: Data, input: ReturnInput) {
  const reason = input.reason.trim();
  const note = input.note.trim();
  need(input.date, "Chưa chọn ngày trả.");
  need(reason, "Chưa chọn lý do.");
  need(reason !== OTHER_REASON || note, "Hãy ghi rõ lý do ở ô Ghi chú.");
  const items: ReturnItem[] = [];
  let amount = 0;
  let warehouseId: number | null = null;

  if (input.slipId === null) {
    amount = input.amount;
    need(amount > 0, "Chưa nhập số tiền giảm trừ.");
  } else {
    const slip = d.slips.find((s) => s.id === input.slipId && s.customerId === input.customerId);
    need(slip, "Chưa chọn phiếu xuất.");
    need(input.date >= slip.date, `Ngày trả không thể trước ngày xuất phiếu ${slip.no}.`);
    const cuts = input.cuts ?? [];
    need(input.keys.length || cuts.length, "Chưa chọn cây nào, cũng chưa nhập số ký cắt trả.");
    need(
      input.warehouseId == null || d.warehouses.some((w) => w.id === input.warehouseId),
      "Kho nhận không còn trong danh sách, hãy chọn lại kho.",
    );
    const place = warehouseIdOf(d, input.warehouseId ?? slip.warehouseId);
    /** Hàng không còn cây gốc trong sổ (giao thẳng, cắt lẻ) thì về kho thành một cây mới. */
    const stockNew = (l: SlipLine, kg: number) => {
      const target = returnTarget(d, l);
      if (!target) return null;
      const lots = lotsOf(d, l);
      const roll: Roll = {
        id: nextId(d),
        productId: target.product.id,
        color: target.color,
        kg,
        lot: lots.length === 1 ? lots[0] : "",
        date: input.date,
        slipId: null,
        orderId: null,
        cost: lineCost(d, l),
        warehouseId: place,
      };
      d.rolls.push(roll);
      return roll.id;
    };

    const done = returnedKeys(d, slip.id);
    for (const key of input.keys) {
      need(!done.has(key), "Có cây đã được trả trước đó.");
      done.add(key);
      const [line, roll] = key.split("-").map(Number);
      const l = slip.lines[line];
      need(l?.rolls[roll], "Có cây không còn trên phiếu xuất, hãy chọn lại.");
      const { rollId, kg } = l.rolls[roll];
      const stocked = d.rolls.find((r) => r.id === rollId && r.slipId === slip.id);
      let back: number | null = null;
      if (input.restock && stocked) {
        stocked.slipId = null;
        stocked.orderId = null;
        stocked.warehouseId = place;
        back = stocked.id;
      } else if (input.restock) back = stockNew(l, kg);
      // Khách chỉ trả tiền phần ký đã trừ lõi nên trả hàng cũng tính theo số đó.
      items.push({
        line,
        roll,
        label: l.label,
        color: l.color,
        kg: netKg(kg, l.core),
        price: l.price,
        rollId: back,
      });
    }
    for (const { line, kg } of cuts) {
      const l = slip.lines[line];
      need(l, "Chưa chọn mặt hàng trả.");
      need(kg > 0, `${l.label}: số ký cắt trả chưa hợp lệ.`);
      items.push({
        line,
        roll: null,
        label: l.label,
        color: l.color,
        kg,
        price: l.price,
        rollId: input.restock ? stockNew(l, kg) : null,
      });
    }
    // Làm tròn theo từng mặt hàng, giống cách tính trên phiếu xuất.
    slip.lines.forEach((l, i) => {
      const kg = sumKg(items.filter((x) => x.line === i).map((x) => x.kg));
      const left = sumKg([lineNet(l), -returnedKg(d, slip.id, i)]);
      need(kg <= left, `${l.label}: chỉ còn ${kgText(left)} chưa trả.`);
      amount += Math.round(kg * l.price);
    });
    if (items.some((i) => i.rollId !== null)) warehouseId = place;
  }

  const ret: Return = {
    id: nextId(d),
    no: docNo("TH", ++d.seq.ret),
    customerId: input.customerId,
    date: input.date,
    slipId: input.slipId,
    items,
    amount,
    restocked: items.some((i) => i.rollId !== null),
    reason,
    warehouseId,
    note,
  };
  d.returns.push(ret);
  return ret;
}

export function saveCustomer(d: Data, id: number | null, input: Omit<Customer, "id">) {
  const name = input.name.trim();
  need(name, "Chưa nhập tên khách hàng.");
  need(
    !d.customers.some((c) => c.id !== id && fold(c.name) === fold(name)),
    `Đã có khách tên "${name}".`,
  );
  const clean = {
    name,
    phone: input.phone.trim(),
    address: input.address.trim(),
    note: input.note.trim(),
    opening: input.opening,
  };
  const existing = d.customers.find((c) => c.id === id);
  if (existing) {
    for (const o of d.orders) if (o.customerId === id) o.customer = name;
    return Object.assign(existing, clean);
  }
  const customer = { id: nextId(d), ...clean };
  d.customers.push(customer);
  return customer;
}

export function deleteCustomer(d: Data, id: number) {
  const customer = d.customers.find((c) => c.id === id);
  need(customer, "Không tìm thấy khách.");
  const used = [...d.slips, ...d.receipts, ...d.returns].some((x) => x.customerId === id);
  need(!used, "Khách đã có giao dịch nên không xoá được.");
  need(!d.orders.some((o) => o.customerId === id), "Khách đang có đơn đặt hàng nên không xoá được.");
  need(balanceOf(d, customer) === 0, "Khách còn nợ đầu kỳ nên không xoá được.");
  d.customers = d.customers.filter((c) => c.id !== id);
}
