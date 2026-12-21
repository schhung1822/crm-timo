import { requireUser } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";

/** GET /api/auth/session → { user }, hoặc 401 nếu chưa đăng nhập. Trang đăng nhập dùng để biết có cần hiện form. */
export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req, { allowMustChange: true });
    return json({ user });
  } catch (e) {
    return fail(e);
  }
}
