import { requireUser } from "@/lib/server/auth";
import { fail, json, readJson } from "@/lib/server/http";
import { loadRules, saveRules } from "@/lib/server/rules";

const OWNER = { roles: ["owner" as const] };

/** GET /api/rules → { rules: { salesOwnOrders } } (chỉ chủ xưởng). */
export async function GET(req: Request) {
  try {
    await requireUser(req, OWNER);
    return json({ rules: await loadRules() });
  } catch (e) {
    return fail(e);
  }
}

/**
 * PUT /api/rules { salesOwnOrders } → { rules }. Người đang dùng thấy thay đổi ở lần hỏi sổ kế tiếp
 * (khoảng 15 giây): máy khách thấy phạm vi xem đổi thì tải lại cả sổ.
 */
export async function PUT(req: Request) {
  try {
    await requireUser(req, OWNER);
    return json({ rules: await saveRules(await readJson(req)) });
  } catch (e) {
    return fail(e);
  }
}
