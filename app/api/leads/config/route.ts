import { requireUser } from "@/lib/server/auth";
import { fail, json, readJson } from "@/lib/server/http";
import { loadLeadConfig, saveLeadSettings } from "@/lib/server/leads";

const OWNER = { roles: ["owner" as const] };

/** GET /api/leads/config → { settings, sources, runs, keys, scan } (chỉ chủ xưởng). */
export async function GET(req: Request) {
  try {
    await requireUser(req, OWNER);
    return json(await loadLeadConfig());
  } catch (e) {
    return fail(e);
  }
}

/** PUT /api/leads/config { ...cài đặt quét } → cấu hình mới nhất. Lịch mới có hiệu lực trong vòng một phút. */
export async function PUT(req: Request) {
  try {
    await requireUser(req, OWNER);
    await saveLeadSettings(await readJson(req));
    return json(await loadLeadConfig());
  } catch (e) {
    return fail(e);
  }
}
