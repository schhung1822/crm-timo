import { fold } from "@/lib/format";
import { parseQty, qtyNum } from "@/lib/orders";
import type { OrderLine, Unit } from "@/lib/types";

/**
 * Trong form, hàng đặt gom theo mã hàng: mỗi mã có đơn vị, giá bán và danh sách màu kèm số lượng.
 * Lưu vào đơn thì mỗi màu là một dòng (`OrderLine`), nên đơn cũ mở lại vẫn gom được.
 */
let seq = 0;
export const nextKey = () => ++seq;

export type ColorRow = {
  key: number;
  name: string;
  /** Chữ người dùng gõ, đọc bằng `parseQty` */
  qty: string;
  /** Các số này không hiện ở bước lên đơn, giữ nguyên để không mất khi sửa đơn */
  cost: number;
  costCny: number;
  shipCny: number;
  actual: number;
};

export type Group = {
  key: number;
  product: string;
  unit: Unit;
  per: "kg" | "m";
  price: number;
  /**
   * Giá do form tự điền chứ chưa do người dùng chỉnh, nên được điền lại khi đổi mã, màu, đơn vị
   * hay khách
   */
  auto: boolean;
  /**
   * Nguồn của giá tự điền: `FABRIC_PRICE` khi lấy theo Bảng thông tin vải, hoặc mã đơn hay phiếu
   * lần trước của khách khi bảng chưa có giá; null khi không phải giá tự điền
   */
  from: string | null;
  colors: ColorRow[];
};

/** Giá trị của `Group.from` khi giá tự điền là giá bán trong Bảng thông tin vải. */
export const FABRIC_PRICE = "bang-vai";

export const numberText =(n: number) => (n ? qtyNum(n) : "");

export const blankGroup = (like?: Group): Group => ({
  key: nextKey(),
  product: "",
  unit: like?.unit ?? "roll",
  per: like?.per ?? "kg",
  price: 0,
  auto: true,
  from: null,
  colors: [],
});

/** Gom các dòng liền nhau cùng mã, cùng đơn vị và giá thành một nhóm. */
export function groupsOf(lines: OrderLine[], keepActual: boolean): Group[] {
  const groups: Group[] = [];
  for (const l of lines) {
    const last = groups.at(-1);
    const row: ColorRow = {
      key: nextKey(),
      name: l.color,
      qty: numberText(l.qty),
      cost: l.cost,
      costCny: l.costCny,
      shipCny: l.shipCny,
      actual: keepActual ? l.actual : 0,
    };
    const empty = !l.color && !l.qty;
    if (
      last &&
      fold(last.product) === fold(l.product) &&
      last.unit === l.unit &&
      last.per === l.per &&
      last.price === l.price
    ) {
      if (!empty) last.colors.push(row);
    } else {
      groups.push({
        key: nextKey(),
        product: l.product,
        unit: l.unit,
        per: l.per,
        price: l.price,
        auto: false,
        from: null,
        colors: empty ? [] : [row],
      });
    }
  }
  return groups;
}

export function linesOf(groups: Group[]): OrderLine[] {
  return groups.flatMap((g) => {
    const rows = g.colors.length
      ? g.colors
      : [{ name: "", qty: "", cost: 0, costCny: 0, shipCny: 0, actual: 0 }];
    return rows.map(
      (c): OrderLine => ({
        product: g.product,
        color: c.name,
        unit: g.unit,
        per: g.per,
        price: g.price,
        qty: parseQty(c.qty),
        cost: c.cost,
        costCny: c.costCny,
        shipCny: c.shipCny,
        actual: g.unit === g.per ? 0 : c.actual,
      }),
    );
  });
}
