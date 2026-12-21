import { requireUser } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";
import { listStaff } from "@/lib/server/rules";

/** GET /api/staff → { staff: [{ id, displayName, role, active }] }: tên người phụ trách đơn, ai đăng nhập cũng đọc được. */
export async function GET(req: Request) {
  try {
    await requireUser(req);
    return json({ staff: await listStaff() });
  } catch (e) {
    return fail(e);
  }
}
