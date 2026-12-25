import { confirmPassword, requireUser } from "@/lib/server/auth";
import { createBackup, listBackups, parseReason } from "@/lib/server/backups";
import { fail, json, readJson } from "@/lib/server/http";

// Bản sao lưu cả sổ trên máy chủ: chỉ chủ xưởng xem và tạo.
const OWNER = { roles: ["owner" as const] };

/** GET /api/backups → { backups: [{ id, at, reason, by, counts }], missing } mới nhất trước. */
export async function GET(req: Request) {
  try {
    await requireUser(req, OWNER);
    return json(await listBackups());
  } catch (e) {
    return fail(e);
  }
}

/**
 * POST /api/backups  { password, reason } → { backup }
 * Bước bắt buộc trước khi thay cả sổ: chủ xưởng nhập lại mật khẩu của mình, máy chủ chụp sổ đang có. Chỉ sau
 * đó lần lưu thay sổ từ chính phiên này mới được /api/data nhận.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireUser(req, OWNER);
    const body = (await readJson(req)) as { password?: unknown; reason?: unknown } | null;
    const reason = parseReason(body?.reason);
    await confirmPassword(auth.user.id, body?.password);
    return json({ backup: await createBackup(auth, reason) });
  } catch (e) {
    return fail(e);
  }
}
