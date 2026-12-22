import { createHash, timingSafeEqual } from "node:crypto";
import { after, connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json } from "@/lib/server/http";
import { assertReady, executeRun, runScan } from "@/lib/server/lead-scan";
import { beginRun } from "@/lib/server/leads";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * POST /api/leads/scan
 *   - Chủ xưởng bấm "Quét ngay": giữ chỗ rồi trả lời liền { runId } (202), lượt quét chạy tiếp ở máy chủ;
 *     trang hỏi lại /api/leads để biết khi nào xong.
 *   - Dịch vụ cron bên ngoài: gửi "Authorization: Bearer <LEAD_CRON_SECRET>", máy chủ quét xong mới trả kết quả.
 *     Dùng khi máy chủ không chạy liên tục nên bộ hẹn giờ trong tiến trình không dùng được.
 */
export async function POST(req: Request) {
  try {
    const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (bearer) {
      await connection();
      const secret = process.env.LEAD_CRON_SECRET?.trim();
      if (!secret || !timingSafeEqual(digest(bearer), digest(secret)))
        throw new HttpError(401, "Mã cron không đúng.");
      return json(await runScan("schedule"));
    }
    await requireUser(req, { roles: ["owner"] });
    await assertReady();
    const begun = await beginRun("manual");
    if ("skipped" in begun) throw new HttpError(409, "Đang có một lượt quét chạy dở. Hãy đợi lượt đó xong.");
    after(() => executeRun(begun.id));
    return json({ runId: begun.id }, { status: 202 });
  } catch (e) {
    return fail(e);
  }
}
