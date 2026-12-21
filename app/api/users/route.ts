import { requireUser } from "@/lib/server/auth";
import { fail, json, readJson } from "@/lib/server/http";
import { createUser, listUsers } from "@/lib/server/users";

/** GET /api/users → { users } (chỉ chủ xưởng). */
export async function GET(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    return json({ users: await listUsers() });
  } catch (e) {
    return fail(e);
  }
}

/** POST /api/users { username, displayName, role, password } → { user }. Người mới phải đổi mật khẩu ở lần đăng nhập đầu. */
export async function POST(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    const body = (await readJson(req)) as Record<string, unknown> | null;
    const user = await createUser({
      username: body?.username,
      displayName: body?.displayName,
      role: body?.role,
      password: body?.password,
    });
    return json({ user }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
