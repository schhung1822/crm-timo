import { assertSameOrigin, clearedCookie, currentAuth, destroySession } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";

/** POST /api/auth/logout: xoá phiên hiện tại. Gọi khi chưa đăng nhập cũng không sao. */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const auth = await currentAuth(req);
    if (auth) await destroySession(auth.sessionId);
    return json({ ok: true }, { headers: { "Set-Cookie": clearedCookie(req) } });
  } catch (e) {
    return fail(e);
  }
}
