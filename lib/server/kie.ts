import { HttpError } from "./db";

/**
 * Gọi AI trên kie.ai: dùng chung cho mục Lead (phân loại bài viết, lib/server/lead-scan.ts) và Bảng thông tin vải
 * (đọc ảnh thẻ màu, lib/server/fabric-scan.ts). Khoá chỉ đọc từ biến môi trường KIE_API_KEY ở máy chủ, không lưu
 * vào cơ sở dữ liệu và không gửi ra trình duyệt.
 */

const env = (k: string) => process.env[k]?.trim() ?? "";
export const kieKey = () => env("KIE_API_KEY");
export const kieBase = () => (env("KIE_BASE_URL") || "https://api.kie.ai").replace(/\/+$/, "");
/** Kho tệp tạm của kie.ai (File Upload API): tệp tải lên có đường dẫn https và tự xoá sau 24 giờ. */
const uploadBase = () =>
  (env("KIE_UPLOAD_URL") || "https://kieai.redpandaai.co").replace(/\/+$/, "");

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const reason = (e: unknown) =>
  e instanceof Error && e.name === "TimeoutError" ? "quá thời gian chờ" : "lỗi mạng";

/** Tên model nằm trong đường dẫn gọi API nên chỉ nhận chữ, số, dấu chấm và gạch nối. */
export const validModel = (model: string) => /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(model);

/**
 * Đổi mã lỗi của kie.ai thành câu báo cho người dùng. `where` là nơi đặt tên model, để câu báo "không có model"
 * chỉ đúng chỗ cần sửa.
 */
export function kieError(code: number, model: string, detail?: string, where = "ở Cài đặt quét") {
  if (code === 401) return new HttpError(502, "KIE_API_KEY không đúng hoặc đã bị thu hồi.");
  if (code === 402) return new HttpError(502, "Tài khoản kie.ai đã hết credit.");
  if (code === 404)
    return new HttpError(502, `kie.ai không có model "${model}". Hãy kiểm tra lại tên model ${where}.`);
  if (code === 429) return new HttpError(502, "kie.ai báo đang gọi quá nhanh. Hãy thử lại sau ít phút.");
  if (code === 455) return new HttpError(502, "kie.ai đang bảo trì. Hãy thử lại sau.");
  return new HttpError(502, `kie.ai báo lỗi ${code}${detail ? `: ${detail.slice(0, 200)}` : ""}.`);
}

/** Nội dung trả lời có thể là chuỗi hoặc mảng các phần `{ type: "text", text }`. */
function partsText(c: unknown): string {
  if (typeof c === "string") return c;
  if (Array.isArray(c))
    return c.map((p) => (p && typeof p === "object" ? text((p as { text?: unknown }).text) : "")).join("");
  return "";
}

type ChatBody = {
  code?: unknown;
  msg?: unknown;
  error?: { message?: unknown } | null;
  choices?: { message?: { content?: unknown }; delta?: { content?: unknown } }[];
};

/** Đọc câu trả lời của kie.ai: JSON thường, hoặc dòng sự kiện nếu model vẫn trả kiểu truyền dần. */
export function readChat(raw: string, status: number, model: string, where?: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("data:")) {
    let out = "";
    for (const line of trimmed.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const j = JSON.parse(payload) as ChatBody;
        out += partsText(j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content);
      } catch {
        // Dòng không phải JSON: bỏ qua.
      }
    }
    if (out) return out;
    throw new HttpError(502, "kie.ai không trả về nội dung.");
  }
  let j: ChatBody;
  try {
    j = JSON.parse(trimmed) as ChatBody;
  } catch {
    if (status >= 400) throw kieError(status, model, undefined, where);
    throw new HttpError(502, "kie.ai trả về nội dung không đọc được.");
  }
  // kie.ai có khi báo lỗi bằng { code, msg } dù mã HTTP vẫn là 200.
  const code = typeof j.code === "number" ? j.code : status;
  if (j.error || code >= 400)
    throw kieError(code >= 400 ? code : 500, model, text(j.msg) || text(j.error?.message), where);
  const content = partsText(j.choices?.[0]?.message?.content);
  if (!content) throw new HttpError(502, "kie.ai không trả về nội dung.");
  return content;
}

/** Một phần của tin nhắn gửi AI: chữ, hoặc ảnh theo đường dẫn https. */
export type KiePart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };
export type KieMessage = { role: "system" | "user"; content: KiePart[] };

export const textPart = (t: string): KiePart => ({ type: "text", text: t });
export const imagePart = (url: string): KiePart => ({ type: "image_url", image_url: { url } });

/** Gọi một model chat trên kie.ai, trả về phần chữ của câu trả lời. */
export async function kieChat(
  model: string,
  messages: KieMessage[],
  { timeoutMs = 120_000, where }: { timeoutMs?: number; where?: string } = {},
): Promise<string> {
  const key = kieKey();
  if (!key) throw new HttpError(503, "Chưa có KIE_API_KEY trong tệp .env.");
  if (!validModel(model)) throw new HttpError(422, "Tên model AI không hợp lệ.");
  let res: Response;
  try {
    res = await fetch(`${kieBase()}/${model}/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages,
        stream: false,
        // Việc phân loại và đọc chữ không cần suy luận sâu (mặc định của các model GPT trên kie.ai là "high").
        ...(model.toLowerCase().startsWith("gpt-") ? { reasoning_effort: "low" } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new HttpError(502, `Không nối được kie.ai (${reason(e)}).`);
  }
  return readChat(await res.text(), res.status, model, where);
}

/**
 * Tải một ảnh lên kho tệp tạm của kie.ai và trả về đường dẫn https của nó. Tài liệu của kie.ai chỉ ghi các model
 * chat nhận ảnh theo đường dẫn, nên ảnh phải lên đây trước rồi mới gửi cho AI. kie.ai tự xoá tệp sau 24 giờ.
 */
export async function kieUpload(
  bytes: Buffer,
  type: string,
  fileName: string,
  timeoutMs = 12_000,
): Promise<string> {
  const key = kieKey();
  if (!key) throw new HttpError(503, "Chưa có KIE_API_KEY trong tệp .env.");
  let res: Response;
  try {
    res = await fetch(`${uploadBase()}/api/file-base64-upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        base64Data: `data:${type};base64,${bytes.toString("base64")}`,
        uploadPath: "crm-fabric-scan",
        fileName,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new HttpError(502, `Không tải được ảnh lên kie.ai (${reason(e)}).`);
  }
  const body = (await res.json().catch(() => null)) as {
    code?: unknown;
    msg?: unknown;
    data?: { downloadUrl?: unknown } | null;
  } | null;
  // Cũng như khi chat, kie.ai báo lỗi bằng { code, msg } trong khi mã HTTP vẫn là 200.
  const code = typeof body?.code === "number" ? body.code : res.status;
  if (code === 401) throw new HttpError(502, "KIE_API_KEY không đúng hoặc đã bị thu hồi.");
  const url = text(body?.data?.downloadUrl);
  if (code >= 400 || !/^https?:\/\//i.test(url)) {
    const detail = text(body?.msg);
    throw new HttpError(
      502,
      `kie.ai không nhận ảnh tải lên (lỗi ${code}${detail ? `: ${detail.slice(0, 200)}` : ""}).`,
    );
  }
  return url;
}
