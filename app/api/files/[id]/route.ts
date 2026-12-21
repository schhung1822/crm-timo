import { safeType } from "@/lib/server/blobs";
import { pool } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { fail } from "@/lib/server/http";

/**
 * GET /api/files/<mã> → nội dung tệp. Tệp do người dùng tải lên nên không bao giờ để trình duyệt
 * tự mở nó như một trang của ứng dụng: luôn là tệp đính kèm, không đoán loại, chạy trong hộp cát.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  try {
    const { user } = await requireUser(req);
    const { id } = await ctx.params;
    // Chủ xưởng đọc được mọi tệp; vai trò khác chỉ đọc tệp của tài liệu mà mình có quyền xem.
    if (user.role !== "owner") {
      if (user.permissions.docs === "none")
        return new Response("Bạn không có quyền xem tài liệu.", { status: 403 });
      const allowed = await pool().query(
        "SELECT 1 FROM docs WHERE file_id = $1 AND (shared OR $2 = ANY(roles)) LIMIT 1",
        [id, user.role],
      );
      if (!allowed.rowCount) return new Response("Bạn không có quyền xem tệp này.", { status: 403 });
    }
    const { rows } = await pool().query("SELECT type, data FROM files WHERE id = $1", [id]);
    if (!rows[0]) return new Response("Không có tệp này.", { status: 404 });
    return new Response(new Uint8Array(rows[0].data), {
      headers: {
        "Content-Type": safeType(rows[0].type),
        "Content-Disposition": "attachment",
        "Content-Security-Policy": "sandbox",
        "X-Content-Type-Options": "nosniff",
        // Quyền đọc có thể đổi nên không để trình duyệt giữ lại và bỏ qua kiểm tra.
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
