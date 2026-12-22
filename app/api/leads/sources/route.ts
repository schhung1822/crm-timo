import { requireUser } from "@/lib/server/auth";
import { fail, json, readJson } from "@/lib/server/http";
import { addSource } from "@/lib/server/leads";

/** POST /api/leads/sources { url, name? } → { source } (chỉ chủ xưởng). */
export async function POST(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    return json({ source: await addSource(await readJson(req)) }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
