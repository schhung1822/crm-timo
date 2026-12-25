import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { removePush, savePush, sendTest, vapidKeys } from "@/lib/server/notify";

/**
 * Thông báo đẩy tới thiết bị của người đang đăng nhập (ai đăng nhập cũng dùng được).
 *
 * GET    /api/push                               → { publicKey }: khoá công khai của máy chủ, trình duyệt cần khi bật thông báo.
 * POST   /api/push { subscription, replaces? }   → { ok }: ghi nhận thiết bị này nhận thông báo, gắn với phiên đang đăng nhập.
 * POST   /api/push { action: "test" }            → { saved, sent, failed }: gửi một thông báo thử cho chính mình.
 * DELETE /api/push { endpoint }                  → { ok }: thiết bị này thôi nhận.
 */
export async function GET(req: Request) {
  try {
    await requireUser(req);
    return json({ publicKey: (await vapidKeys()).publicKey });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const { user, sessionId } = await requireUser(req);
    const body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
    if (body.action === "test") return json(await sendTest(user.id));
    if (!body.subscription) throw new HttpError(400, "Thiếu việc cần làm.");
    await savePush(
      user,
      sessionId,
      body.subscription,
      { origin: req.headers.get("origin"), userAgent: req.headers.get("user-agent") },
      body.replaces,
    );
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const { user } = await requireUser(req);
    const body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
    await removePush(user.id, body.endpoint);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
