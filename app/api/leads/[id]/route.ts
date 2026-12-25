import { after } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { deleteLead, updateLead } from "@/lib/server/leads";
import { notifyLeads } from "@/lib/server/notify";

async function target(ctx: RouteContext<"/api/leads/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, "Không tìm thấy lead này.");
  return id;
}

/**
 * PATCH /api/leads/<id> { status?, note?, staffId? } → { lead }
 * Cần quyền Sửa mục Lead. Nhân viên Bán hàng chỉ sửa lead của mình; sửa lead chưa giao là nhận lead đó.
 * Giao lead cho người khác thì người đó nhận thông báo.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/leads/[id]">) {
  try {
    const { user } = await requireUser(req);
    const { lead, handedTo } = await updateLead(user, await target(ctx), await readJson(req));
    if (handedTo !== null) after(() => notifyLeads([lead.id], { actorId: user.id }));
    return json({ lead });
  } catch (e) {
    return fail(e);
  }
}

/** DELETE /api/leads/<id> (chỉ chủ xưởng). Bài viết đã xoá không được quét lại. */
export async function DELETE(req: Request, ctx: RouteContext<"/api/leads/[id]">) {
  try {
    await requireUser(req, { roles: ["owner"] });
    await deleteLead(await target(ctx));
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
