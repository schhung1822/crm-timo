import { unstable_rethrow } from "next/navigation";
import { HttpError, toHttpError } from "./db";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, init?: ResponseInit) {
  return Response.json(body, { ...init, headers: { ...NO_STORE, ...init?.headers } });
}

/** Phản hồi lỗi chuẩn: `{ error: "câu báo", ...thêm }` kèm mã HTTP. */
export function fail(e: unknown) {
  // Lỗi nội bộ của Next (ví dụ dừng dựng sẵn khi route cần dữ liệu theo yêu cầu) không phải lỗi của ta: để Next tự xử lý.
  unstable_rethrow(e);
  const err = toHttpError(e);
  return json({ error: err.message, ...err.extra }, { status: err.status, headers: err.headers });
}

/** Đọc thân yêu cầu JSON; sai định dạng thì báo 400 thay vì 500. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "Nội dung gửi lên không phải JSON.");
  }
}
