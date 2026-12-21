import { assertSameOrigin, login, requestMeta, sessionCookie } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { normalizeUsername } from "@/lib/server/password";

/**
 * POST /api/auth/login  { username, password, remember }
 * → { user } và cookie phiên. "remember" chọn cookie bền 30 ngày thay vì cookie phiên.
 */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const body = (await readJson(req)) as { username?: unknown; password?: unknown; remember?: unknown };
    if (typeof body?.username !== "string" || typeof body.password !== "string")
      throw new HttpError(400, "Hãy nhập tên đăng nhập và mật khẩu.");
    const username = normalizeUsername(body.username);
    // Mật khẩu dài bất thường chắc chắn sai; từ chối sớm để không bắt máy chủ băm chuỗi khổng lồ.
    if (!username || !body.password || body.password.length > 1024)
      throw new HttpError(400, "Hãy nhập tên đăng nhập và mật khẩu.");
    const { user, token } = await login(username, body.password, body.remember === true, requestMeta(req));
    return json({ user }, { headers: { "Set-Cookie": sessionCookie(token, body.remember === true, req) } });
  } catch (e) {
    return fail(e);
  }
}
