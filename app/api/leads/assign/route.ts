import { after } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";
import { assignUnassigned } from "@/lib/server/leads";
import { notifyLeads } from "@/lib/server/notify";
import { notifyNewLeads } from "@/lib/server/zalo";

/**
 * POST /api/leads/assign → { assigned, staff, zaloError }: chia đều ngay các lead mới chưa giao (chỉ chủ xưởng).
 * Chia xong thì báo vào nhóm Zalo nếu đã bật; `zaloError` là câu báo khi gửi hỏng, null nếu ổn.
 * Từng nhân viên được chia cũng nhận thông báo trên chuông và điện thoại.
 */
export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req, { roles: ["owner"] });
    const { assigned, staff, ids } = await assignUnassigned();
    after(() => notifyLeads(ids, { actorId: user.id }));
    return json({ assigned, staff, zaloError: await notifyNewLeads(ids) });
  } catch (e) {
    return fail(e);
  }
}
