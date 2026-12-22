import { requireUser } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/db";
import { fail, json, readJson } from "@/lib/server/http";
import { testAi, testApify } from "@/lib/server/lead-scan";
import { loadLeadSettings } from "@/lib/server/leads";

/**
 * POST /api/leads/test { target: "apify" | "ai", model?, criteria? } → { ok, detail } (chỉ chủ xưởng).
 * Thử khoá trong .env. Thử AI gửi hai bài mẫu nên tốn một ít credit; nhận model và mô tả đang gõ dở để thử trước khi lưu.
 */
export async function POST(req: Request) {
  try {
    await requireUser(req, { roles: ["owner"] });
    const body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
    if (body.target === "apify") return json(await testApify());
    if (body.target !== "ai") throw new HttpError(400, "Thiếu mục cần thử.");
    const saved = await loadLeadSettings();
    return json(
      await testAi({
        model: typeof body.model === "string" && body.model.trim() ? body.model.trim() : saved.model,
        criteria:
          typeof body.criteria === "string" && body.criteria.trim()
            ? body.criteria.trim().slice(0, 1000)
            : saved.criteria,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
