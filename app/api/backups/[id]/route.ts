import { requireUser } from "@/lib/server/auth";
import { readBackup } from "@/lib/server/backups";
import { fail, json } from "@/lib/server/http";

/** GET /api/backups/<mã> → { backup, data }: cả sổ của một bản sao lưu, để chủ xưởng tải về hoặc khôi phục. */
export async function GET(req: Request, ctx: RouteContext<"/api/backups/[id]">) {
  try {
    await requireUser(req, { roles: ["owner"] });
    const { id } = await ctx.params;
    return json(await readBackup(Number(id)));
  } catch (e) {
    return fail(e);
  }
}
