import { createHash, randomBytes } from "node:crypto";
import { connection } from "next/server";
import { SESSION_COOKIE, type SessionUser } from "../account";
import { permissionsFor } from "../permissions";
import type { Role } from "../types";
import { HttpError, pool, transaction } from "./db";
import { verifyDummy, verifyPassword } from "./password";

/**
 * Phiên đăng nhập bằng cookie + bảng `sessions`.
 *
 * - Cookie `timo_session` chứa mã ngẫu nhiên 256 bit; trong DB chỉ lưu băm SHA-256 của nó.
 * - Cookie httpOnly (JavaScript trong trang không đọc được), sameSite=lax, path=/; secure khi chạy qua https.
 * - "Ghi nhớ đăng nhập": cookie bền 30 ngày, hạn tuyệt đối 30 ngày ở máy chủ.
 *   Không ghi nhớ: cookie phiên (đóng trình duyệt là mất) và hạn trượt 12 giờ không hoạt động.
 */

export const COOKIE = SESSION_COOKIE;
export const REMEMBER_DAYS = 30;
export const IDLE_HOURS = 12;
const TOUCH_EVERY_MS = 5 * 60 * 1000;

/** Sai quá số lần này thì khoá đăng nhập tên đó một lúc. */
const MAX_FAILS = 5;
const LOCK_MINUTES = 10;

export type { SessionUser };

export type Auth = { user: SessionUser; sessionId: string };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// ---------------------------------------------------------------------------
// Cookie
// ---------------------------------------------------------------------------

/** Có đang chạy qua https không (kể cả sau proxy/Vercel), để chỉ gắn `Secure` khi cookie gửi được. */
export function isSecure(req: Request) {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return (proto ?? new URL(req.url).protocol.replace(":", "")) === "https";
}

function cookieValue(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim() || null;
  }
  return null;
}

export function sessionCookie(token: string, remember: boolean, req: Request) {
  const attrs = ["Path=/", "HttpOnly", "SameSite=Lax"];
  if (isSecure(req)) attrs.push("Secure");
  if (remember) {
    const seconds = REMEMBER_DAYS * 24 * 3600;
    attrs.push(`Max-Age=${seconds}`, `Expires=${new Date(Date.now() + seconds * 1000).toUTCString()}`);
  }
  return `${COOKIE}=${token}; ${attrs.join("; ")}`;
}

export function clearedCookie(req: Request) {
  const secure = isSecure(req) ? "; Secure" : "";
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`;
}

// ---------------------------------------------------------------------------
// Chống giả mạo yêu cầu từ trang khác (CSRF)
// ---------------------------------------------------------------------------

/**
 * sameSite=lax đã chặn cookie trên yêu cầu POST từ trang khác; đây là lớp thứ hai:
 * yêu cầu ghi mà trình duyệt báo nguồn gốc khác với máy chủ này thì từ chối.
 */
export function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  const refuse = () => new HttpError(403, "Yêu cầu bị từ chối vì đến từ trang khác.");
  if (req.headers.get("sec-fetch-site") === "cross-site") throw refuse();
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let theirs: string;
  try {
    theirs = new URL(origin).host;
  } catch {
    throw refuse();
  }
  if (host && theirs !== host) throw refuse();
}

// ---------------------------------------------------------------------------
// Phiên
// ---------------------------------------------------------------------------

type Meta = { userAgent: string | null; ip: string | null };

export function requestMeta(req: Request): Meta {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  return { userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null, ip: ip?.slice(0, 64) ?? null };
}

/** Tạo phiên mới, trả về mã để đặt vào cookie. */
export async function createSession(userId: number, remember: boolean, meta: Meta) {
  const token = randomBytes(32).toString("base64url");
  await pool().query(
    `INSERT INTO sessions (id, user_id, remember, expires_at, user_agent, ip)
     VALUES ($1, $2, $3, now() + ($4 || ' hours')::interval, $5, $6)`,
    [sha256(token), userId, remember, String(remember ? REMEMBER_DAYS * 24 : IDLE_HOURS), meta.userAgent, meta.ip],
  );
  // Dọn phiên đã hết hạn nhân tiện mỗi lần đăng nhập; bảng nhỏ nên không đáng lập lịch riêng.
  await pool().query("DELETE FROM sessions WHERE expires_at < now()");
  return token;
}

/** Quy tắc "Bán hàng chỉ thấy đơn mình phụ trách" đang bật hay không (xem db/migrations/0004_order_staff.sql). */
const OWN_ORDERS = "COALESCE((SELECT sales_own_orders FROM access_rules), false)";

/** Người đang đăng nhập theo cookie của yêu cầu, hoặc null nếu chưa đăng nhập / phiên hết hạn / tài khoản bị khoá. */
export async function currentAuth(req: Request): Promise<Auth | null> {
  const token = cookieValue(req);
  if (!token) return null;
  const { rows } = await pool().query(
    `SELECT s.id AS sid, s.remember, s.last_seen_at, u.id, u.username, u.display_name, u.role,
            u.must_change_password, u.active,
            (SELECT jsonb_object_agg(rp.section, rp.level) FROM role_permissions rp WHERE rp.role = u.role) AS perms,
            ${OWN_ORDERS} AS own_orders
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row || !row.active) return null;
  // Ghi lại lần dùng cuối không quá thường xuyên; phiên không ghi nhớ được gia hạn thêm theo đó.
  if (Date.now() - new Date(row.last_seen_at).getTime() > TOUCH_EVERY_MS) {
    await pool().query(
      `UPDATE sessions SET last_seen_at = now(),
              expires_at = CASE WHEN remember THEN expires_at ELSE now() + ($2 || ' hours')::interval END
        WHERE id = $1`,
      [row.sid, String(IDLE_HOURS)],
    );
  }
  return {
    sessionId: row.sid,
    user: {
      id: Number(row.id),
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      mustChangePassword: row.must_change_password,
      permissions: permissionsFor(row.role, row.perms),
      ownOrdersOnly: row.role === "sales" && row.own_orders === true,
    },
  };
}

type Require = {
  /** Chỉ các vai trò này được vào; bỏ trống là ai đăng nhập cũng được. */
  roles?: Role[];
  /** Cho phép cả người đang bị buộc đổi mật khẩu (chỉ dùng cho chính việc đổi mật khẩu, đăng xuất, xem phiên). */
  allowMustChange?: boolean;
};

/**
 * Cổng kiểm tra của mọi API: phải đăng nhập, đúng vai trò, không đang bị buộc đổi mật khẩu,
 * và yêu cầu ghi phải đến từ chính trang này. Ném HttpError nếu không đạt.
 */
export async function requireUser(req: Request, opts: Require = {}): Promise<Auth> {
  // Cho Next biết đây là dữ liệu theo từng yêu cầu: không dựng sẵn lúc build (cần với cacheComponents).
  await connection();
  assertSameOrigin(req);
  const auth = await currentAuth(req);
  if (!auth) {
    const e = new HttpError(401, "Bạn chưa đăng nhập hoặc phiên đã hết hạn.", { code: "unauthenticated" });
    if (cookieValue(req)) e.headers["Set-Cookie"] = clearedCookie(req);
    throw e;
  }
  if (auth.user.mustChangePassword && !opts.allowMustChange)
    throw new HttpError(403, "Bạn cần đổi mật khẩu trước khi tiếp tục.", { code: "must_change_password" });
  if (opts.roles && !opts.roles.includes(auth.user.role))
    throw new HttpError(403, "Tài khoản của bạn không có quyền làm việc này.", { code: "forbidden" });
  return auth;
}

export async function destroySession(sessionId: string) {
  await pool().query("DELETE FROM sessions WHERE id = $1", [sessionId]);
}

/** Đăng xuất mọi thiết bị của một người, có thể giữ lại một phiên (phiên hiện tại khi tự đổi mật khẩu). */
export async function destroyUserSessions(userId: number, except?: string) {
  await pool().query("DELETE FROM sessions WHERE user_id = $1 AND ($2::text IS NULL OR id <> $2)", [
    userId,
    except ?? null,
  ]);
}

// ---------------------------------------------------------------------------
// Đăng nhập
// ---------------------------------------------------------------------------

/**
 * Giữ chỗ một lượt thử đăng nhập cho tên này, hoặc báo đang bị khoá. Đếm *trước* khi băm mật khẩu và
 * tuần tự hoá bằng khoá tư vấn, nên gửi trăm yêu cầu song song cũng chỉ thử được vài lần.
 */
type Attempt = { locked: true; retryAfter: number } | { locked: false; lastChance: boolean };

async function reserveAttempt(key: string): Promise<Attempt> {
  return transaction(async (db): Promise<Attempt> => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`login:${key}`]);
    const row = (await db.query("SELECT fails, locked_until FROM login_throttle WHERE key = $1", [key])).rows[0];
    if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now())
      return { locked: true, retryAfter: Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 1000) };
    const fails = (row && !row.locked_until ? row.fails : 0) + 1;
    const lock = fails >= MAX_FAILS;
    await db.query(
      `INSERT INTO login_throttle (key, fails, locked_until, updated_at)
       VALUES ($1, $2, CASE WHEN $3 THEN now() + ($4 || ' minutes')::interval END, now())
       ON CONFLICT (key) DO UPDATE SET fails = EXCLUDED.fails, locked_until = EXCLUDED.locked_until, updated_at = now()`,
      [key, lock ? 0 : fails, lock, String(LOCK_MINUTES)],
    );
    // `lastChance`: lượt này là lượt cuối; nếu sai thì khoá luôn và báo ngay thay vì đợi lần sau.
    return { locked: false, lastChance: lock };
  });
}

function lockedError(retryAfter: number) {
  const e = new HttpError(
    429,
    `Nhập sai quá nhiều lần. Hãy thử lại sau ${Math.ceil(retryAfter / 60)} phút hoặc nhờ quản trị viên đặt lại mật khẩu.`,
    { code: "locked", retryAfter },
  );
  e.headers["Retry-After"] = String(retryAfter);
  return e;
}

const clearAttempts = (key: string) => pool().query("DELETE FROM login_throttle WHERE key = $1", [key]);

/**
 * Hỏi lại mật khẩu của người đang đăng nhập trước một việc không hoàn tác được (thay cả sổ). Sai quá số lần
 * thì khoá việc xác nhận một lúc, như đăng nhập, để máy đang mở sẵn phiên không bị dò mật khẩu.
 */
export async function confirmPassword(userId: number, password: unknown) {
  if (typeof password !== "string" || !password || password.length > 1024)
    throw new HttpError(400, "Hãy nhập mật khẩu của bạn.", { code: "wrong_password" });
  // Khoá riêng với đăng nhập, và dài hơn mọi khoá đăng nhập (tối đa 64 ký tự) để không ai gõ tên đăng nhập
  // trùng khoá này mà khoá được việc xác nhận.
  const key = `confirm-password:${userId}:`.padEnd(72, "-");
  const attempt = await reserveAttempt(key);
  if (attempt.locked) throw lockedError(attempt.retryAfter);
  const row = (await pool().query("SELECT password_hash FROM users WHERE id = $1 AND active", [userId])).rows[0];
  const ok = row ? await verifyPassword(password, row.password_hash) : await verifyDummy(password);
  if (!ok) {
    if (attempt.lastChance) throw lockedError(LOCK_MINUTES * 60);
    // 400 chứ không phải 401: phiên vẫn còn, chỉ là mật khẩu gõ lại chưa đúng.
    throw new HttpError(400, "Mật khẩu không đúng.", { code: "wrong_password" });
  }
  await clearAttempts(key);
}

export type LoginResult = { user: SessionUser; token: string };

/**
 * Kiểm tra tên + mật khẩu. Sai tên và sai mật khẩu cho cùng một câu báo và tốn thời gian như nhau.
 * Chỉ khi mật khẩu đúng mới báo tài khoản bị vô hiệu hoá.
 */
export async function login(
  username: string,
  password: string,
  remember: boolean,
  meta: Meta,
): Promise<LoginResult> {
  const key = username.slice(0, 64);
  const attempt = await reserveAttempt(key);
  if (attempt.locked) throw lockedError(attempt.retryAfter);

  const row = (
    await pool().query(
      `SELECT id, username, display_name, role, password_hash, must_change_password, active,
              (SELECT jsonb_object_agg(rp.section, rp.level) FROM role_permissions rp WHERE rp.role = users.role) AS perms,
              ${OWN_ORDERS} AS own_orders
         FROM users WHERE username = $1`,
      [username],
    )
  ).rows[0];
  const ok = row ? await verifyPassword(password, row.password_hash) : await verifyDummy(password);
  if (!row || !ok) {
    if (attempt.lastChance) throw lockedError(LOCK_MINUTES * 60);
    throw new HttpError(401, "Sai tên đăng nhập hoặc mật khẩu.", { code: "bad_credentials" });
  }
  if (!row.active)
    throw new HttpError(403, "Tài khoản này đã bị vô hiệu hoá. Hãy liên hệ quản trị viên.", { code: "disabled" });

  await clearAttempts(key);
  await pool().query("UPDATE users SET last_login_at = now() WHERE id = $1", [row.id]);
  const token = await createSession(Number(row.id), remember, meta);
  return {
    token,
    user: {
      id: Number(row.id),
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      mustChangePassword: row.must_change_password,
      permissions: permissionsFor(row.role, row.perms),
      ownOrdersOnly: row.role === "sales" && row.own_orders === true,
    },
  };
}
