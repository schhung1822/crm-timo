import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { deleteSource, updateSource } from "@/lib/server/leads";

const OWNER = { roles: ["owner" as const] };

async function target(ctx: RouteContext<"/api/leads/sources/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, "Không tìm thấy hội nhóm này.");
  return id;
}

/** PATCH /api/leads/sources/<id> { active?, name? } → { source } (chỉ chủ xưởng). */
export async function PATCH(req: Request, ctx: RouteContext<"/api/leads/sources/[id]">) {
  try {
    await requireUser(req, OWNER);
    return json({ source: await updateSource(await target(ctx), await readJson(req)) });
  } catch (e) {
    return fail(e);
  }
}

/** DELETE /api/leads/sources/<id> (chỉ chủ xưởng). Lead đã lấy từ nhóm này vẫn được giữ. */
export async function DELETE(req: Request, ctx: RouteContext<"/api/leads/sources/[id]">) {
  try {
    await requireUser(req, OWNER);
    await deleteSource(await target(ctx));
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
