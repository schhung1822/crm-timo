import { Pool, type PoolClient } from "pg";

/** Lỗi mà ứng dụng chủ động ném, kèm mã HTTP và câu báo cho người dùng. */
export class HttpError extends Error {
  /** Tiêu đề phản hồi kèm theo (ví dụ Set-Cookie để xoá cookie phiên hỏng). */
  headers: Record<string, string> = {};

  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

// Giữ một pool duy nhất qua các lần nạp lại của chế độ dev, nếu không mỗi lần sửa code lại mở thêm kết nối.
const g = globalThis as unknown as { __timoPool?: Pool };

export function pool() {
  if (!g.__timoPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new HttpError(503, "Thiếu DATABASE_URL. Sao chép .env.example thành .env.");
    g.__timoPool = new Pool({ connectionString: url, max: 10 });
    // Kết nối nhàn rỗi bị ngắt (DB khởi động lại) không được làm sập tiến trình.
    g.__timoPool.on("error", () => {});
  }
  return g.__timoPool;
}

/** Chạy `fn` trong một transaction; ném lỗi thì hoàn tác. */
export async function transaction<T>(
  fn: (db: PoolClient) => Promise<T>,
  begin = "BEGIN",
): Promise<T> {
  const db = await pool().connect();
  try {
    await db.query(begin);
    const result = await fn(db);
    // Các ràng buộc hoãn (khoá ngoại, UNIQUE) được kiểm tra đúng ở lệnh này.
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}

const quote = (s: string) => `"${s}"`;
export { quote as q };

type PgError = { code?: string; message?: string; detail?: string; errors?: PgError[] };

/** Đổi lỗi của pg thành câu báo cho người dùng và mã HTTP. */
export function toHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  const err = (e ?? {}) as PgError;
  const refused = (x: PgError) => x.code === "ECONNREFUSED" || x.code === "ENOTFOUND";
  if (refused(err) || err.errors?.some(refused))
    return new HttpError(503, 'Không nối được cơ sở dữ liệu. Hãy chạy "npm run db:up" rồi tải lại trang.');
  if (err.code === "28P01" || err.code === "3D000")
    return new HttpError(503, "Sai tên, mật khẩu hoặc tên cơ sở dữ liệu trong DATABASE_URL.");
  if (err.code === "42P01")
    return new HttpError(503, 'Cơ sở dữ liệu chưa có bảng. Hãy chạy "npm run db:migrate".');
  // Mã mới đã cần cột mà cơ sở dữ liệu chưa có: gần như chắc chắn là chưa chạy migration của bản mới.
  if (err.code === "42703")
    return new HttpError(
      503,
      'Cơ sở dữ liệu chưa được cập nhật lên bản mới nên chưa lưu được. Hãy chạy "npm run db:migrate". Đừng tải lại trang trước khi chạy xong, thay đổi chưa lưu đang giữ trên màn hình.',
      { code: "migrate" },
    );
  // Khoá ngoại: thường là xoá thứ còn đang được dùng, ví dụ khách còn đơn mà người xoá không được xem.
  if (err.code === "23503")
    return new HttpError(
      422,
      "Không lưu được vì phần này còn gắn với dữ liệu khác trong sổ, ví dụ khách hay nhà cung cấp vẫn còn đơn đặt hàng.",
    );
  // Lớp 23: vi phạm ràng buộc (khoá ngoại, UNIQUE, CHECK, NOT NULL).
  if (err.code?.startsWith("23"))
    return new HttpError(
      422,
      `Dữ liệu vi phạm ràng buộc của cơ sở dữ liệu: ${err.detail ?? err.message ?? err.code}`,
    );
  console.error(e);
  return new HttpError(500, "Máy chủ gặp lỗi khi ghi hoặc đọc cơ sở dữ liệu.");
}
