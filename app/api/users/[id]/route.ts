import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { deleteUser, getUser, resetPassword, signOutEverywhere, updateUser } from "@/lib/server/users";

async function target(ctx: RouteContext<"/api/users/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, "Không tìm thấy tài khoản.");
  return id;
}

/**
 * PATCH /api/users/<id>  { displayName?, role?, active?, password?, signOut? } → { user }
 * `password` đặt lại mật khẩu (người đó phải đổi lại khi đăng nhập), `signOut` đăng xuất mọi thiết bị.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/users/[id]">) {
  try {
    const { user: actor } = await requireUser(req, { roles: ["owner"] });
    const id = await target(ctx);
    const body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
    await updateUser(id, { displayName: body.displayName, role: body.role, active: body.active }, actor.id);
    if (body.password !== undefined) await resetPassword(id, body.password);
    if (body.signOut === true) await signOutEverywhere(id);
    // Đọc lại để phản hồi có số thiết bị và cờ đổi mật khẩu mới nhất.
    return json({ user: await getUser(id) });
  } catch (e) {
    return fail(e);
  }
}

/** DELETE /api/users/<id> */
export async function DELETE(req: Request, ctx: RouteContext<"/api/users/[id]">) {
  try {
    const { user: actor } = await requireUser(req, { roles: ["owner"] });
    await deleteUser(await target(ctx), actor.id);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
