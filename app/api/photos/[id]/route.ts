import { photoType } from "@/lib/server/blobs";
import { pool } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { fail } from "@/lib/server/http";

/**
 * GET /api/photos/<mã>?size=thumb|full → ảnh WebP (ảnh có từ trước là JPEG). Mã không bao giờ đổi nội dung nên
 * cho trình duyệt giữ lâu.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/photos/[id]">) {
  try {
    await requireUser(req);
    const { id } = await ctx.params;
    const column = new URL(req.url).searchParams.get("size") === "full" ? '"full"' : "thumb";
    const { rows } = await pool().query(`SELECT ${column} AS data FROM photos WHERE id = $1`, [id]);
    if (!rows[0]) return new Response("Không có ảnh này.", { status: 404 });
    const data = rows[0].data as Buffer;
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": photoType(data) ?? "image/jpeg",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
