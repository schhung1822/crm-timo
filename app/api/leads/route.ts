import { requireUser } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";
import { listLeads } from "@/lib/server/leads";

/**
 * GET /api/leads?status=&staff=&q=&page= → { leads, total, page, pages, counts, unassigned, scope, scan }
 * Nhân viên Bán hàng chỉ nhận về lead của mình và lead chưa giao cho ai.
 */
export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const q = new URL(req.url).searchParams;
    return json(
      await listLeads(user, {
        status: q.get("status"),
        staff: q.get("staff"),
        q: q.get("q"),
        page: q.get("page"),
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
