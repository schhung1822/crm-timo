import { nextId, need } from "./actions";
import { fold } from "./format";
import type { Data, PaletteColor } from "./types";

/**
 * Danh sách màu dùng chung. Cây, phiếu, đơn lưu theo tên màu nên tên trong danh sách là duy nhất
 * (không phân biệt hoa thường, dấu) và đổi tên màu thì đổi theo ở mọi nơi đang dùng.
 */

export const GRAY = "#8c9490";

/** Mã màu như hiển thị: #1, #2... */
export const colorCode = (c: Pick<PaletteColor, "code">) => `#${c.code}`;

export const findColor = (d: Data, name: string) =>
  d.palette.find((c) => fold(c.name) === fold(name.trim()));

/** Màu hiển thị của một màu theo tên; màu chưa vào danh sách thì lấy ở mã hàng, không có thì xám. */
export function colorHex(d: Data, name: string) {
  const listed = findColor(d, name);
  if (listed) return listed.hex;
  for (const p of d.products) {
    const c = p.colors.find((x) => fold(x.name) === fold(name.trim()));
    if (c) return c.hex;
  }
  return GRAY;
}

/** Tìm trong danh sách theo tên hoặc mã (gõ "12" hay "#12"). */
export function searchColors(d: Data, query: string, skip: string[] = []) {
  const q = fold(query.trim().replace(/^#/, ""));
  const hidden = new Set(skip.map(fold));
  return d.palette
    .filter((c) => !hidden.has(fold(c.name)))
    .filter(
      (c) => !q || fold(c.name).includes(q) || String(c.code) === q || String(c.code).startsWith(q),
    )
    .sort((a, b) => a.code - b.code);
}

const normalizeHex = (hex: string) => {
  const h = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(h)) return h;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(h);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : null;
};

/** Một màu được dùng ở đâu, để báo trước khi xoá và hiện ở tab Bảng màu của Bảng thông tin vải. */
export function colorUsage(d: Data, name: string) {
  const same = (c: string) => fold(c) === fold(name.trim());
  const inStock = d.rolls.filter((r) => r.slipId === null && same(r.color));
  return {
    products: d.products.filter((p) => p.colors.some((c) => same(c.name))).length,
    rolls: d.rolls.filter((r) => same(r.color)).length,
    stockRolls: inStock.length,
    stockKg: inStock.reduce((n, r) => n + r.kg, 0),
    orders: d.orders.filter((o) => o.lines.some((l) => same(l.color))).length,
    openOrders: d.orders.filter((o) => o.stage !== "done" && o.lines.some((l) => same(l.color)))
      .length,
    slips: d.slips.filter((s) => s.lines.some((l) => same(l.color))).length,
    returns: d.returns.filter((r) => r.items.some((i) => same(i.color))).length,
  };
}

const isUsed = (u: ReturnType<typeof colorUsage>) =>
  u.products + u.rolls + u.orders + u.slips + u.returns > 0;

/** Màu đang được dùng ở cây, đơn, phiếu hay mã hàng nhưng chưa có trong danh sách. */
export function unlistedColors(d: Data) {
  const seen = new Map<string, { name: string; hex: string }>();
  const see = (name: string, hex?: string) => {
    const n = name.trim();
    if (!n || findColor(d, n)) return;
    const key = fold(n);
    if (!seen.has(key) || (hex && seen.get(key)!.hex === GRAY))
      seen.set(key, { name: n, hex: hex ?? GRAY });
  };
  for (const p of d.products) for (const c of p.colors) see(c.name, c.hex);
  for (const r of d.rolls) see(r.color);
  for (const o of d.orders) for (const l of o.lines) see(l.color);
  for (const s of d.slips) for (const l of s.lines) see(l.color);
  for (const r of d.returns) for (const i of r.items) see(i.color);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

const nextCode = (d: Data) => d.palette.reduce((n, c) => Math.max(n, c.code), 0) + 1;

export type ColorInput = { name: string; hex: string; code?: number };

/** Thêm màu mới hoặc sửa màu có sẵn (`id`). Đổi tên hay màu hiển thị thì đổi theo ở mọi nơi đang dùng. */
export function saveColor(d: Data, id: number | null, input: ColorInput) {
  const name = input.name.trim().replace(/\s+/g, " ");
  need(name, "Chưa nhập tên màu.");
  const hex = normalizeHex(input.hex);
  need(hex, "Màu hiển thị chưa đúng, ví dụ #ffffff.");
  const clash = d.palette.find((c) => c.id !== id && fold(c.name) === fold(name));
  need(!clash, `Đã có màu "${clash?.name}" (${clash ? colorCode(clash) : ""}) trong danh sách.`);
  const code = input.code ?? (id === null ? nextCode(d) : d.palette.find((c) => c.id === id)?.code);
  need(code !== undefined && Number.isInteger(code) && code > 0, "Mã màu phải là số nguyên dương.");
  const taken = d.palette.find((c) => c.id !== id && c.code === code);
  need(!taken, `Mã #${code} đã dùng cho màu "${taken?.name}".`);

  if (id === null) {
    const color: PaletteColor = { id: nextId(d), code, name, hex };
    d.palette.push(color);
    return color;
  }
  const color = d.palette.find((c) => c.id === id);
  need(color, "Không tìm thấy màu này, có thể vừa bị xoá.");
  const was = color.name;
  Object.assign(color, { code, name, hex });
  const same = (c: string) => fold(c) === fold(was);
  for (const p of d.products)
    for (const c of p.colors) if (same(c.name)) Object.assign(c, { name, hex });
  if (was !== name) {
    for (const r of d.rolls) if (same(r.color)) r.color = name;
    for (const o of d.orders) for (const l of o.lines) if (same(l.color)) l.color = name;
    for (const s of d.slips) for (const l of s.lines) if (same(l.color)) l.color = name;
    for (const r of d.returns) for (const i of r.items) if (same(i.color)) i.color = name;
  }
  return color;
}

/**
 * Gộp màu `from` vào màu `into`: mọi cây, đơn, phiếu đang mang tên `from` đổi sang tên `into`,
 * rồi bỏ `from` khỏi danh sách. Mã hàng có cả hai màu thì chỉ còn một.
 */
export function mergeColors(d: Data, fromId: number, intoId: number) {
  need(fromId !== intoId, "Hãy chọn hai màu khác nhau để gộp.");
  const from = d.palette.find((c) => c.id === fromId);
  const into = d.palette.find((c) => c.id === intoId);
  need(from && into, "Không tìm thấy màu này, có thể vừa bị xoá.");
  const usage = colorUsage(d, from.name);
  const same = (c: string) => fold(c) === fold(from.name);
  for (const p of d.products) {
    const has = p.colors.some((c) => fold(c.name) === fold(into.name));
    p.colors = p.colors.flatMap((c) => {
      if (!same(c.name)) return [c];
      return has ? [] : [{ ...c, name: into.name, hex: into.hex }];
    });
  }
  for (const r of d.rolls) if (same(r.color)) r.color = into.name;
  for (const o of d.orders) for (const l of o.lines) if (same(l.color)) l.color = into.name;
  for (const s of d.slips) for (const l of s.lines) if (same(l.color)) l.color = into.name;
  for (const r of d.returns) for (const i of r.items) if (same(i.color)) i.color = into.name;
  d.palette = d.palette.filter((c) => c.id !== fromId);
  return { from, into, usage };
}

/** Các cặp màu cùng họ tên (vd. Trắng sữa, Trắng tuyết) và màu hiển thị gần nhau, để gợi ý gộp. */
export function similarColors(d: Data) {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const gap = (a: string, b: string) => {
    const [x, y] = [rgb(a), rgb(b)];
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  };
  const first = (name: string) => fold(name).split(/\s+/)[0];
  const pairs: { a: PaletteColor; b: PaletteColor }[] = [];
  const list = [...d.palette].sort((x, y) => x.code - y.code);
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      if (first(list[i].name) === first(list[j].name) && gap(list[i].hex, list[j].hex) < 80)
        pairs.push({ a: list[i], b: list[j] });
  return pairs;
}

export function deleteColor(d: Data, id: number) {
  const color = d.palette.find((c) => c.id === id);
  need(color, "Không tìm thấy màu này, có thể vừa bị xoá.");
  const u = colorUsage(d, color.name);
  need(
    !isUsed(u),
    `Màu ${color.name} đang được dùng (${u.rolls} cây, ${u.orders} đơn, ${u.slips} phiếu xuất) nên chưa xoá được. Hãy đổi tên hoặc giữ lại.`,
  );
  d.palette = d.palette.filter((c) => c.id !== id);
}

/** Đưa các màu đang dùng mà chưa có vào danh sách. Trả về những màu vừa thêm. */
export function listColors(d: Data, names?: string[]) {
  const wanted = names && new Set(names.map(fold));
  const added: PaletteColor[] = [];
  for (const u of unlistedColors(d)) {
    if (wanted && !wanted.has(fold(u.name))) continue;
    added.push(saveColor(d, null, u));
  }
  return added;
}

/**
 * Mọi màu của đơn, nhập kho... phải chọn từ danh sách. `keep` là các màu đã có sẵn trong bản ghi
 * đang sửa, được giữ nguyên dù chưa vào danh sách (sổ cũ).
 */
export function requireColors(d: Data, names: string[], keep: string[] = []) {
  const kept = new Set(keep.map((n) => fold(n)));
  for (const raw of names) {
    const name = raw.trim();
    if (!name || kept.has(fold(name))) continue;
    need(
      findColor(d, name),
      `Màu "${name}" chưa có trong danh sách màu. Hãy chọn màu trong danh sách, hoặc nhờ quản lý thêm màu mới ở Tài liệu → Bảng thông tin vải.`,
    );
  }
}
