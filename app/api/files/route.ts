import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { MAX_FILE } from "@/lib/api";
import { bytesOf, deleteBlobs, exportFiles, parseDataUrl, safeType } from "@/lib/server/blobs";
import { HttpError, transaction } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";

// Kho tệp tài liệu chỉ chủ xưởng được tải lên, xoá và xuất; người khác đọc từng tệp qua /api/files/<mã>.
const OWNER = { roles: ["owner" as const] };

/** POST (multipart: nhiều trường `file`) → { ids } theo đúng thứ tự gửi. */
export async function POST(req: Request) {
  try {
    await requireUser(req, OWNER);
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
    await requireUser(req, OWNER);
    await deleteBlobs("files", await readJson(req));
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
