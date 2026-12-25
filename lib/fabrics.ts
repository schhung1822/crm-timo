import { need, newProduct } from "./actions";
import { findColor } from "./colors";
import { fold } from "./format";
import { findProduct } from "./orders";
import type { Data, PriceChange, Product } from "./types";

/**
 * Bảng thông tin vải (mục Tài liệu): mỗi dòng là một mã vải (`Product`) kèm bảng màu của vải đó.
 * Lên đơn, nhập kho, xuất kho đều chọn vải và màu từ bảng này.
 */

export type FabricInput = Pick<
  Product,
  | "code"
  | "fabric"
  | "width"
  | "composition"
  | "weight"
  | "price"
  | "per"
  | "costCny"
  | "supplierId"
  | "note"
> & {
  /** Tên các màu trong bảng màu của vải, theo đúng thứ tự hiển thị */
  colors: string[];
};

export const blankFabric = (): FabricInput => ({
  code: "",
  fabric: "",
  width: "",
  composition: "",
  weight: "",
  price: 0,
  per: "kg",
  costCny: 0,
  supplierId: null,
  note: "",
  colors: [],
});

export const fabricInput = (p: Product): FabricInput => ({
  code: p.code,
  fabric: p.fabric,
  width: p.width,
  composition: p.composition,
  weight: p.weight,
  price: p.price,
  per: p.per,
  costCny: p.costCny,
  supplierId: p.supplierId,
  note: p.note,
  colors: p.colors.map((c) => c.name),
});

/** Một mã vải đang được dùng ở đâu, để hiện trong bảng và chặn xoá. */
export function fabricUsage(d: Data, p: Product) {
  const stock = d.rolls.filter((r) => r.productId === p.id && r.slipId === null);
  const lines = d.orders.filter((o) => o.lines.some((l) => findProduct(d, l.product)?.id === p.id));
  return {
    rolls: d.rolls.filter((r) => r.productId === p.id).length,
    stockRolls: stock.length,
    stockKg: stock.reduce((n, r) => n + r.kg, 0),
    imports: d.imports.filter((i) => i.productId === p.id).length,
    slips: d.slips.filter((s) => s.lines.some((l) => l.productId === p.id)).length,
    orders: lines.length,
    openOrders: lines.filter((o) => o.stage !== "done").length,
  };
}

/** Số cây còn trong kho của một màu thuộc mã vải. */
export const colorStock = (d: Data, p: Product, color: string) =>
  d.rolls.filter((r) => r.productId === p.id && r.slipId === null && fold(r.color) === fold(color))
    .length;

/** Lịch sử giá bán của một vải, lần mới nhất trước; `prev` là lần ngay trước đó (null ở lần đầu). */
export const priceHistory = (p: Product): (PriceChange & { prev: PriceChange | null })[] =>
  p.prices.map((x, i) => ({ ...x, prev: p.prices[i - 1] ?? null })).reverse();

/**
 * Thêm vải mới (`id` = null) hoặc sửa thông tin và bảng màu của một vải có sẵn. Đặt giá, đổi giá hay
 * đổi cách tính giá thì ghi một dòng vào lịch sử giá, kèm tên người đổi (`author`).
 */
export function saveFabric(d: Data, id: number | null, input: FabricInput, author = "") {
  const code = input.code.trim().toUpperCase();
  const fabric = input.fabric.trim();
  need(code, "Chưa nhập mã vải.");
  need(fabric, "Chưa nhập tên vải.");
  const clash = d.products.find((p) => p.id !== id && fold(p.code) === fold(code));
  need(!clash, `Mã ${code} đã có trong bảng (${clash?.fabric}).`);
  need(input.price >= 0, "Giá bán chưa hợp lệ.");
  need(Number.isFinite(input.costCny) && input.costCny >= 0, "Giá nhập chưa hợp lệ.");
  need(
    input.supplierId === null || d.suppliers.some((s) => s.id === input.supplierId),
    "Nhà cung cấp đã chọn không còn trong danh sách, hãy chọn lại.",
  );

  const colors: Product["colors"] = [];
  for (const raw of input.colors) {
    const listed = findColor(d, raw);
    need(
      listed,
      `Màu "${raw.trim()}" chưa có trong danh sách màu. Hãy thêm màu ở tab Bảng màu trước.`,
    );
    if (!colors.some((c) => c.name === listed.name))
      colors.push({ name: listed.name, hex: listed.hex });
  }

  let product = d.products.find((p) => p.id === id);
  if (id !== null) need(product, "Không tìm thấy mã vải này, có thể vừa bị xoá.");
  if (product) {
    // Màu còn cây trong kho thì phải ở lại bảng màu, nếu không số tồn của màu đó sẽ không hiện ra nữa.
    for (const c of product.colors) {
      const left = colorStock(d, product, c.name);
      need(
        !left || colors.some((x) => fold(x.name) === fold(c.name)),
        `Màu ${c.name} còn ${left} cây trong kho của mã ${product.code} nên chưa bỏ khỏi bảng màu được.`,
      );
    }
    // Đơn ghi vải bằng chữ (mã, hoặc "mã + tên vải"): đổi mã hay tên thì các dòng đó đổi theo mã mới.
    if (fold(product.code) !== fold(code) || fold(product.fabric) !== fold(fabric))
      for (const o of d.orders)
        for (const l of o.lines) if (findProduct(d, l.product)?.id === product.id) l.product = code;
  } else {
    product = newProduct(d, { code, fabric, width: "" });
    d.products.push(product);
  }
  // Chưa có giá mà chỉ đổi đ/kg sang đ/m thì chưa có gì để ghi.
  if (product.price !== input.price || (input.price > 0 && product.per !== input.per))
    product.prices.push({
      at: new Date().toISOString(),
      price: input.price,
      per: input.per,
      author: author.trim(),
    });
  Object.assign(product, {
    code,
    fabric,
    width: input.width.trim(),
    composition: input.composition.trim(),
    weight: input.weight.trim(),
    price: input.price,
    per: input.per,
    costCny: input.costCny,
    supplierId: input.supplierId,
    note: input.note.trim(),
    colors,
  });
  return product;
}

export function deleteFabric(d: Data, id: number) {
  const product = d.products.find((p) => p.id === id);
  need(product, "Không tìm thấy mã vải này, có thể vừa bị xoá.");
  const u = fabricUsage(d, product);
  need(
    u.rolls + u.imports + u.slips + u.orders === 0,
    `Mã ${product.code} đã có phát sinh (${u.rolls} cây, ${u.orders} đơn, ${u.slips} phiếu xuất) nên không xoá được.`,
  );
  d.products = d.products.filter((p) => p.id !== id);
}
