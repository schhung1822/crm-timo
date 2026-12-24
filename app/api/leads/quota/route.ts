import { requireUser } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";
import { leadQuota } from "@/lib/server/lead-scan";

/**
 * GET /api/leads/quota → { apify, kie, checkedAt }: hạn mức còn lại của hai dịch vụ dùng để quét lead
 * (chỉ chủ xưởng). Máy chủ đọc bằng khoá trong .env và chỉ trả về con số; lệnh đọc không tốn phí.
 */
export async function GET(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    return json(await leadQuota());
  } catch (e) {
    return fail(e);
  }
}
