import { after } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { hasGrant } from "@/lib/server/backups";
import {
  commitBook,
  currentMeta,
  currentRev,
  currentRolls,
  loadBook,
  mergedOrders,
  mergeOnlyTables,
  parseCommit,
  replacesBook,
  restoreHidden,
} from "@/lib/server/book";
import { HttpError } from "@/lib/server/db";
import { foreignDocChange } from "@/lib/server/docs";
import { fail, json, readJson } from "@/lib/server/http";
import { mergeHeads, notifyOrders, orderHeads, unreadCount } from "@/lib/server/notify";
import { orderStaff, receiptOrders } from "@/lib/server/rules";
import type { SessionUser } from "@/lib/account";
import { forbiddenChange, rollChanges, seesCost } from "@/lib/permissions";
import type { Collection, Commit } from "@/lib/sync";

type Entity = { id: number; staffId?: unknown; orderId?: unknown };

/**
 * Nhân viên chỉ được xem đơn của mình thì cũng chỉ được thêm, sửa, xoá đơn của mình (đơn mới phải đứng tên
 * mình), và chỉ đụng tới phiếu thu tiền cọc của đơn mình. Trả về câu báo lỗi, hoặc null nếu được.
 */
async function foreignOrderChange(user: SessionUser, commit: Commit): Promise<string | null> {
  const orders = commit.tables.orders ?? { upsert: [], remove: [] };
  const receipts = commit.tables.receipts ?? { upsert: [], remove: [] };
  const upserts = orders.upsert as Entity[];
  if (upserts.some((o) => o.staffId !== user.id))
    return "Bạn chỉ được lên đơn đứng tên chính mình.";
  const oldReceipts = await receiptOrders([
    ...(receipts.upsert as Entity[]).map((r) => r.id),
    ...receipts.remove,
  ]);
  const receiptLinks = [
    ...(receipts.upsert as Entity[]).map((r) => r.orderId),
    ...oldReceipts.values(),
  ].filter((id): id is number => typeof id === "number");
  const touched = [...upserts.map((o) => o.id), ...orders.remove, ...receiptLinks];
  const staff = await orderStaff(touched);
  const mine = new Set(upserts.map((o) => o.id));
  // Đơn đã có thì phải là của mình; đơn chưa có (mã mới) chỉ được tạo đứng tên mình, đã kiểm ở trên.
  for (const id of touched)
    if (staff.has(id) && staff.get(id) !== user.id)
      return "Đơn này do nhân viên khác phụ trách nên bạn không sửa được.";
  for (const id of receiptLinks)
    if (!staff.has(id) && !mine.has(id)) return "Phiếu thu gắn với một đơn không có trong sổ.";
  return null;
}

/**
 * GET /api/data            → { rev, data, user, unread }; rev = 0 và data = null nếu chưa có sổ.
 * GET /api/data?since=<n>  → { rev, unchanged: true, user, unread } nếu sổ vẫn ở phiên bản n, để máy khách hỏi nhẹ.
 * `user` (kèm vai trò và quyền theo mục) luôn kèm theo để quyền mới có hiệu lực ở lần hỏi kế tiếp.
 * `unread` là số thông báo chưa đọc, đi nhờ lần hỏi này để cái chuông không phải hỏi riêng.
 */
export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const since = Number(new URL(req.url).searchParams.get("since"));
    const unread = await unreadCount(user.id);
    if (since > 0) {
      const rev = await currentRev();
      if (rev === since) return json({ rev, unchanged: true, user, unread });
    }
    const book = await loadBook(
      { id: user.id, role: user.role },
      user.permissions.docs !== "none",
      user.ownOrdersOnly ? user.id : null,
    );
    return json({ ...book, user, unread });
  } catch (e) {
    return fail(e);
  }
}

const SETTING_KEYS = [
  "shopName",
  "phone",
  "address",
  "lowRolls",
  "core",
  "slipNote",
  "tagline",
  "address2",
  "phone2",
  "logo",
  "bankBin",
  "bankAccount",
  "bankHolder",
] as const;

/**
 * POST /api/data  { base, meta, tables } → { rev }; 409 nếu `base` không còn là phiên bản hiện tại.
 * Ngoài chủ xưởng, phần sổ bị đổi phải nằm trong quyền "Sửa" của vai trò (lib/permissions.ts); riêng tài liệu
 * thì kiểm theo quyền của từng tài liệu (lib/server/docs.ts).
 * Thay cả sổ (xoá hết, nạp dữ liệu mẫu, khôi phục bản cũ) chỉ chủ xưởng làm được, và chỉ ngay sau khi nhập lại
 * mật khẩu để máy chủ chụp lại sổ sắp bị thay (POST /api/backups).
 * Ghi xong thì báo cho người liên quan nếu có đơn mới, đơn sang bước khác hay đổi người phụ trách.
 */
export async function POST(req: Request) {
  try {
    const { user, sessionId } = await requireUser(req);
    const commit = parseCommit(await readJson(req));
    // Tạo sổ lần đầu (base = 0) chưa có gì để mất nên không qua cổng này. Lần lưu dựa trên phiên bản đã cũ
    // cũng không xét ở đây: bộ đếm của nó thấp hơn chỉ vì máy đó chưa thấy thay đổi mới, và `commitBook` sẽ
    // từ chối nó bằng 409 như mọi lần lưu trùng nhau.
    const now = commit.base > 0 ? await currentMeta() : null;
    const replacing = !!now && now.rev === commit.base && replacesBook(commit.meta, now);
    if (replacing && user.role !== "owner")
      throw new HttpError(403, "Chỉ chủ xưởng được nạp, khôi phục hoặc xoá sổ.", { code: "forbidden" });
    if (replacing && !(await hasGrant(sessionId, commit.base)))
      throw new HttpError(
        403,
        "Thay cả sổ (xoá hết, nạp dữ liệu mẫu, khôi phục) cần chủ xưởng nhập lại mật khẩu ở Cài đặt → Dữ liệu, để máy chủ giữ lại một bản sao của sổ đang có. Nếu sổ vừa được sửa từ nơi khác thì hãy làm lại từ đầu.",
        { code: "confirm" },
      );
    // Người không được xem giá nhập nhận về số 0: lấy lại số thật trước khi so sánh, kiểm quyền và ghi.
    if (commit.base > 0 && !seesCost(user.role)) await restoreHidden(commit);
    const merged = commit.base > 0 ? await mergedOrders(commit) : new Map<number, number>();
    if (user.role !== "owner") {
      // Tạo sổ lần đầu (đưa dữ liệu mẫu hoặc sổ cũ trong trình duyệt lên) là việc của chủ xưởng.
      if (commit.base === 0)
        throw new HttpError(403, "Chỉ chủ xưởng được khởi tạo sổ.", { code: "forbidden" });
      const s = commit.meta.settings as unknown as Record<string, unknown>;
      // Đơn tách gộp lại thì phiếu gắn với nó dồn về đơn gốc: không đòi quyền sửa ở các bảng đó.
      const byMerge = await mergeOnlyTables(commit, merged);
      const tables = (
        Object.entries(commit.tables) as [Collection, { upsert: unknown[]; remove: unknown[] }][]
      )
        .filter(([, c]) => c.upsert.length || c.remove.length)
        .map(([k]) => k)
        .filter((k) => !byMerge.has(k));
      const rolls = commit.tables.rolls;
      const upserts = (rolls?.upsert ?? []) as Parameters<typeof rollChanges>[1];
      const problem = forbiddenChange(user.role, user.permissions, {
        tables,
        settings: !!now && SETTING_KEYS.some((k) => s[k] !== now.settings[k]),
        sample: !!now && commit.meta.sample !== now.sample,
        rolls: rolls
          ? rollChanges(
              (await currentRolls(upserts.map((r) => r.id))) as unknown as Parameters<
                typeof rollChanges
              >[0],
              upserts,
              rolls.remove.length,
              commit.tables.returns?.upsert as Parameters<typeof rollChanges>[3],
            )
          : [],
      });
      if (problem) throw new HttpError(403, problem, { code: "forbidden" });
      const foreign = user.ownOrdersOnly ? await foreignOrderChange(user, commit) : null;
      if (foreign) throw new HttpError(403, foreign, { code: "forbidden" });
      // Tài liệu: tạo thì ai vào được mục cũng làm được, còn sửa, đổi quyền, xoá thì theo quyền của từng tài liệu.
      const doc = await foreignDocChange(user, commit.tables.docs);
      if (doc) throw new HttpError(403, doc, { code: "forbidden" });
    }
    // Đọc tình trạng các đơn sắp bị ghi đè để sau khi ghi biết đơn nào vừa đổi bước hay đổi người phụ trách.
    // Tạo sổ lần đầu (base = 0) là nạp dữ liệu hàng loạt, không báo.
    const orders = commit.base > 0 ? (commit.tables.orders?.upsert ?? []) : [];
    const before = orders.length
      ? await orderHeads([...orders.map((o) => o.id), ...merged.keys()])
          .then((heads) => mergeHeads(heads, merged, orders))
          .catch(() => null)
      : null;
    const rev = await commitBook(commit, { keepFabricCost: !seesCost(user.role) });
    // Gửi sau khi đã trả lời, để việc lưu sổ không phải chờ dịch vụ thông báo đẩy.
    if (before) after(() => notifyOrders(user, before, orders));
    return json({ rev });
  } catch (e) {
    return fail(e);
  }
}
