import type { UserRow } from "../account";
import type { Role } from "../types";
import { destroyUserSessions } from "./auth";
import { HttpError, pool, transaction } from "./db";
import {
  hashPassword,
  normalizeUsername,
  passwordProblem,
  usernameProblem,
  verifyPassword,
} from "./password";

export const ROLE_VALUES: readonly Role[] = ["owner", "accountant", "warehouse", "sales"];

const SELECT_USER = `
  SELECT u.id, u.username, u.display_name AS "displayName", u.role, u.active,
         u.must_change_password AS "mustChangePassword", u.last_login_at AS "lastLoginAt",
         u.created_at AS "createdAt",
         (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id AND s.expires_at > now()) AS sessions
    FROM users u`;

const fromRow = (r: Record<string, unknown>): UserRow => ({ ...(r as UserRow), id: Number(r.id) });

export async function listUsers(): Promise<UserRow[]> {
  const { rows } = await pool().query(`${SELECT_USER} ORDER BY u.active DESC, u.created_at, u.id`);
  return rows.map(fromRow);
}

export async function getUser(id: number): Promise<UserRow> {
  const row = (await pool().query(`${SELECT_USER} WHERE u.id = $1`, [id])).rows[0];
  if (!row) throw new HttpError(404, "Không tìm thấy tài khoản.");
  return fromRow(row);
}

const isRole = (x: unknown): x is Role => ROLE_VALUES.includes(x as Role);

function cleanName(x: unknown) {
  const name = typeof x === "string" ? x.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new HttpError(400, "Chưa nhập họ tên.");
  if (name.length > 80) throw new HttpError(400, "Họ tên dài tối đa 80 ký tự.");
  return name;
}

const duplicate = (e: unknown) => (e as { code?: string })?.code === "23505";

export async function createUser(input: {
  username: unknown;
  displayName: unknown;
  role: unknown;
  password: unknown;
}): Promise<UserRow> {
  const username = normalizeUsername(typeof input.username === "string" ? input.username : "");
  const problem = usernameProblem(username);
  if (problem) throw new HttpError(400, problem);
  const displayName = cleanName(input.displayName);
  if (!isRole(input.role)) throw new HttpError(400, "Vai trò không hợp lệ.");
  const password = typeof input.password === "string" ? input.password : "";
  const weak = passwordProblem(password, username);
  if (weak) throw new HttpError(400, weak);
  try {
    const { rows } = await pool().query(
      `INSERT INTO users (username, display_name, role, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [username, displayName, input.role, await hashPassword(password)],
    );
    return await getUser(Number(rows[0].id));
  } catch (e) {
    if (duplicate(e)) throw new HttpError(409, `Tên đăng nhập "${username}" đã có người dùng.`);
    throw e;
  }
}

type Patch = { displayName?: unknown; role?: unknown; active?: unknown };

/**
 * Sửa họ tên, vai trò, bật/tắt tài khoản. Luôn còn ít nhất một chủ xưởng đang hoạt động,
 * và không ai tự hạ quyền hay tự khoá chính mình.
 */
export async function updateUser(id: number, patch: Patch, actorId: number): Promise<UserRow> {
  await transaction(async (db) => {
    // Khoá các chủ xưởng đang hoạt động để hai quản trị viên sửa cùng lúc không cùng gỡ nhau.
    await db.query("SELECT id FROM users WHERE role = 'owner' AND active FOR UPDATE");
    const cur = (await db.query("SELECT id, role, active FROM users WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!cur) throw new HttpError(404, "Không tìm thấy tài khoản.");

    const sets: string[] = [];
    const vals: unknown[] = [];
    const set = (col: string, v: unknown) => {
      vals.push(v);
      sets.push(`${col} = $${vals.length}`);
    };
    if (patch.displayName !== undefined) set("display_name", cleanName(patch.displayName));
    let role: Role = cur.role;
    let active: boolean = cur.active;
    if (patch.role !== undefined) {
      if (!isRole(patch.role)) throw new HttpError(400, "Vai trò không hợp lệ.");
      if (id === actorId && patch.role !== cur.role)
        throw new HttpError(400, "Bạn không thể tự đổi vai trò của chính mình.");
      role = patch.role;
      set("role", role);
    }
    if (patch.active !== undefined) {
      if (typeof patch.active !== "boolean") throw new HttpError(400, "Trạng thái không hợp lệ.");
      if (id === actorId && !patch.active) throw new HttpError(400, "Bạn không thể tự khoá tài khoản của chính mình.");
      active = patch.active;
      set("active", active);
    }
    if (!sets.length) return;

    if (cur.role === "owner" && cur.active && (role !== "owner" || !active)) {
      const others = (
        await db.query("SELECT count(*)::int AS n FROM users WHERE role = 'owner' AND active AND id <> $1", [id])
      ).rows[0].n;
      if (!others) throw new HttpError(409, "Phải còn ít nhất một chủ xưởng đang hoạt động.");
    }

    await db.query(`UPDATE users SET ${sets.join(", ")}, updated_at = now() WHERE id = $${vals.length + 1}`, [
      ...vals,
      id,
    ]);
    // Khoá tài khoản thì đăng xuất ngay mọi thiết bị.
    if (!active) await db.query("DELETE FROM sessions WHERE user_id = $1", [id]);
  });
  return getUser(id);
}

/** Quản trị viên đặt lại mật khẩu: người đó phải đổi lại ở lần đăng nhập tới, mọi thiết bị bị đăng xuất. */
export async function resetPassword(id: number, password: unknown) {
  const row = (await pool().query("SELECT username FROM users WHERE id = $1", [id])).rows[0];
  if (!row) throw new HttpError(404, "Không tìm thấy tài khoản.");
  const text = typeof password === "string" ? password : "";
  const weak = passwordProblem(text, row.username);
  if (weak) throw new HttpError(400, weak);
  await pool().query(
    "UPDATE users SET password_hash = $1, must_change_password = true, updated_at = now() WHERE id = $2",
    [await hashPassword(text), id],
  );
  await destroyUserSessions(id);
  // Đặt lại cũng mở khoá nếu người đó đang bị khoá vì nhập sai nhiều lần.
  await pool().query("DELETE FROM login_throttle WHERE key = $1", [row.username]);
}

export async function deleteUser(id: number, actorId: number) {
  if (id === actorId) throw new HttpError(400, "Bạn không thể tự xoá tài khoản của chính mình.");
  await transaction(async (db) => {
    await db.query("SELECT id FROM users WHERE role = 'owner' AND active FOR UPDATE");
    const cur = (await db.query("SELECT role, active, username FROM users WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!cur) throw new HttpError(404, "Không tìm thấy tài khoản.");
    if (cur.role === "owner" && cur.active) {
      const others = (
        await db.query("SELECT count(*)::int AS n FROM users WHERE role = 'owner' AND active AND id <> $1", [id])
      ).rows[0].n;
      if (!others) throw new HttpError(409, "Phải còn ít nhất một chủ xưởng đang hoạt động.");
    }
    await db.query("DELETE FROM users WHERE id = $1", [id]);
    await db.query("DELETE FROM login_throttle WHERE key = $1", [cur.username]);
  });
}

/** Người dùng tự đổi mật khẩu; các thiết bị khác bị đăng xuất, thiết bị hiện tại giữ nguyên. */
export async function changeOwnPassword(
  userId: number,
  sessionId: string,
  current: unknown,
  next: unknown,
) {
  const row = (await pool().query("SELECT username, password_hash FROM users WHERE id = $1", [userId])).rows[0];
  if (!row) throw new HttpError(404, "Không tìm thấy tài khoản.");
  const cur = typeof current === "string" ? current : "";
  const pwd = typeof next === "string" ? next : "";
  if (!(await verifyPassword(cur, row.password_hash)))
    throw new HttpError(400, "Mật khẩu hiện tại không đúng.", { code: "wrong_current" });
  const weak = passwordProblem(pwd, row.username);
  if (weak) throw new HttpError(400, weak);
  if (pwd === cur) throw new HttpError(400, "Mật khẩu mới phải khác mật khẩu hiện tại.");
  await pool().query(
    "UPDATE users SET password_hash = $1, must_change_password = false, updated_at = now() WHERE id = $2",
    [await hashPassword(pwd), userId],
  );
  await destroyUserSessions(userId, sessionId);
}

export async function signOutEverywhere(id: number) {
  const r = await pool().query("SELECT 1 FROM users WHERE id = $1", [id]);
  if (!r.rowCount) throw new HttpError(404, "Không tìm thấy tài khoản.");
  await destroyUserSessions(id);
}
