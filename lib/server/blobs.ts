import { HttpError, pool } from "./db";

/** Ảnh phiếu và tệp tài liệu lưu trong Postgres (bytea): hai bảng `photos` và `files`. */

export const MAX_PHOTO = 15 * 1024 * 1024;

export async function bytesOf(entry: FormDataEntryValue | null, max: number): Promise<Buffer> {
  if (!(entry instanceof File)) throw new HttpError(400, "Thiếu tệp tải lên.");
  if (entry.size > max)
    throw new HttpError(413, `Tệp lớn quá ${Math.round(max / 1024 / 1024)} MB nên không nhận.`);
  return Buffer.from(await entry.arrayBuffer());
}

const dataUrl = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString("base64")}`;

/** Tách "data:<loại>;base64,<nội dung>" thành loại và byte. */
export function parseDataUrl(text: unknown): { type: string; bytes: Buffer } {
  const m = typeof text === "string" ? /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(text) : null;
  if (!m || !m[2]) throw new HttpError(400, "Bản sao lưu có ảnh hoặc tệp sai định dạng.");
  return { type: m[1] || "application/octet-stream", bytes: Buffer.from(m[3], "base64") };
}

export const exportPhotos = async () =>
  (await pool().query("SELECT id, \"full\", thumb FROM photos ORDER BY created_at, id")).rows.map(
    (r) => ({
      id: r.id as string,
      full: dataUrl("image/jpeg", r.full),
      thumb: dataUrl("image/jpeg", r.thumb),
    }),
  );

export const exportFiles = async () =>
  (await pool().query("SELECT id, type, data FROM files ORDER BY created_at, id")).rows.map((r) => ({
    id: r.id as string,
    data: dataUrl(r.type, r.data),
  }));

/** `{ ids }` xoá đúng các mã đó; `{ keep }` xoá mọi thứ trừ các mã đó. */
export async function deleteBlobs(table: "photos" | "files", body: unknown) {
  const { ids, keep } = (body ?? {}) as { ids?: unknown; keep?: unknown };
  const strings = (x: unknown): x is string[] =>
    Array.isArray(x) && x.every((s) => typeof s === "string");
  if (strings(ids)) {
    await pool().query(`DELETE FROM ${table} WHERE id = ANY($1::text[])`, [ids]);
  } else if (strings(keep)) {
    await pool().query(`DELETE FROM ${table} WHERE NOT (id = ANY($1::text[]))`, [keep]);
  } else {
    throw new HttpError(400, "Cần danh sách ids hoặc keep.");
  }
}

/** Loại nội dung an toàn để đưa vào tiêu đề phản hồi. */
export const safeType = (type: string) =>
  /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream";
