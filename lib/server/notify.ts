import type { SessionUser } from "../account";
import {
  NOTICE_KEEP_DAYS,
  NOTICE_LIMIT,
  isAppPath,
  leadNotices,
  newNotes,
  noticeKind,
  orderHead,
  orderNotices,
  type Draft,
  type Notice,
  type NoticePage,
  type OrderHead,
  type Person,
} from "../notices";
import type { Role } from "../types";
import { HttpError, pool } from "./db";
import { loadMatrix } from "./permissions";
import { loadRules } from "./rules";
import { generateVapidKeys, isPushEndpoint, sendPush, validKeys, type VapidKeys } from "./webpush";

/**
 * Thông báo trong ứng dụng và thông báo đẩy: lưu thông báo cho từng người, gửi tới các thiết bị đã bật,
 * và các chỗ móc vào nghiệp vụ (lead vừa về tay ai, đơn vừa đổi gì).
 *
 * Việc báo không bao giờ được làm hỏng nghiệp vụ chính: các hàm `notify…` nuốt mọi lỗi và chỉ ghi ra nhật ký
 * máy chủ. Cơ sở dữ liệu chưa chạy migration 0013 thì coi như không có thông báo nào.
 */

type Row = Record<string, unknown>;

const log = (what: string, e: unknown) => {
  // Bảng chưa có (chưa chạy migration) là chuyện đã biết, không ghi mỗi lần.
  if ((e as { code?: string })?.code === "42P01") return;
  console.error(`[notify] ${what}: ${e instanceof Error ? e.message : String(e)}`);
};

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

// ---------------------------------------------------------------------------
// Đọc và đánh dấu đã đọc
// ---------------------------------------------------------------------------

/** Số thông báo chưa đọc của một người; có lỗi gì (kể cả chưa chạy migration) thì coi là 0. */
export async function unreadCount(userId: number): Promise<number> {
  try {
    const { rows } = await pool().query(
      "SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [userId],
    );
    return Number(rows[0]?.n ?? 0);
  } catch (e) {
    log("chưa đếm được thông báo chưa đọc", e);
    return 0;
  }
}

function toNotice(r: Row): Notice {
  const url = String(r.url ?? "/");
  return {
    id: Number(r.id),
    kind: noticeKind(r.kind),
    title: String(r.title ?? ""),
    body: String(r.body ?? ""),
    url: isAppPath(url) ? url : "/",
    at: new Date(r.created_at as string).toISOString(),
    read: r.read_at !== null,
  };
}

/** Các thông báo gần nhất của một người, mới nhất trước, kèm số chưa đọc. */
export async function listNotices(userId: number): Promise<NoticePage> {
  const { rows } = await pool().query(
    `SELECT id, kind, title, body, url, created_at, read_at FROM notifications
      WHERE user_id = $1 ORDER BY id DESC LIMIT ${NOTICE_LIMIT}`,
    [userId],
  );
  const unread = await pool().query(
    "SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL",
    [userId],
  );
  return { items: rows.map(toNotice), unread: Number(unread.rows[0]?.n ?? 0) };
}

/**
 * Đánh dấu đã đọc mọi thông báo có mã không lớn hơn `upTo` (mã của thông báo mới nhất người dùng đã thấy),
 * để thông báo tới sau lúc mở chuông vẫn còn là chưa đọc. Trả về số chưa đọc còn lại.
 */
export async function markRead(userId: number, upTo: unknown): Promise<number> {
  const max = Number(upTo);
  if (!Number.isSafeInteger(max) || max <= 0)
    throw new HttpError(400, "Thiếu mốc thông báo đã xem.");
  await pool().query(
    "UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND id <= $2",
    [userId, max],
  );
  return unreadCount(userId);
}

// ---------------------------------------------------------------------------
// Thiết bị nhận thông báo đẩy
// ---------------------------------------------------------------------------

/** Cặp khoá ký thông báo đẩy của máy chủ; chưa có thì tạo và lưu lại, mọi máy chủ dùng chung một cặp. */
export async function vapidKeys(): Promise<VapidKeys> {
  const read = async () =>
    (await pool().query("SELECT public_key, private_key FROM push_keys")).rows[0] as Row | undefined;
  let row = await read();
  if (!row) {
    const made = generateVapidKeys();
    await pool().query(
      "INSERT INTO push_keys (public_key, private_key) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
      [made.publicKey, made.privateKey],
    );
    row = await read();
  }
  if (!row) throw new HttpError(500, "Chưa tạo được khoá gửi thông báo đẩy.");
  return { publicKey: String(row.public_key), privateKey: String(row.private_key) };
}

/** Mỗi người giữ tối đa ngần này thiết bị; bật thêm thì thiết bị bật lâu nhất bị bỏ. */
const MAX_DEVICES = 10;

type Meta = { origin: string | null; userAgent: string | null };

/**
 * Ghi nhận thiết bị này nhận thông báo đẩy cho người đang đăng nhập, gắn với phiên hiện tại.
 * Thiết bị đã bật cho người khác (đăng nhập tài khoản khác trên cùng máy) thì chuyển sang người này.
 * `replaces`: địa chỉ cũ mà trình duyệt vừa đổi, xoá đi nếu là của chính người này.
 */
export async function savePush(
  user: SessionUser,
  sessionId: string,
  input: unknown,
  meta: Meta,
  replaces?: unknown,
) {
  const x = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof x.endpoint !== "string" || !x.keys)
    throw new HttpError(400, "Thông tin bật thông báo đẩy gửi lên không hợp lệ.");
  if (!isPushEndpoint(x.endpoint))
    throw new HttpError(
      422,
      "Trình duyệt này dùng một dịch vụ thông báo đẩy mà ứng dụng chưa hỗ trợ. Hãy thử Chrome, Edge, Firefox hoặc Safari.",
    );
  if (!validKeys(x.keys.p256dh, x.keys.auth))
    throw new HttpError(400, "Thông tin bật thông báo đẩy gửi lên không hợp lệ.");
  const origin = meta.origin && /^https?:\/\/[A-Za-z0-9.:-]{1,200}$/.test(meta.origin) ? meta.origin : "";
  await pool().query(
    `INSERT INTO push_subscriptions (endpoint, user_id, session_id, p256dh, auth, origin, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (endpoint) DO UPDATE SET
       user_id = EXCLUDED.user_id, session_id = EXCLUDED.session_id, p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth, origin = EXCLUDED.origin, user_agent = EXCLUDED.user_agent`,
    [x.endpoint, user.id, sessionId, x.keys.p256dh, x.keys.auth, origin, meta.userAgent?.slice(0, 300) ?? null],
  );
  if (typeof replaces === "string" && replaces !== x.endpoint) await removePush(user.id, replaces);
  await pool().query(
    `DELETE FROM push_subscriptions WHERE user_id = $1 AND id NOT IN
       (SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY id DESC LIMIT ${MAX_DEVICES})`,
    [user.id],
  );
}

/** Thiết bị thôi nhận thông báo đẩy. Chỉ xoá được thiết bị của chính mình. */
export async function removePush(userId: number, endpoint: unknown) {
  if (typeof endpoint !== "string" || !endpoint) return;
  await pool().query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2", [
    endpoint,
    userId,
  ]);
}

// ---------------------------------------------------------------------------
// Lưu và gửi
// ---------------------------------------------------------------------------

export type Delivery = {
  /** Số thông báo đã lưu vào chuông */
  saved: number;
  /** Số lần gửi thông báo đẩy tới thiết bị thành công và hỏng */
  sent: number;
  failed: number;
};

/** Trang đã bật thông báo dùng https thật thì ghi làm liên hệ trong chữ ký; chạy thử ở máy thì dùng địa chỉ thư giữ chỗ. */
const subjectOf = (origin: unknown) =>
  typeof origin === "string" && /^https:\/\/(?!localhost\b|127\.|\[)/.test(origin)
    ? origin
    : "mailto:webpush@crm-timo.invalid";

/**
 * Lưu các thông báo vào chuông của từng người rồi gửi thông báo đẩy tới thiết bị của họ còn đang đăng nhập.
 * Tài khoản đã khoá hoặc đã xoá thì bỏ qua. Thiết bị mà dịch vụ đẩy báo đã gỡ thì xoá khỏi danh sách.
 * Lỗi cơ sở dữ liệu thì ném ra; nơi gọi trong nghiệp vụ dùng các hàm `notify…` bên dưới để không bị ảnh hưởng.
 */
export async function deliver(drafts: Draft[]): Promise<Delivery> {
  const clean = drafts
    .filter((d) => Number.isSafeInteger(d.userId) && d.title.trim() && isAppPath(d.url))
    .map((d) => ({ ...d, title: clip(d.title.trim(), 120), body: clip(d.body.trim(), 300) }));
  if (!clean.length) return { saved: 0, sent: 0, failed: 0 };

  const saved = await pool().query(
    `INSERT INTO notifications (user_id, kind, title, body, url)
     SELECT d.user_id, d.kind, d.title, d.body, d.url
       FROM jsonb_to_recordset($1::jsonb)
            AS d(user_id bigint, kind text, title text, body text, url text, ord int)
       JOIN users u ON u.id = d.user_id AND u.active
      ORDER BY d.ord
     RETURNING user_id`,
    [
      JSON.stringify(
        clean.map((d, ord) => ({
          user_id: d.userId,
          kind: d.kind,
          title: d.title,
          body: d.body,
          url: d.url,
          ord,
        })),
      ),
    ],
  );
  const users = [...new Set(saved.rows.map((r) => Number(r.user_id)))];
  const result: Delivery = { saved: saved.rowCount ?? 0, sent: 0, failed: 0 };
  if (!users.length) return result;
  await pool().query(
    `DELETE FROM notifications WHERE user_id = ANY($1::bigint[])
        AND created_at < now() - interval '${NOTICE_KEEP_DAYS} days'`,
    [users],
  );

  const devices = await pool().query(
    `SELECT p.id, p.user_id, p.endpoint, p.p256dh, p.auth, p.origin,
            (SELECT count(*) FROM notifications n WHERE n.user_id = p.user_id AND n.read_at IS NULL) AS unread
       FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id
      WHERE p.user_id = ANY($1::bigint[]) AND s.expires_at > now()`,
    [users],
  );
  if (!devices.rowCount) return result;
  const keys = await vapidKeys();
  const outcomes = await Promise.all(
    devices.rows.flatMap((device: Row) =>
      clean
        .filter((d) => d.userId === Number(device.user_id))
        .map(async (d) => ({
          device,
          sent: await sendPush(
            { endpoint: String(device.endpoint), p256dh: String(device.p256dh), auth: String(device.auth) },
            // `badge` là con số hiện trên biểu tượng ứng dụng ở màn hình chính.
            JSON.stringify({ title: d.title, body: d.body, url: d.url, tag: d.tag, badge: Number(device.unread) }),
            keys,
            { subject: subjectOf(device.origin), topic: d.tag },
          ),
        })),
    ),
  );
  const gone = new Set<number>();
  for (const { device, sent } of outcomes) {
    if (sent.ok) {
      result.sent += 1;
      continue;
    }
    result.failed += 1;
    if (sent.gone) gone.add(Number(device.id));
    // Địa chỉ nhận là bí mật của thiết bị: chỉ ghi tên máy của dịch vụ đẩy.
    else
      console.error(
        `[notify] gửi thông báo đẩy hỏng (${new URL(String(device.endpoint)).hostname}, mã ${sent.status}): ${sent.detail}`,
      );
  }
  if (gone.size)
    await pool().query("DELETE FROM push_subscriptions WHERE id = ANY($1::bigint[])", [[...gone]]);
  return result;
}

/** Gửi một thông báo thử cho chính người đang đăng nhập, để xem điện thoại có báo và có hiện dấu đỏ không. */
export const sendTest = (userId: number) =>
  deliver([
    {
      userId,
      kind: "test",
      title: "Thông báo thử",
      body: "Thông báo của CRM TIMO đang hoạt động trên thiết bị này.",
      url: "/",
      tag: "test",
    },
  ]);

// ---------------------------------------------------------------------------
// Móc vào nghiệp vụ
// ---------------------------------------------------------------------------

/** Mọi tài khoản đang hoạt động, kèm việc họ có được xem mục Đặt hàng và mục Lead không. */
export async function people(): Promise<Person[]> {
  const [users, matrix, rules] = await Promise.all([
    pool().query("SELECT id, role FROM users WHERE active"),
    loadMatrix(),
    loadRules(),
  ]);
  return users.rows.map((r) => {
    const role = r.role as Role;
    const p = role === "owner" ? null : matrix[role];
    return {
      id: Number(r.id),
      role,
      orders: !p || p.orders !== "none",
      ownOrdersOnly: role === "sales" && rules.salesOwnOrders,
      leads: !p || p.leads !== "none",
    };
  });
}

/**
 * Báo các lead (theo mã) vừa về tay ai: mỗi nhân viên được báo số lead mình vừa nhận.
 * `summary`: báo thêm cho chủ xưởng tổng số lead của lượt quét. `actorId`: người làm việc này, không tự nhận thông báo.
 */
export async function notifyLeads(
  leadIds: number[],
  opts: { actorId?: number | null; summary?: boolean } = {},
): Promise<void> {
  if (!leadIds.length) return;
  try {
    const { rows } = await pool().query(
      "SELECT staff_id, count(*) AS n FROM leads WHERE id = ANY($1::bigint[]) GROUP BY staff_id",
      [leadIds],
    );
    const shares = rows.map((r) => ({
      staffId: r.staff_id === null ? null : Number(r.staff_id),
      count: Number(r.n),
    }));
    await deliver(leadNotices(shares, await people(), opts));
  } catch (e) {
    log("chưa báo được lead mới", e);
  }
}

/** Phần đầu đang lưu của các đơn (theo mã), đọc trước khi ghi sổ để biết lần ghi đổi gì. */
export async function orderHeads(ids: number[]): Promise<Map<number, OrderHead>> {
  if (!ids.length) return new Map();
  const { rows } = await pool().query(
    `SELECT o.id, o.no, o.customer, o.stage, o.staff_id,
            (SELECT count(*) FROM order_log l WHERE l.order_id = o.id) AS log_count
       FROM orders o WHERE o.id = ANY($1::int[])`,
    [ids],
  );
  const out = new Map<number, OrderHead>();
  for (const r of rows) {
    const head = orderHead({
      id: r.id,
      no: r.no,
      customer: r.customer,
      stage: r.stage,
      staffId: r.staff_id,
      logCount: Number(r.log_count),
    });
    if (head) out.set(head.id, head);
  }
  return out;
}

/**
 * Đơn tách vừa gộp vào đơn gốc (`merged`: đơn bị gộp → đơn gốc): nhật ký của nó nhập vào đơn gốc, nên cộng số mục đã có
 * để các lần nhắc tên cũ không bị báo lại. Đơn bị gộp vừa chuyển bước thì coi như đơn gốc chuyển bước, để vẫn có báo.
 */
export function mergeHeads(
  before: Map<number, OrderHead>,
  merged: Map<number, number>,
  upserts: unknown[],
): Map<number, OrderHead> {
  for (const [id, rootId] of merged) {
    const part = before.get(id);
    const root = before.get(rootId);
    const next = upserts.map(orderHead).find((o) => o?.id === rootId);
    if (!part || !root || !next) continue;
    root.logCount += part.logCount;
    if (root.stage === next.stage) root.stage = part.stage;
  }
  return before;
}

/** Báo những thay đổi của đơn đặt hàng trong một lần ghi sổ vừa xong (xem `orderNotices`). */
export async function notifyOrders(
  actor: Pick<SessionUser, "id" | "displayName">,
  before: Map<number, OrderHead>,
  upserts: unknown[],
): Promise<void> {
  try {
    const after = upserts.map(orderHead).filter((o): o is OrderHead => o !== null);
    if (!after.length) return;
    // Không có đơn mới, không đổi bước, không đổi người phụ trách, không nhắc tên ai thì khỏi đọc danh sách tài khoản.
    const changed = after.some((o) => {
      const prev = before.get(o.id);
      return !prev || prev.stage !== o.stage || prev.staffId !== o.staffId || newNotes(o, prev).length > 0;
    });
    if (!changed) return;
    await deliver(
      orderNotices({ id: actor.id, name: actor.displayName }, before, after, await people()),
    );
  } catch (e) {
    log("chưa báo được thay đổi của đơn", e);
  }
}
