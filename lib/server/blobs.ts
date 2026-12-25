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

/**
 * Kho ảnh giữ WebP (ảnh mới) và JPEG (ảnh có từ trước khi đổi sang WebP). Bảng `photos` không ghi loại, nên nhận
 * ra theo mấy byte đầu của tệp; không phải hai loại này thì trả về null.
 */
export function photoType(bytes: Buffer): "image/webp" | "image/jpeg" | null {
  if (bytes.length > 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP")
    return "image/webp";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

const NOT_PHOTO = "Chỉ nhận ảnh JPG hoặc WebP.";

/** Byte của một ảnh gửi lên; không phải JPEG hay WebP thì từ chối. */
export function photoBytes(bytes: Buffer): Buffer {
  if (!photoType(bytes)) throw new HttpError(400, NOT_PHOTO);
  return bytes;
}

/**
 * Ảnh sắp lưu, ở dạng WebP. Trình duyệt tự nén được WebP thì đã gửi WebP, giữ nguyên. Chỉ ảnh JPEG từ trình duyệt
 * không nén được WebP (Safari trên iPhone) mới đổi ở đây, bằng sharp, thư viện xử lý ảnh đi kèm Next.js. Máy chủ
 * không có thư viện đó, hoặc ảnh không đổi được, thì lưu nguyên JPEG: ảnh vẫn dùng bình thường, chỉ nặng hơn.
 */
export async function asWebp(bytes: Buffer, quality: number): Promise<Buffer> {
  if (photoType(photoBytes(bytes)) === "image/webp") return bytes;
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(bytes).webp({ quality }).toBuffer();
  } catch {
    return bytes;
  }
}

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
      full: dataUrl(photoType(r.full) ?? "image/jpeg", r.full),
      thumb: dataUrl(photoType(r.thumb) ?? "image/jpeg", r.thumb),
    }),
  );

export const exportFiles = async () =>
  (await pool().query("SELECT id, type, data FROM files ORDER BY created_at, id")).rows.map((r) => ({
    id: r.id as string,
    data: dataUrl(r.type, r.data),
  }));

/**
 * Mã ảnh hoặc tệp mà một bản sao lưu trên máy chủ còn nhắc tới (lib/server/backups.ts). Chúng chưa được xoá
 * dù sổ đang dùng đã bỏ, để khôi phục bản sao lưu là có lại đủ ảnh. Cơ sở dữ liệu chưa có bảng bản sao lưu
 * (chưa chạy migration 0016) thì không có gì phải giữ.
 */
async function pinned(table: "photos" | "files"): Promise<string[]> {
  const col = table === "photos" ? "photo_ids" : "file_ids";
  try {
    const { rows } = await pool().query(`SELECT DISTINCT unnest(${col}) AS id FROM book_backups`);
    return rows.map((r) => r.id as string);
  } catch (e) {
    if ((e as { code?: string } | null)?.code === "42P01") return [];
    throw e;
  }
}

/** `{ ids }` xoá đúng các mã đó; `{ keep }` xoá mọi thứ trừ các mã đó. Ảnh, tệp của bản sao lưu thì luôn ở lại. */
export async function deleteBlobs(table: "photos" | "files", body: unknown) {
  const { ids, keep } = (body ?? {}) as { ids?: unknown; keep?: unknown };
  const strings = (x: unknown): x is string[] =>
    Array.isArray(x) && x.every((s) => typeof s === "string");
  if (!strings(ids) && !strings(keep)) throw new HttpError(400, "Cần danh sách ids hoặc keep.");
  const held = await pinned(table);
  if (strings(ids)) {
    await pool().query(
      `DELETE FROM ${table} WHERE id = ANY($1::text[]) AND NOT (id = ANY($2::text[]))`,
      [ids, held],
    );
  } else {
    await pool().query(
      `DELETE FROM ${table} WHERE NOT (id = ANY($1::text[])) AND NOT (id = ANY($2::text[]))`,
      [keep, held],
    );
  }
}

/** Loại nội dung an toàn để đưa vào tiêu đề phản hồi. */
export const safeType = (type: string) =>
  /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream";
