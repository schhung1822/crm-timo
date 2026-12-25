import { leadNotice, ZALO_CHAT_ID, type LeadSettings, type ZaloChat } from "../leads";
import { HttpError, pool, toHttpError } from "./db";
import { loadLeadSettings } from "./leads";

/**
 * Nhắn thông báo vào nhóm Zalo bằng Zalo Bot (bot.zaloplatforms.com). Địa chỉ gọi có dạng
 * https://bot-api.zaloplatforms.com/bot<khoá>/<tên lệnh>, nên khoá nằm ngay trong đường dẫn: không bao giờ
 * đưa đường dẫn này vào câu báo lỗi hay nhật ký.
 *
 * Khoá chỉ đọc từ biến môi trường ở máy chủ (ZALO_BOT_TOKEN), không lưu vào cơ sở dữ liệu.
 */

const env = (k: string) => process.env[k]?.trim() ?? "";
const base = () =>
  (env("ZALO_BOT_BASE_URL") || "https://bot-api.zaloplatforms.com").replace(/\/+$/, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const idText = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "";

/** Lỗi Zalo trả về, giữ lại mã để nơi gọi phân biệt (408 = chưa có tin nhắn mới). */
class ZaloError extends HttpError {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(502, message);
  }
}

function zaloError(code: number, detail: string) {
  const say = (message: string) => new ZaloError(code, message);
  if (code === 401) return say("ZALO_BOT_TOKEN không đúng hoặc đã hết hạn.");
  if (code === 410) return say("Mã nhóm Zalo không đúng. Hãy bấm Tìm nhóm để lấy lại.");
  if (code === 422)
    return say(
      "Bot chưa được phép nhắn vào nhóm này. Hãy kiểm tra bot còn trong nhóm không, rồi bấm Tìm nhóm để lấy lại mã.",
    );
  if (code === 423) return say("Zalo từ chối tin nhắn vì cho rằng có từ ngữ bị cấm.");
  if (code === 429) return say("Bot đã dùng hết hạn mức tin nhắn của tháng này trên Zalo.");
  if (code === 503) return say("Zalo Bot đang bảo trì. Hãy thử lại sau.");
  return say(`Zalo báo lỗi ${code}${detail ? `: ${detail.slice(0, 200)}` : ""}.`);
}

type Reply = { ok?: unknown; result?: unknown; description?: unknown; error_code?: unknown };

/** Gọi một lệnh của Zalo Bot và trả về phần `result`. */
async function zalo(method: string, body: Record<string, unknown> = {}, timeoutMs = 20_000) {
  const token = env("ZALO_BOT_TOKEN");
  if (!token) throw new HttpError(503, "Chưa có ZALO_BOT_TOKEN trong tệp .env.");
  // Khoá đi trong đường dẫn: chặn ký tự có thể làm đổi địa chỉ gọi.
  if (/[\s/?#\\]/.test(token)) throw new HttpError(503, "ZALO_BOT_TOKEN không đúng định dạng.");
  let res: Response;
  try {
    res = await fetch(`${base()}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const late = e instanceof Error && e.name === "TimeoutError";
    throw new ZaloError(late ? 408 : 0, `Không nối được Zalo (${late ? "quá thời gian chờ" : "lỗi mạng"}).`);
  }
  const reply = (await res.json().catch(() => null)) as Reply | null;
  // Zalo báo lỗi bằng { ok: false, error_code, description }; mã HTTP có thể vẫn là 200.
  if (!res.ok || !reply || reply.ok !== true) {
    const code = typeof reply?.error_code === "number" ? reply.error_code : res.status;
    throw zaloError(code >= 400 ? code : 500, text(reply?.description));
  }
  return reply.result;
}

/** Thử khoá bot bằng lệnh đọc thông tin bot (không tốn tin nhắn). */
export async function testZalo() {
  const me = ((await zalo("getMe")) ?? {}) as { account_name?: unknown; can_join_groups?: unknown };
  const name = text(me.account_name);
  return {
    ok: true,
    detail:
      `Khoá Zalo Bot dùng được${name ? ` (bot ${name})` : ""}.` +
      (me.can_join_groups === false
        ? " Zalo báo bot này chưa được bật quyền vào nhóm, nên có thể chưa thêm được vào nhóm."
        : ""),
  };
}

export async function sendZalo(chatId: string, message: string) {
  if (!ZALO_CHAT_ID.test(chatId)) throw new HttpError(422, "Mã nhóm Zalo không hợp lệ.");
  await zalo("sendMessage", { chat_id: chatId, text: message });
}

/**
 * Tìm cuộc trò chuyện vừa nhắn tới bot, để lấy mã nhóm: Zalo chỉ cho biết mã qua tin nhắn bot nhận được.
 * Trong nhóm, bot chỉ nhận tin có nhắc tên bot (@bot) hoặc trả lời tin của bot. Ưu tiên nhóm; không có thì
 * trả về cuộc trò chuyện riêng gần nhất. Chờ tối đa `waitMs`, null nếu không có tin nào.
 */
export async function findZaloChat(waitMs = 20_000): Promise<ZaloChat | null> {
  const deadline = Date.now() + waitMs;
  const seen = new Set<string>();
  let found: ZaloChat | null = null;
  while (Date.now() < deadline) {
    const left = Math.ceil((deadline - Date.now()) / 1000);
    // Đã có một cuộc trò chuyện riêng thì chỉ ngó thêm chốc lát xem còn tin của nhóm nào không.
    const wait = Math.max(1, Math.min(left, found ? 2 : 10));
    let result: unknown;
    const asked = Date.now();
    try {
      result = await zalo("getUpdates", { timeout: String(wait) }, (wait + 8) * 1000);
    } catch (e) {
      // 408: hết thời gian chờ mà chưa có tin mới.
      if (e instanceof ZaloError && e.code === 408) {
        if (found) break;
        // Zalo trả lời ngay thay vì giữ kết nối chờ tin: nghỉ một nhịp để không hỏi dồn dập.
        if (Date.now() - asked < 1000) await sleep(1000);
        continue;
      }
      if (e instanceof ZaloError && e.code !== 401)
        throw new HttpError(
          502,
          `${e.message} Nếu bot đang đặt webhook ở nơi khác thì không tìm tự động được, hãy nhập mã nhóm bằng tay.`,
        );
      throw e;
    }
    const events = Array.isArray(result) ? result : result ? [result] : [];
    let fresh = false;
    for (const event of events) {
      const m = (event as { message?: Record<string, unknown> } | null)?.message;
      const chat = m?.chat as { id?: unknown; chat_type?: unknown } | undefined;
      const chatId = idText(chat?.id);
      if (!m || !ZALO_CHAT_ID.test(chatId)) continue;
      // Phòng khi Zalo trả lại đúng tin cũ: gặp lại thì coi như hết tin.
      const key = idText(m.message_id) || `${chatId}:${idText(m.date)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      fresh = true;
      const group = text(chat?.chat_type).toUpperCase() === "GROUP";
      if (group || !found?.group)
        found = {
          chatId,
          group,
          from: text((m.from as { display_name?: unknown } | undefined)?.display_name).slice(0, 80),
        };
    }
    if (found?.group) break;
    if (!fresh) {
      if (found) break;
      await sleep(1000);
    }
  }
  return found;
}

/**
 * Báo vào nhóm Zalo số lead mới của từng người phụ trách (và số chưa giao cho ai), nếu chủ xưởng đã bật.
 * Không ném lỗi: việc lưu và chia lead đã xong từ trước, gửi hỏng thì trả về câu báo để nơi gọi ghi lại.
 */
export async function notifyNewLeads(
  leadIds: number[],
  settings?: Pick<LeadSettings, "zaloNotify" | "zaloChatId">,
): Promise<string | null> {
  if (!leadIds.length) return null;
  try {
    const s = settings ?? (await loadLeadSettings());
    if (!s.zaloNotify) return null;
    if (!s.zaloChatId) throw new HttpError(422, "Chưa chọn nhóm Zalo nhận thông báo ở Cài đặt quét.");
    const { rows } = await pool().query(
      `SELECT l.staff_id, u.display_name, count(*) AS n
         FROM leads l LEFT JOIN users u ON u.id = l.staff_id
        WHERE l.id = ANY($1::bigint[])
        GROUP BY l.staff_id, u.display_name`,
      [leadIds],
    );
    const shares = rows
      .filter((r) => r.staff_id !== null)
      .map((r) => ({ name: text(r.display_name) || "Tài khoản đã xoá", count: Number(r.n) }));
    const unassigned = rows
      .filter((r) => r.staff_id === null)
      .reduce((n, r) => n + Number(r.n), 0);
    if (!shares.length && !unassigned) return null;
    await sendZalo(s.zaloChatId, leadNotice(shares, unassigned));
    return null;
  } catch (e) {
    return `Chưa gửi được thông báo Zalo: ${toHttpError(e).message}`;
  }
}
