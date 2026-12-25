import { leadNotice, ZALO_CHAT_ID } from "@/lib/leads";
import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { findZaloChat, sendZalo, testZalo } from "@/lib/server/zalo";

// "Tìm nhóm" chờ tin nhắn tới bot trong khoảng 20 giây.
export const maxDuration = 60;

/**
 * POST /api/leads/zalo (chỉ chủ xưởng), dùng khoá ZALO_BOT_TOKEN trong .env:
 *   { action: "test" }           → { ok, detail }: thử khoá bot, không tốn tin nhắn.
 *   { action: "find" }           → { chat }: cuộc trò chuyện vừa nhắn tới bot (để lấy mã nhóm), null nếu chưa có.
 *   { action: "send", chatId }   → { ok }: gửi một tin thử theo đúng mẫu thông báo vào nhóm đó.
 */
export async function POST(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    const body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
    if (body.action === "test") return json(await testZalo());
    if (body.action === "find") return json({ chat: await findZaloChat() });
    if (body.action !== "send") throw new HttpError(400, "Thiếu việc cần làm.");
    const chatId = typeof body.chatId === "string" ? body.chatId.trim() : "";
    if (!ZALO_CHAT_ID.test(chatId)) throw new HttpError(422, "Chưa có mã nhóm Zalo để gửi thử.");
    await sendZalo(
      chatId,
      `[Tin thử] CRM đã kết nối với cuộc trò chuyện này. Khi có lead mới, thông báo sẽ có dạng:\n\n${leadNotice(
        [
          { name: "Nguyễn Văn A", count: 1 },
          { name: "Trần Thị B", count: 2 },
        ],
      )}`,
    );
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
