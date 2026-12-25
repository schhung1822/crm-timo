import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { listNotices, markRead } from "@/lib/server/notify";

/** GET /api/notifications → { items, unread }: các thông báo gần nhất của người đang đăng nhập, mới nhất trước. */
export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json(await listNotices(user.id));
  } catch (e) {
    return fail(e);
  }
}

/**
 * POST /api/notifications { action: "read", upTo } → { unread }
 * Đánh dấu đã đọc mọi thông báo tới mã `upTo` (thông báo mới nhất đang hiện trên màn hình).
 */
export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    const body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
    if (body.action !== "read") throw new HttpError(400, "Thiếu việc cần làm.");
    return json({ unread: await markRead(user.id, body.upTo) });
  } catch (e) {
    return fail(e);
  }
}
