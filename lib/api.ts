/** Dùng chung cho trình duyệt và máy chủ: lỗi gọi API và các giới hạn. */

/** Dung lượng tối đa của một tệp tài liệu. */
export const MAX_FILE = 25 * 1024 * 1024;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Đọc phản hồi lỗi `{ error }` của máy chủ thành ApiError. */
export async function failure(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = await res.json();
  } catch {
    // Không phải JSON (ví dụ trang lỗi của proxy): dùng câu mặc định.
  }
  const message = typeof body.error === "string" ? body.error : `Máy chủ trả lỗi ${res.status}.`;
  return new ApiError(res.status, message, body);
}

// Nơi nhận lỗi liên quan đến đăng nhập (phiên hết hạn, bị buộc đổi mật khẩu) để đưa người dùng về trang tương ứng.
let authHandler: ((e: ApiError) => void) | null = null;
export function onAuthError(fn: ((e: ApiError) => void) | null) {
  authHandler = fn;
}

/** fetch rồi ném ApiError nếu không phải 2xx. */
export async function call(input: string, init?: RequestInit) {
  const res = await fetch(input, { cache: "no-store", ...init });
  if (!res.ok) {
    const error = await failure(res);
    if (error.status === 401 || error.status === 403) authHandler?.(error);
    throw error;
  }
  return res;
}

/** Chia danh sách thành các lô có tổng "kích thước" không quá `max`, để không gửi một yêu cầu quá lớn. */
export function batches<T>(items: T[], size: (x: T) => number, max = 8 * 1024 * 1024): T[][] {
  const out: T[][] = [];
  let current: T[] = [];
  let total = 0;
  for (const item of items) {
    if (current.length && total + size(item) > max) {
      out.push(current);
      current = [];
      total = 0;
    }
    current.push(item);
    total += size(item);
  }
  if (current.length) out.push(current);
  return out;
}

export const asJson = (body: unknown): RequestInit => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
