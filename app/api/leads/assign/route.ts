import { requireUser } from "@/lib/server/auth";
import { fail, json } from "@/lib/server/http";
import { assignUnassigned } from "@/lib/server/leads";

/** POST /api/leads/assign → { assigned, staff }: chia đều ngay các lead mới chưa giao (chỉ chủ xưởng). */
export async function POST(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    return json(await assignUnassigned());
  } catch (e) {
    return fail(e);
  }
}
