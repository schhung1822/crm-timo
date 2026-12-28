import { need, nextId } from "./actions";
import { fold } from "./format";
import type { Branch, Data, Order, Roll, Slip, Warehouse } from "./types";

/**
 * Kho và chi nhánh. Xưởng có nhiều kho chứa vải và nhiều chi nhánh bán hàng, cả hai danh sách quản lý ở Cài đặt
 * và thêm được về sau:
 *  - Mỗi cây vải nằm ở một kho. Nhập kho chọn kho nhận, phiếu xuất chỉ lấy cây của một kho, tồn kho xem riêng
 *    từng kho hoặc cộng mọi kho.
 *  - Mỗi đơn đặt hàng thuộc một chi nhánh.
 *
 * Kho đầu danh sách và chi nhánh đầu danh sách là "mặc định": cây, phiếu hay đơn chưa ghi kho, chi nhánh (dữ liệu có
 * từ trước, hoặc ghi từ một bản trình duyệt cũ) thì tính là của kho, chi nhánh đó. Nhờ vậy không có cây nào nằm
 * ngoài mọi kho, và sổ chưa khai báo kho nào vẫn chạy như một kho duy nhất.
 */

type Places = Pick<Data, "warehouses" | "branches">;

// ---------------------------------------------------------------------------
// Kho
// ---------------------------------------------------------------------------

/** Kho mặc định: kho đầu danh sách. null khi sổ chưa khai báo kho nào. */
export const defaultWarehouseId = (d: Pick<Data, "warehouses">) => d.warehouses[0]?.id ?? null;

/** Kho ứng với một mã đã lưu: mã trống hoặc không còn trong danh sách thì là kho mặc định. */
export const warehouseIdOf = (d: Pick<Data, "warehouses">, id: number | null | undefined) =>
  id != null && d.warehouses.some((w) => w.id === id) ? id : defaultWarehouseId(d);

/** Kho đang chứa một cây (với cây đã xuất: kho đã xuất nó đi). */
export const rollWarehouse = (d: Pick<Data, "warehouses">, r: Pick<Roll, "warehouseId">) =>
  warehouseIdOf(d, r.warehouseId);

/** Cây có thuộc kho đang xem không; `warehouseId = null` là xem mọi kho. */
export const inWarehouse = (
  d: Pick<Data, "warehouses">,
  r: Pick<Roll, "warehouseId">,
  warehouseId: number | null,
) => warehouseId === null || rollWarehouse(d, r) === warehouseId;

/** Tên kho ứng với một mã đã lưu; rỗng khi sổ chưa có kho nào. */
export const warehouseName = (d: Pick<Data, "warehouses">, id: number | null | undefined) => {
  const at = warehouseIdOf(d, id);
  return d.warehouses.find((w) => w.id === at)?.name ?? "";
};

/** Có từ hai kho trở lên: lúc đó các màn hình mới cần hỏi và hiện tên kho. */
export const manyWarehouses = (d: Pick<Data, "warehouses">) => d.warehouses.length > 1;

/** Tên kho xuất in trên phiếu xuất; rỗng khi sổ chỉ có một kho, hoặc phiếu chỉ có hàng giao thẳng. */
export const slipWarehouseName = (
  d: Pick<Data, "warehouses">,
  slip: Pick<Slip, "warehouseId" | "lines">,
) =>
  manyWarehouses(d) && slip.lines.some((l) => l.rolls.some((r) => r.rollId !== null))
    ? warehouseName(d, slip.warehouseId)
    : "";

/** Số cây còn trong từng kho, theo mã kho. */
export function rollsByWarehouse(d: Pick<Data, "warehouses">, rolls: Pick<Roll, "warehouseId">[]) {
  const count = new Map<number | null, number>();
  for (const r of rolls) {
    const w = rollWarehouse(d, r);
    count.set(w, (count.get(w) ?? 0) + 1);
  }
  return count;
}

/**
 * "Kho 1 (12 cây), Kho 2 (3 cây)": các cây đang nằm ở những kho nào. Số cây để trong ngoặc vì tên kho hay kết
 * thúc bằng một con số, viết liền "Kho 1 12 cây" rất khó đọc.
 */
export function warehouseSpread(d: Pick<Data, "warehouses">, rolls: Pick<Roll, "warehouseId">[]) {
  const count = rollsByWarehouse(d, rolls);
  return d.warehouses
    .map((w) => ({ name: w.name, rolls: count.get(w.id) ?? 0 }))
    .filter((x) => x.rolls > 0)
    .map((x) => `${x.name} (${x.rolls} cây)`)
    .join(", ");
}

// ---------------------------------------------------------------------------
// Chi nhánh
// ---------------------------------------------------------------------------

/** Chi nhánh mặc định: chi nhánh đầu danh sách. null khi sổ chưa khai báo chi nhánh nào. */
export const defaultBranchId = (d: Pick<Data, "branches">) => d.branches[0]?.id ?? null;

/** Chi nhánh ứng với một mã đã lưu: mã trống hoặc không còn trong danh sách thì là chi nhánh mặc định. */
export const branchIdOf = (d: Pick<Data, "branches">, id: number | null | undefined) =>
  id != null && d.branches.some((b) => b.id === id) ? id : defaultBranchId(d);

/** Chi nhánh nhận một đơn đặt hàng. */
export const orderBranch = (d: Pick<Data, "branches">, o: Pick<Order, "branchId">) =>
  branchIdOf(d, o.branchId);

/** Tên chi nhánh ứng với một mã đã lưu; rỗng khi sổ chưa có chi nhánh nào. */
export const branchName = (d: Pick<Data, "branches">, id: number | null | undefined) => {
  const at = branchIdOf(d, id);
  return d.branches.find((b) => b.id === at)?.name ?? "";
};

/** Có từ hai chi nhánh trở lên: lúc đó đơn mới cần hỏi và hiện tên chi nhánh. */
export const manyBranches = (d: Pick<Data, "branches">) => d.branches.length > 1;

/** Tên chi nhánh của đơn để hiện trên thẻ, bảng, phiếu; rỗng khi chỉ có một chi nhánh (không cần phân biệt). */
export const orderBranchName = (d: Pick<Data, "branches">, o: Pick<Order, "branchId">) =>
  manyBranches(d) ? branchName(d, o.branchId) : "";

/** Kho của một chi nhánh: kho đầu tiên gắn với chi nhánh đó, không có thì kho mặc định. */
export const branchWarehouse = (d: Places, branchId: number | null) =>
  (branchId === null ? undefined : d.warehouses.find((w) => w.branchId === branchId))?.id ??
  defaultWarehouseId(d);

/** Tên kho kèm chi nhánh quản lý, cho các ô chọn kho: "Kho 2 (Sài Gòn)". */
export function warehouseLabel(d: Places, w: Warehouse) {
  const branch = w.branchId === null ? "" : (d.branches.find((b) => b.id === w.branchId)?.name ?? "");
  return branch && !fold(w.name).includes(fold(branch)) ? `${w.name} (${branch})` : w.name;
}

// ---------------------------------------------------------------------------
// Sửa danh sách (Cài đặt)
// ---------------------------------------------------------------------------

export function saveBranch(d: Data, id: number | null, input: Pick<Branch, "name">) {
  const name = input.name.trim();
  need(name, "Chưa nhập tên chi nhánh.");
  need(
    !d.branches.some((b) => b.id !== id && fold(b.name) === fold(name)),
    `Đã có chi nhánh tên "${name}".`,
  );
  const existing = d.branches.find((b) => b.id === id);
  if (existing) return Object.assign(existing, { name });
  const branch: Branch = { id: nextId(d), name };
  d.branches.push(branch);
  return branch;
}

/** Số đơn đặt hàng của một chi nhánh, tính cả đơn chưa ghi chi nhánh nếu đây là chi nhánh mặc định. */
export const branchOrders = (d: Data, id: number) =>
  d.orders.filter((o) => orderBranch(d, o) === id).length;

export function deleteBranch(d: Data, id: number) {
  const branch = d.branches.find((b) => b.id === id);
  need(branch, "Không tìm thấy chi nhánh này.");
  const orders = branchOrders(d, id);
  need(
    !orders,
    `Chi nhánh ${branch.name} đang có ${orders} đơn đặt hàng nên không xoá được. Có thể đổi tên chi nhánh, hoặc chuyển các đơn sang chi nhánh khác trước.`,
  );
  d.branches = d.branches.filter((b) => b.id !== id);
  // Kho của chi nhánh vừa xoá trở thành kho dùng chung.
  for (const w of d.warehouses) if (w.branchId === id) w.branchId = null;
  return branch;
}

export function saveWarehouse(
  d: Data,
  id: number | null,
  input: Pick<Warehouse, "name" | "branchId">,
) {
  const name = input.name.trim();
  need(name, "Chưa nhập tên kho.");
  need(
    !d.warehouses.some((w) => w.id !== id && fold(w.name) === fold(name)),
    `Đã có kho tên "${name}".`,
  );
  const branchId = input.branchId;
  need(
    branchId === null || d.branches.some((b) => b.id === branchId),
    "Chi nhánh của kho không còn trong danh sách, hãy chọn lại.",
  );
  const existing = d.warehouses.find((w) => w.id === id);
  if (existing) return Object.assign(existing, { name, branchId });
  const warehouse: Warehouse = { id: nextId(d), name, branchId };
  d.warehouses.push(warehouse);
  return warehouse;
}

/** Một kho đang được dùng tới đâu: cây còn trong kho, và chứng từ cũ (cây đã xuất, phiếu nhập, phiếu xuất). */
export function warehouseUse(d: Data, id: number) {
  const mine = d.rolls.filter((r) => rollWarehouse(d, r) === id);
  const stock = mine.filter((r) => r.slipId === null).length;
  return {
    stock,
    history:
      mine.length -
      stock +
      d.imports.filter((i) => warehouseIdOf(d, i.warehouseId) === id).length +
      d.slips.filter((s) => warehouseIdOf(d, s.warehouseId) === id).length +
      // Phiếu trả không ghi kho là không nhập kho, nên không tính cho kho mặc định.
      d.returns.filter((r) => r.warehouseId === id).length,
  };
}

export function deleteWarehouse(d: Data, id: number) {
  const warehouse = d.warehouses.find((w) => w.id === id);
  need(warehouse, "Không tìm thấy kho này.");
  const { stock, history } = warehouseUse(d, id);
  need(
    !stock,
    `${warehouse.name} còn ${stock} cây vải nên không xoá được. Hãy chuyển hết sang kho khác ở Tồn kho trước.`,
  );
  need(
    !history,
    `${warehouse.name} đã có phiếu nhập, xuất hoặc trả hàng nên không xoá được, để các phiếu cũ vẫn ghi đúng kho. Có thể đổi tên kho.`,
  );
  d.warehouses = d.warehouses.filter((w) => w.id !== id);
  return warehouse;
}

/** Chuyển các cây còn trong kho sang kho khác. Trả về số cây đã chuyển. */
export function moveRolls(d: Data, ids: number[], to: number) {
  const target = d.warehouses.find((w) => w.id === to);
  need(target, "Chưa chọn kho chuyển đến.");
  need(ids.length, "Chưa chọn cây nào để chuyển.");
  const wanted = new Set(ids);
  const rolls = d.rolls.filter((r) => wanted.has(r.id));
  need(
    rolls.length === wanted.size && rolls.every((r) => r.slipId === null),
    "Có cây không còn trong kho, hãy chọn lại.",
  );
  const moving = rolls.filter((r) => rollWarehouse(d, r) !== to);
  need(moving.length, `Các cây đã chọn đang ở ${target.name} rồi.`);
  for (const r of moving) r.warehouseId = to;
  return moving.length;
}

/**
 * Danh sách kho và chi nhánh của sổ `from`, đánh lại mã nối tiếp bộ đếm của sổ `into`. Dùng khi xoá hết dữ liệu:
 * hàng và đơn mất nhưng các kho, chi nhánh đã khai báo thì giữ, như thông tin cơ sở.
 */
export function carryPlaces(into: Data, from: Places) {
  const ids = new Map<number, number>();
  into.branches = from.branches.map((b) => {
    const id = nextId(into);
    ids.set(b.id, id);
    return { ...b, id };
  });
  into.warehouses = from.warehouses.map((w) => ({
    ...w,
    id: nextId(into),
    branchId: w.branchId === null ? null : (ids.get(w.branchId) ?? null),
  }));
  return into;
}
