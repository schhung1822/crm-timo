import type { AccessRules, StaffMember } from "../account";
import { HttpError, pool } from "./db";
import { loadMatrix } from "./permissions";

/** Quy tắc xem dữ liệu chủ xưởng đã bật ở Cài đặt. */
export async function loadRules(): Promise<AccessRules> {
  const row = (await pool().query("SELECT sales_own_orders FROM access_rules")).rows[0];
  return { salesOwnOrders: !!row?.sales_own_orders };
}

export async function saveRules(input: unknown): Promise<AccessRules> {
  const x = input as Partial<AccessRules> | null;
  if (!x || typeof x.salesOwnOrders !== "boolean")
    throw new HttpError(400, "Thiếu lựa chọn cho quy tắc xem đơn đặt hàng.");
  await pool().query(
    `INSERT INTO access_rules (sales_own_orders) VALUES ($1)
     ON CONFLICT (id) DO UPDATE SET sales_own_orders = EXCLUDED.sales_own_orders, updated_at = now()`,
    [x.salesOwnOrders],
  );
  return loadRules();
}

/**
 * Tên mọi tài khoản, để hiện người phụ trách đơn, chọn người giao đơn và chọn người nhắc tới trong nhật ký đơn.
 * Kèm việc từng người có xem được đơn đặt hàng không, để không nhắc người không mở được đơn; và có vào được
 * mục Tài liệu không, để hộp phân quyền tài liệu chỉ gợi ý người mở được tài liệu.
 */
export async function listStaff(): Promise<StaffMember[]> {
  const [{ rows }, matrix, rules] = await Promise.all([
    pool().query("SELECT id, display_name, role, active FROM users ORDER BY active DESC, display_name, id"),
    loadMatrix(),
    loadRules(),
  ]);
  return rows.map((r) => {
    const role = r.role as StaffMember["role"];
    return {
      id: Number(r.id),
      displayName: r.display_name,
      role,
      active: r.active,
      seesOrders: role === "owner" || matrix[role].orders !== "none",
      seesDocs: role === "owner" || matrix[role].docs !== "none",
      ownOrdersOnly: role === "sales" && rules.salesOwnOrders,
    };
  });
}

/** Người phụ trách hiện có của các đơn (theo mã); đơn chưa có trong sổ thì không có trong kết quả. */
export async function orderStaff(ids: number[]): Promise<Map<number, number | null>> {
  if (!ids.length) return new Map();
  const { rows } = await pool().query("SELECT id, staff_id FROM orders WHERE id = ANY($1::int[])", [
    ids,
  ]);
  return new Map(rows.map((r) => [Number(r.id), r.staff_id === null ? null : Number(r.staff_id)]));
}

/** Đơn mà các phiếu thu (theo mã) đang gắn vào, để biết xoá phiếu thu đó có đụng tới đơn của người khác không. */
export async function receiptOrders(ids: number[]): Promise<Map<number, number | null>> {
  if (!ids.length) return new Map();
  const { rows } = await pool().query(
    "SELECT id, order_id FROM receipts WHERE id = ANY($1::int[])",
    [ids],
  );
  return new Map(rows.map((r) => [Number(r.id), r.order_id === null ? null : Number(r.order_id)]));
}
