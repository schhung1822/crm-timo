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

/** Nội dung ở một địa chỉ của ứng dụng; null nếu máy chủ báo không còn (404). */
export async function blobOrNull(url: string): Promise<Blob | null> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw await failure(res);
  return res.blob();
}

/** "data:<loại>;base64,…" của một tệp; `type` ghi đè loại máy chủ báo. Chỉ chạy trong trình duyệt. */
export function asDataUrl(blob: Blob, type?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Không đọc được tệp."));
    reader.onload = () => {
      const url = String(reader.result);
      resolve(type ? `data:${type};base64,${url.slice(url.indexOf(",") + 1)}` : url);
    };
    reader.readAsDataURL(blob);
  });
}

/** Chạy `work` cho từng phần tử, mỗi lúc không quá `limit` việc, để không dồn hàng trăm yêu cầu một lượt. */
export async function pooled<T>(items: T[], work: (item: T) => Promise<void>, limit = 4) {
  let next = 0;
  const run = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

/**
 * Chia danh sách thành các lô có tổng "kích thước" không quá `max`, để không gửi một yêu cầu quá lớn. Mặc định
 * 3 MB: máy chủ đang chạy trên dịch vụ chỉ nhận thân yêu cầu tới khoảng 4,5 MB.
 */
export function batches<T>(items: T[], size: (x: T) => number, max = 3 * 1024 * 1024): T[][] {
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
