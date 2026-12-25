import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { MAX_FILE } from "@/lib/api";
import { bytesOf, deleteBlobs, exportFiles, parseDataUrl, safeType } from "@/lib/server/blobs";
import { HttpError, transaction } from "@/lib/server/db";
import { filesOfOthers } from "@/lib/server/docs";
import { fail, json, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";

// Ai vào được mục Tài liệu cũng tải tệp lên được (để tạo tài liệu của mình) và xoá được tệp của tài liệu mình tạo;
// nạp, xuất và dọn hàng loạt chỉ dành cho chủ xưởng. Đọc từng tệp qua /api/files/<mã>, theo quyền của tài liệu.
const OWNER = { roles: ["owner" as const] };
const NO_DOCS = "Tài khoản của bạn chưa được vào mục Tài liệu.";

/** POST (multipart: nhiều trường `file`) → { ids } theo đúng thứ tự gửi. */
export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    if (user.permissions.docs === "none") throw new HttpError(403, NO_DOCS, { code: "forbidden" });
    const entries = (await req.formData()).getAll("file");
    if (!entries.length) throw new HttpError(400, "Chưa có tệp nào.");
    const files: { id: string; type: string; data: Buffer }[] = [];
    for (const entry of entries)
      files.push({
        id: randomUUID(),
        type: safeType(entry instanceof File ? entry.type : ""),
        data: await bytesOf(entry, MAX_FILE),
      });
    await transaction(async (db) => {
      for (const f of files)
        await db.query("INSERT INTO files (id, type, data) VALUES ($1, $2, $3)", [f.id, f.type, f.data]);
    });
    return json({ ids: files.map((f) => f.id) });
  } catch (e) {
    return fail(e);
  }
}

/** PUT { items: [{ id, data }] } (data URL): nạp tệp từ bản sao lưu, trùng mã thì ghi đè. */
export async function PUT(req: Request) {
  try {
    await requireUser(req, OWNER);
    const { items } = (await readJson(req)) as { items?: { id: unknown; data: unknown }[] };
    if (!Array.isArray(items)) throw new HttpError(400, "Thiếu danh sách tệp.");
    await transaction(async (db) => {
      for (const it of items) {
        if (typeof it?.id !== "string") throw new HttpError(400, "Tệp trong bản sao lưu thiếu mã.");
        const { type, bytes } = parseDataUrl(it.data);
        await db.query(
          `INSERT INTO files (id, type, data) VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type, data = EXCLUDED.data`,
          [it.id, safeType(type), bytes],
        );
      }
    });
    return json({ count: items.length });
  } catch (e) {
    return fail(e);
  }
}

/** GET → mọi tệp dưới dạng data URL, để đưa vào bản sao lưu. */
export async function GET(req: Request) {
  try {
    await connection();
    await requireUser(req, OWNER);
    return json(await exportFiles());
  } catch (e) {
    return fail(e);
  }
}

/** DELETE { ids } hoặc { keep }. */
export async function DELETE(req: Request) {
  try {
    const body = await readJson(req);
    // `{ keep }` xoá mọi tệp ngoài danh sách nên chỉ chủ xưởng; `{ ids }` xoá đúng các tệp đó.
    const bulk = !!body && typeof body === "object" && "keep" in body;
    const { user } = await requireUser(req, bulk ? OWNER : {});
    if (user.role !== "owner") {
      if (user.permissions.docs === "none") throw new HttpError(403, NO_DOCS, { code: "forbidden" });
      const ids = (body as { ids?: unknown } | null)?.ids;
      const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
      // Tệp đang thuộc tài liệu của người khác thì không xoá được, dù biết mã.
      if ((await filesOfOthers(user, list)).length)
        throw new HttpError(403, "Tệp này thuộc tài liệu của người khác nên bạn không xoá được.", {
          code: "forbidden",
        });
    }
    await deleteBlobs("files", body);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
