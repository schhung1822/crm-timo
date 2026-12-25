import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import {
  asWebp,
  bytesOf,
  deleteBlobs,
  exportPhotos,
  MAX_PHOTO,
  parseDataUrl,
  photoBytes,
} from "@/lib/server/blobs";
import { HttpError, transaction } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { photosInDocs } from "@/lib/server/docs";
import { fail, json, readJson } from "@/lib/server/http";

// Thêm ảnh và xoá từng ảnh thì ai đăng nhập cũng làm được (nhân viên chụp phiếu, ảnh đơn hàng);
// nạp, xuất và dọn hàng loạt chỉ dành cho chủ xưởng.
const OWNER = { roles: ["owner" as const] };

/**
 * POST (multipart: `full` và `thumb`, mỗi ảnh một cặp, WebP hoặc JPEG) → { ids } theo đúng thứ tự gửi.
 * Ảnh lưu ở dạng WebP; JPEG gửi lên được đổi sang WebP trước khi lưu.
 */
export async function POST(req: Request) {
  try {
    await requireUser(req);
    const form = await req.formData();
    const fulls = form.getAll("full");
    const thumbs = form.getAll("thumb");
    if (!fulls.length || fulls.length !== thumbs.length)
      throw new HttpError(400, "Mỗi ảnh cần đủ bản xem và bản nhỏ.");
    const pairs: { id: string; full: Buffer; thumb: Buffer }[] = [];
    for (let i = 0; i < fulls.length; i++)
      pairs.push({
        id: randomUUID(),
        full: await asWebp(await bytesOf(fulls[i], MAX_PHOTO), 80),
        thumb: await asWebp(await bytesOf(thumbs[i], MAX_PHOTO), 72),
      });
    await transaction(async (db) => {
      for (const p of pairs)
        await db.query('INSERT INTO photos (id, "full", thumb) VALUES ($1, $2, $3)', [p.id, p.full, p.thumb]);
    });
    return json({ ids: pairs.map((p) => p.id) });
  } catch (e) {
    return fail(e);
  }
}

/**
 * PUT { items: [{ id, full, thumb }] } (data URL WebP hoặc JPEG): nạp ảnh từ bản sao lưu, trùng mã thì ghi đè.
 * Ảnh được ghi lại đúng như trong bản sao lưu, không đổi định dạng.
 */
export async function PUT(req: Request) {
  try {
    await requireUser(req, OWNER);
    const { items } = (await readJson(req)) as { items?: { id: unknown; full: unknown; thumb: unknown }[] };
    if (!Array.isArray(items)) throw new HttpError(400, "Thiếu danh sách ảnh.");
    await transaction(async (db) => {
      for (const it of items) {
        if (typeof it?.id !== "string") throw new HttpError(400, "Ảnh trong bản sao lưu thiếu mã.");
        // Loại ghi trong bản sao lưu không đáng tin bằng chính nội dung: xét theo byte của ảnh.
        const full = photoBytes(parseDataUrl(it.full).bytes);
        const thumb = photoBytes(parseDataUrl(it.thumb).bytes);
        await db.query(
          `INSERT INTO photos (id, "full", thumb) VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET "full" = EXCLUDED."full", thumb = EXCLUDED.thumb`,
          [it.id, full, thumb],
        );
      }
    });
    return json({ count: items.length });
  } catch (e) {
    return fail(e);
  }
}

/** GET → mọi ảnh dưới dạng data URL, để đưa vào bản sao lưu. */
export async function GET(req: Request) {
  try {
    await connection();
    await requireUser(req, OWNER);
    return json(await exportPhotos());
  } catch (e) {
    return fail(e);
  }
}

/** DELETE { ids } hoặc { keep }. */
export async function DELETE(req: Request) {
  try {
    const body = await readJson(req);
    // `{ keep }` xoá mọi ảnh ngoài danh sách nên chỉ chủ xưởng; `{ ids }` xoá đúng các ảnh đó.
    const bulk = !!body && typeof body === "object" && "keep" in body;
    await requireUser(req, bulk ? OWNER : {});
    const ids = bulk ? null : (body as { ids?: unknown } | null)?.ids;
    if (Array.isArray(ids) && ids.every((x) => typeof x === "string")) {
      // Ảnh còn được một tài liệu chèn (ví dụ chép từ tài liệu này sang tài liệu khác) thì ở lại.
      const used = new Set(await photosInDocs(ids));
      await deleteBlobs("photos", { ids: ids.filter((id) => !used.has(id)) });
    } else await deleteBlobs("photos", body);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
