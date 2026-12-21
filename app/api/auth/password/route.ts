import { requireUser } from "@/lib/server/auth";
import { fail, json, readJson } from "@/lib/server/http";
import { changeOwnPassword } from "@/lib/server/users";

/**
 * POST /api/auth/password  { current, next } → { user }
 * Đổi mật khẩu của chính mình. Cũng là lối thoát duy nhất của tài khoản đang bị buộc đổi mật khẩu.
 */
export async function POST(req: Request) {
  try {
    const { user, sessionId } = await requireUser(req, { allowMustChange: true });
    const body = (await readJson(req)) as { current?: unknown; next?: unknown };
    await changeOwnPassword(user.id, sessionId, body?.current, body?.next);
    return json({ user: { ...user, mustChangePassword: false } });
  } catch (e) {
    return fail(e);
  }
}
