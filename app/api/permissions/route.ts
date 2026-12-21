import { requireUser } from "@/lib/server/auth";
import { fail, json, readJson } from "@/lib/server/http";
import { loadMatrix, saveRolePermissions } from "@/lib/server/permissions";

const OWNER = { roles: ["owner" as const] };

/** GET /api/permissions → { roles: { accountant, warehouse, sales } } (chỉ chủ xưởng). */
export async function GET(req: Request) {
  try {
    await requireUser(req, OWNER);
    return json({ roles: await loadMatrix() });
  } catch (e) {
    return fail(e);
  }
}

/**
 * PUT /api/permissions { role, permissions: { <mục>: "none" | "view" | "edit" } } → { permissions }.
 * Có hiệu lực với người đang dùng ở lần hỏi sổ kế tiếp (khoảng 15 giây), không cần đăng nhập lại.
 */
export async function PUT(req: Request) {
  try {
    await requireUser(req, OWNER);
    const body = (await readJson(req)) as { role?: unknown; permissions?: unknown } | null;
    return json({ permissions: await saveRolePermissions(body?.role, body?.permissions) });
  } catch (e) {
    return fail(e);
  }
}
