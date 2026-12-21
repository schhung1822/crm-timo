import {
  MANAGED_ROLES,
  permissionsFor,
  SECTION_KEYS,
  LEVELS,
  type ManagedRole,
  type Permissions,
} from "../permissions";
import type { Role } from "../types";
import { HttpError, pool, transaction } from "./db";

/** Quyền đã lưu của mọi vai trò, ghép với mặc định. */
export async function loadMatrix(): Promise<Record<ManagedRole, Permissions>> {
  const { rows } = await pool().query("SELECT role, section, level FROM role_permissions");
  const saved: Record<string, Record<string, string>> = {};
  for (const r of rows) (saved[r.role] ??= {})[r.section] = r.level;
  return Object.fromEntries(MANAGED_ROLES.map((role) => [role, permissionsFor(role, saved[role])])) as Record<
    ManagedRole,
    Permissions
  >;
}

export async function loadPermissions(role: Role): Promise<Permissions> {
  if (role === "owner") return permissionsFor("owner");
  const { rows } = await pool().query("SELECT section, level FROM role_permissions WHERE role = $1", [role]);
  return permissionsFor(role, Object.fromEntries(rows.map((r) => [r.section, r.level])));
}

/** Ghi lại cả bảng quyền của một vai trò (mục nào không gửi thì giữ mặc định). */
export async function saveRolePermissions(role: unknown, input: unknown): Promise<Permissions> {
  if (!MANAGED_ROLES.includes(role as ManagedRole))
    throw new HttpError(400, "Chủ xưởng luôn toàn quyền; chỉ cài được quyền cho Kế toán, Thủ kho, Bán hàng.");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "Thiếu bảng quyền.");
  const entries = Object.entries(input as Record<string, unknown>);
  for (const [section, level] of entries) {
    if (!SECTION_KEYS.includes(section as never)) throw new HttpError(400, `Không có mục "${section}".`);
    if (!LEVELS.includes(level as never)) throw new HttpError(400, `Mức quyền "${String(level)}" không hợp lệ.`);
  }
  // Chuẩn hoá trước khi lưu (ví dụ mục chỉ để xem thì không lưu "Sửa").
  const clean = permissionsFor(role as ManagedRole, input as Record<string, unknown>);
  await transaction(async (db) => {
    await db.query("DELETE FROM role_permissions WHERE role = $1", [role]);
    for (const section of SECTION_KEYS)
      await db.query("INSERT INTO role_permissions (role, section, level) VALUES ($1, $2, $3)", [
        role,
        section,
        clean[section],
      ]);
  });
  return clean;
}
