import { need, newProduct } from "./actions";
import { colorCode, findColor, saveColor, searchColors } from "./colors";
import { fold } from "./format";
import { findProduct, orderLineText } from "./orders";
import type {
  Data,
  OrderLine,
  PaletteColor,
  PriceChange,
  Product,
  Return,
  ReturnItem,
  SlipLine,
} from "./types";

/**
 * Bảng thông tin vải (mục Tài liệu): mỗi dòng là một mã vải (`Product`) kèm bảng màu của vải đó.
 * Lên đơn, nhập kho, xuất kho đều chọn vải và màu từ bảng này.
 */

/** Một dòng trong bảng màu của vải lúc đang nhập. */
export type FabricColor = {
  name: string;
  /** Mã màu riêng trong mã vải này (số trên thẻ màu, vd. "05"); rỗng = chưa ghi */
  code: string;
  /**
   * Chỉ có với dòng còn sửa được tên (AI đọc từ ảnh): màu hiển thị dùng để thêm màu vào danh sách màu dùng
   * chung lúc lưu vải, nếu tên đó chưa có trong danh sách.
   */
  hex?: string;
  /** Tên màu đúng như in trên ảnh, chỉ để người nhập đối chiếu, không lưu */
  original?: string;
  /**
   * Tên màu AI đọc được, khi tên đó đã là của một màu khác nên dòng này phải mang tên riêng có kèm mã (xem
   * `twinName`). Để người nhập so hai màu và đổi về màu có sẵn nếu thật ra là một; không lưu.
   */
  twin?: string;
};

/** Mã màu riêng của vải như người dùng gõ hoặc AI đọc: bỏ dấu # và khoảng trắng, viết hoa. "01#" thành "01". */
export const cleanColorCode = (s: string | null | undefined) =>
  (s ?? "").replace(/[#\s]+/g, "").toUpperCase().slice(0, 12);

/** Khoá để so trùng mã màu trong một mã vải: "5", "05" và "5#" là cùng một mã. Rỗng = chưa có mã. */
export function colorCodeKey(s: string | null | undefined) {
  const code = cleanColorCode(s);
  return /^\d+$/.test(code) ? String(Number(code)) : code;
}

/** Tên riêng cho một màu trùng tên với màu khác, thêm mã vải và mã màu: "Xanh ngọc W102-05". */
export const twinName = (name: string, fabric: string, code: string) =>
  [name, [fabric.trim(), cleanColorCode(code)].filter(Boolean).join("-")].filter(Boolean).join(" ");

/** Sửa mã vải hay mã màu trên form thì tên tự đặt theo mã cũng đổi theo; tên người nhập đã tự sửa thì giữ. */
export const renameTwin = (
  c: FabricColor,
  was: { fabric: string; code: string },
  now: { fabric: string; code: string },
): FabricColor =>
  c.twin && c.name === twinName(c.twin, was.fabric, was.code)
    ? { ...c, name: twinName(c.twin, now.fabric, now.code) }
    : c;

/** Tên màu gọn: bỏ khoảng trắng thừa. */
export const tidyColorName = (s: string) => s.trim().replace(/\s+/g, " ");

/**
 * Những dòng đang sai trong bảng màu của một vải, theo vị trí dòng: thiếu tên, trùng mã màu, hoặc cùng một màu
 * xuất hiện hai lần. Hộp sửa vải dùng để báo ngay tại dòng; `saveFabric` kiểm lại y như vậy lúc lưu.
 */
export function colorProblems(d: Data, colors: FabricColor[]): Map<number, string> {
  const problems = new Map<number, string>();
  const nameOf = (c: FabricColor) => findColor(d, c.name)?.name ?? tidyColorName(c.name);
  colors.forEach((c, i) => {
    const name = nameOf(c);
    if (!name) return void problems.set(i, "Chưa có tên màu.");
    const key = colorCodeKey(c.code);
    for (let j = 0; j < i; j++) {
      const other = colors[j];
      if (fold(nameOf(other)) === fold(name)) {
        const code = cleanColorCode(other.code);
        return void problems.set(
          i,
          `Trùng màu ${name} với dòng ${code ? `mã ${code}` : `thứ ${j + 1}`}. Đổi tên hoặc bỏ bớt một dòng.`,
        );
      }
      if (key && colorCodeKey(other.code) === key)
        return void problems.set(i, `Trùng mã màu ${cleanColorCode(c.code)} với màu ${nameOf(other)}.`);
    }
  });
  return problems;
}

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
  /** Các màu trong bảng màu của vải, theo đúng thứ tự hiển thị */
  colors: FabricColor[];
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
  colors: p.colors.map((c) => ({ name: c.name, code: cleanColorCode(c.code) })),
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
 *
 * Trong bảng màu của vải, mỗi màu chỉ có một dòng và mỗi mã màu chỉ dùng cho một màu. Dòng có kèm màu hiển
 * thị (`hex`, do AI đọc từ ảnh) mà tên chưa có trong danh sách màu dùng chung thì màu đó được thêm vào danh
 * sách trong cùng lần lưu.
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
    input.supplierId === null ||
      d.suppliers.some((s) => s.id === input.supplierId && s.kind === "fabric"),
    "Nhà cung cấp đã chọn không còn trong danh sách, hãy chọn lại.",
  );

  const colors: Product["colors"] = [];
  for (const raw of input.colors) {
    const name = tidyColorName(raw.name);
    need(name, "Có dòng trong bảng màu chưa có tên màu. Hãy nhập tên hoặc bỏ dòng đó.");
    const colorCode = cleanColorCode(raw.code);
    let listed = findColor(d, name);
    if (!listed) {
      need(
        raw.hex,
        `Màu "${name}" chưa có trong danh sách màu. Hãy thêm màu ở tab Bảng màu trước.`,
      );
      listed = saveColor(d, null, { name, hex: raw.hex });
    }
    const same = colors.find((c) => c.name === listed.name);
    if (same) {
      // Cùng một màu ghi hai lần với cùng mã (hoặc không mã) thì coi như một dòng.
      need(
        !colorCode || !same.code || colorCodeKey(same.code) === colorCodeKey(colorCode),
        `Màu ${listed.name} có hai dòng với hai mã (${same.code} và ${colorCode}) trong bảng màu của ${code}. Hãy đổi tên một dòng hoặc bỏ bớt.`,
      );
      same.code ||= colorCode;
      continue;
    }
    const twin = colorCode
      ? colors.find((c) => colorCodeKey(c.code) === colorCodeKey(colorCode))
      : undefined;
    need(
      !twin,
      `Mã màu ${colorCode} đang ghi cho cả ${twin?.name} và ${listed.name}. Trong một mã vải, mỗi mã màu chỉ dùng cho một màu.`,
    );
    colors.push({ name: listed.name, hex: listed.hex, code: colorCode });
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

/**
 * Mã màu in trước tên màu trên các phiếu (đặt hàng, xuất kho, trả hàng): mã riêng của màu trong mã vải đó (số
 * trên thẻ màu) nếu vải có ghi, không thì mã #N của Bảng màu chung. Cùng quy tắc với tệp PDF bảng thông tin vải,
 * để khách và kho đối chiếu được. Rỗng nếu màu chưa có trong danh sách màu.
 * Mã được tra lúc mở phiếu chứ không lưu trên phiếu, nên sửa mã màu của vải thì phiếu cũ cũng hiện mã mới (tên
 * màu trên phiếu cũng đổi theo như vậy khi đổi tên màu).
 */
export function colorCodeOn(d: Data, product: Product | undefined, color: string): string {
  const name = fold(color.trim());
  if (!name) return "";
  const own = product?.colors.find((c) => fold(c.name) === name)?.code?.trim();
  if (own) return own;
  const listed = findColor(d, color);
  return listed ? colorCode(listed) : "";
}

/** Mã màu của một dòng trên đơn đặt hàng: tên hàng gõ trên đơn ứng với mã vải nào thì lấy mã màu của vải đó. */
export const orderLineColorCode = (d: Data, l: Pick<OrderLine, "product" | "color">) =>
  colorCodeOn(d, findProduct(d, l.product), l.color);

/** Mã màu của một dòng phiếu xuất. Hàng giao thẳng không gắn mã hàng thì dò theo tên hàng ghi trên dòng. */
export const slipLineColorCode = (d: Data, l: Pick<SlipLine, "productId" | "label" | "color">) =>
  colorCodeOn(
    d,
    d.products.find((p) => p.id === l.productId) ?? findProduct(d, l.label),
    l.color,
  );

/** Mã màu của một dòng phiếu trả hàng: theo dòng của phiếu xuất gốc, không còn phiếu gốc thì dò theo tên hàng. */
export function returnItemColorCode(d: Data, ret: Pick<Return, "slipId">, item: ReturnItem) {
  const line = d.slips.find((s) => s.id === ret.slipId)?.lines[item.line];
  return slipLineColorCode(d, {
    productId: line?.productId ?? null,
    label: item.label,
    color: item.color,
  });
}

/** Tên màu kèm mã đứng trước, dạng chữ thường: "05 Xanh đậu". */
export const withColorCode = (code: string, color: string) =>
  [code, color.trim()].filter(Boolean).join(" ");

/** Màu của một mã vải như xưởng gọi: mã màu đứng trước, tên theo sau, "05 Xanh đậu". */
export const colorText = (d: Data, product: Product | undefined, color: string) =>
  withColorCode(colorCodeOn(d, product, color), color);

/** Màu của một dòng đơn đặt hàng, kèm mã. */
export const orderLineColor = (d: Data, l: Pick<OrderLine, "product" | "color">) =>
  colorText(d, findProduct(d, l.product), l.color);

/** Một dòng đơn đặt hàng đầy đủ, màu kèm mã: "W101, 05 Xanh đậu, 3 cây". */
export const orderLineFull = (d: Data, l: OrderLine) =>
  orderLineText({ ...l, color: orderLineColor(d, l) });

/** Màu của một dòng phiếu xuất, kèm mã. */
export const slipLineColor = (d: Data, l: Pick<SlipLine, "productId" | "label" | "color">) =>
  withColorCode(slipLineColorCode(d, l), l.color);

/**
 * Tra mã màu trên thẻ cho nhiều dòng đơn một lượt (ô tìm đơn): lập sẵn bảng tra mã vải nên không dò lại cả Bảng
 * thông tin vải ở từng dòng. Rỗng nếu vải chưa ghi mã cho màu đó.
 */
export function orderCodeFinder(d: Data) {
  const byName = new Map<string, Product>();
  for (const p of d.products) {
    byName.set(fold(`${p.code} ${p.fabric}`), p);
    byName.set(fold(p.code), p);
  }
  return (l: Pick<OrderLine, "product" | "color">) => {
    const color = fold(l.color.trim());
    const p = byName.get(fold(l.product.trim()));
    return p?.colors.find((c) => fold(c.name) === color)?.code?.trim() ?? "";
  };
}

/** Vải đã ghi mã màu trên thẻ cho ít nhất một màu: khi đó gõ số là tìm theo mã của vải, không phải số #N chung. */
const hasColorCodes = (p: Product | undefined) => !!p?.colors.some((c) => cleanColorCode(c.code));

/** Đang gõ một mã màu của vải ("05", "5", "05#") chứ không phải tên màu. */
export const isCodeQuery = (p: Product | undefined, query: string) =>
  hasColorCodes(p) && /^\d+#?$/.test(query.trim());

/**
 * Tìm màu để đặt hay nhập một mã vải: màu trong bảng màu của vải đứng trước. Vải có mã màu thì gõ số chỉ ra màu
 * mang mã đó của chính vải này ("5" và "05" là một), không ra màu #5 của Bảng màu chung hay của vải khác; muốn tìm
 * theo số chung thì gõ kèm dấu #, ví dụ "#5". Vải chưa ghi mã màu nào thì tìm theo số chung như trước.
 */
export function searchFabricColors(
  d: Data,
  product: Product | undefined,
  query: string,
  skip: string[] = [],
): PaletteColor[] {
  const own = (product?.colors ?? []).flatMap((c) => {
    const listed = findColor(d, c.name);
    return listed ? [{ listed, code: cleanColorCode(c.code) }] : [];
  });
  const hidden = new Set(skip.map((n) => fold(n)));
  const open = own.filter((c) => !hidden.has(fold(c.listed.name)));
  const ownFirst = (found: PaletteColor[]) => {
    const mine = open.map((c) => c.listed).filter((c) => found.includes(c));
    return [...mine, ...found.filter((c) => !mine.includes(c))];
  };
  const q = query.trim();
  if (!q || q.startsWith("#") || !hasColorCodes(product)) return ownFirst(searchColors(d, q, skip));

  const key = colorCodeKey(q);
  const exact = open.filter((c) => c.code && colorCodeKey(c.code) === key);
  if (exact.length) return exact.map((c) => c.listed);
  const near = open.filter((c) => c.code.startsWith(cleanColorCode(q))).map((c) => c.listed);
  if (isCodeQuery(product, q))
    return near.length
      ? near
      : open.filter((c) => c.listed.name.includes(q)).map((c) => c.listed);
  const named = d.palette.filter((c) => !hidden.has(fold(c.name)) && fold(c.name).includes(fold(q)));
  return ownFirst([...new Set([...near, ...named.sort((a, b) => a.code - b.code)])]);
}
