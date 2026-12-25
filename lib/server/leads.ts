import type { PoolClient } from "pg";
import type { SessionUser } from "../account";
import {
  DEFAULT_CRITERIA,
  DEFAULT_SETTINGS,
  LEADS_PER_PAGE,
  isLeadStatus,
  nextSlot,
  parseGroupUrl,
  settingsProblem,
  vnDayStart,
  type Lead,
  type LeadConfig,
  type LeadPage,
  type LeadRun,
  type LeadSettings,
  type LeadSource,
  type LeadStatus,
  type ScanState,
} from "../leads";
import { HttpError, pool, transaction } from "./db";

/**
 * Phần lưu trữ của mục Lead: cài đặt quét, hội nhóm theo dõi, lead và nhật ký quét.
 * Việc gọi Apify và AI nằm ở lead-scan.ts.
 */

type Db = { query: PoolClient["query"] };
type Row = Record<string, unknown>;

const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
const int = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Lượt quét chưa xong mà bắt đầu quá ngần này phút thì coi là đã treo (máy chủ tắt giữa chừng). */
export const STALE_MINUTES = 30;
const MAX_SOURCES = 50;

// ---------------------------------------------------------------------------
// Quyền
// ---------------------------------------------------------------------------

/**
 * Mức quyền và phạm vi xem lead. Nhân viên Bán hàng chỉ thấy lead của mình và lead chưa giao cho ai;
 * các vai trò khác được cấp quyền thì thấy hết.
 */
export function leadAccess(user: SessionUser) {
  const level = user.permissions.leads;
  if (level === "none")
    throw new HttpError(403, "Tài khoản của bạn chưa được cấp quyền xem mục Lead.", {
      code: "forbidden",
    });
  return { level, scope: user.role === "sales" ? ("own" as const) : ("all" as const) };
}

// ---------------------------------------------------------------------------
// Cài đặt
// ---------------------------------------------------------------------------

function toSettings(r: Row): LeadSettings {
  return {
    enabled: r.enabled === true,
    startHour: Number(r.start_hour),
    endHour: Number(r.end_hour),
    intervalMinutes: Number(r.interval_minutes),
    postsPerGroup: Number(r.posts_per_group),
    autoAssign: r.auto_assign === true,
    assignTo: ((r.assign_to as unknown[]) ?? []).map(Number),
    model: String(r.model),
    criteria: String(r.criteria ?? "").trim() || DEFAULT_CRITERIA,
    // Hai cột này có từ migration 0012; cơ sở dữ liệu chưa cập nhật thì coi như chưa bật.
    zaloNotify: r.zalo_notify === true,
    zaloChatId: String(r.zalo_chat_id ?? ""),
  };
}

export async function loadLeadSettings(db: Db = pool()): Promise<LeadSettings> {
  const row = (await db.query("SELECT * FROM lead_settings")).rows[0];
  return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
}

export async function saveLeadSettings(input: unknown): Promise<LeadSettings> {
  const x = (input ?? {}) as Record<string, unknown>;
  const bad = () => new HttpError(400, "Cài đặt quét gửi lên thiếu hoặc sai định dạng.");
  for (const k of ["enabled", "autoAssign"]) if (typeof x[k] !== "boolean") throw bad();
  for (const k of ["startHour", "endHour", "intervalMinutes", "postsPerGroup"])
    if (typeof x[k] !== "number") throw bad();
  if (typeof x.model !== "string" || typeof x.criteria !== "string") throw bad();
  if (!Array.isArray(x.assignTo) || x.assignTo.length > 200) throw bad();
  const assignTo = [...new Set(x.assignTo.map(Number))];
  if (assignTo.some((n) => !Number.isSafeInteger(n) || n <= 0)) throw bad();
  // Trang mở từ trước bản có thông báo Zalo không gửi hai mục này: giữ nguyên giá trị đang lưu.
  const zalo =
    x.zaloNotify === undefined && x.zaloChatId === undefined ? await loadLeadSettings() : null;
  if (!zalo && (typeof x.zaloNotify !== "boolean" || typeof x.zaloChatId !== "string")) throw bad();
  const s: LeadSettings = {
    enabled: x.enabled as boolean,
    startHour: x.startHour as number,
    endHour: x.endHour as number,
    intervalMinutes: x.intervalMinutes as number,
    postsPerGroup: x.postsPerGroup as number,
    autoAssign: x.autoAssign as boolean,
    assignTo,
    model: x.model.trim(),
    criteria: x.criteria.trim(),
    zaloNotify: zalo ? zalo.zaloNotify : (x.zaloNotify as boolean),
    zaloChatId: zalo ? zalo.zaloChatId : (x.zaloChatId as string).trim(),
  };
  const problem = settingsProblem(s);
  if (problem) throw new HttpError(422, problem);
  await pool().query(
    `INSERT INTO lead_settings (id, enabled, start_hour, end_hour, interval_minutes, posts_per_group,
                                auto_assign, assign_to, model, criteria, zalo_notify, zalo_chat_id,
                                updated_at)
     VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT (id) DO UPDATE SET
       enabled = EXCLUDED.enabled, start_hour = EXCLUDED.start_hour, end_hour = EXCLUDED.end_hour,
       interval_minutes = EXCLUDED.interval_minutes, posts_per_group = EXCLUDED.posts_per_group,
       auto_assign = EXCLUDED.auto_assign, assign_to = EXCLUDED.assign_to, model = EXCLUDED.model,
       criteria = EXCLUDED.criteria, zalo_notify = EXCLUDED.zalo_notify,
       zalo_chat_id = EXCLUDED.zalo_chat_id, updated_at = now()`,
    [
      s.enabled,
      s.startHour,
      s.endHour,
      s.intervalMinutes,
      s.postsPerGroup,
      s.autoAssign,
      s.assignTo,
      s.model,
      s.criteria,
      s.zaloNotify,
      s.zaloChatId,
    ],
  );
  return loadLeadSettings();
}

/** Đã có khoá API trong môi trường chưa. Chỉ trả về có hay không, không bao giờ trả chính khoá. */
export const leadKeys = () => ({
  apify: !!process.env.APIFY_TOKEN?.trim(),
  kie: !!process.env.KIE_API_KEY?.trim(),
  zalo: !!process.env.ZALO_BOT_TOKEN?.trim(),
});

// ---------------------------------------------------------------------------
// Hội nhóm theo dõi
// ---------------------------------------------------------------------------

function toSource(r: Row): LeadSource {
  return {
    id: Number(r.id),
    url: String(r.url),
    name: String(r.name ?? ""),
    active: r.active === true,
    lastScannedAt: iso(r.last_scanned_at),
    lastError: (r.last_error as string | null) ?? null,
    lastFound: int(r.last_found),
    lastKept: int(r.last_kept),
  };
}

export async function listSources(): Promise<LeadSource[]> {
  const { rows } = await pool().query("SELECT * FROM lead_sources ORDER BY created_at, id");
  return rows.map(toSource);
}

export async function addSource(input: unknown): Promise<LeadSource> {
  const x = (input ?? {}) as { url?: unknown; name?: unknown };
  const parsed = typeof x.url === "string" ? parseGroupUrl(x.url) : null;
  if (!parsed)
    throw new HttpError(
      400,
      "Link chưa đúng. Hãy dán link hội nhóm dạng https://www.facebook.com/groups/ten-nhom.",
    );
  const name = typeof x.name === "string" ? x.name.trim().slice(0, 120) : "";
  const count = Number((await pool().query("SELECT count(*) AS n FROM lead_sources")).rows[0].n);
  if (count >= MAX_SOURCES)
    throw new HttpError(422, `Chỉ theo dõi được tối đa ${MAX_SOURCES} hội nhóm.`);
  try {
    const { rows } = await pool().query(
      "INSERT INTO lead_sources (url, group_key, name) VALUES ($1, $2, $3) RETURNING *",
      [parsed.url, parsed.key, name],
    );
    return toSource(rows[0]);
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      throw new HttpError(409, "Hội nhóm này đã có trong danh sách.");
    throw e;
  }
}

export async function updateSource(id: number, input: unknown): Promise<LeadSource> {
  const x = (input ?? {}) as { active?: unknown; name?: unknown };
  if (x.active !== undefined && typeof x.active !== "boolean")
    throw new HttpError(400, "Thiếu lựa chọn bật hay tắt hội nhóm.");
  if (x.name !== undefined && typeof x.name !== "string")
    throw new HttpError(400, "Tên hội nhóm phải là chữ.");
  const { rows } = await pool().query(
    `UPDATE lead_sources SET active = COALESCE($2, active), name = COALESCE($3, name)
      WHERE id = $1 RETURNING *`,
    [id, x.active ?? null, typeof x.name === "string" ? x.name.trim().slice(0, 120) : null],
  );
  if (!rows[0]) throw new HttpError(404, "Không tìm thấy hội nhóm này.");
  return toSource(rows[0]);
}

export async function deleteSource(id: number) {
  const { rowCount } = await pool().query("DELETE FROM lead_sources WHERE id = $1", [id]);
  if (!rowCount) throw new HttpError(404, "Không tìm thấy hội nhóm này.");
}

// ---------------------------------------------------------------------------
// Lượt quét
// ---------------------------------------------------------------------------

function toRun(r: Row): LeadRun {
  return {
    id: Number(r.id),
    trigger: r.trigger === "manual" ? "manual" : "schedule",
    startedAt: iso(r.started_at)!,
    finishedAt: iso(r.finished_at),
    groups: Number(r.groups),
    scanned: Number(r.scanned),
    fresh: Number(r.fresh),
    kept: Number(r.kept),
    error: (r.error as string | null) ?? null,
  };
}

export async function listRuns(limit = 10): Promise<LeadRun[]> {
  const { rows } = await pool().query(
    "SELECT * FROM lead_runs ORDER BY started_at DESC, id DESC LIMIT $1",
    [limit],
  );
  return rows.map(toRun);
}

const isRunning = (run: LeadRun | null) =>
  !!run &&
  !run.finishedAt &&
  Date.now() - new Date(run.startedAt).getTime() < STALE_MINUTES * 60_000;

export async function scanState(settings?: LeadSettings): Promise<ScanState> {
  const s = settings ?? (await loadLeadSettings());
  const lastRun = (await listRuns(1))[0] ?? null;
  return {
    enabled: s.enabled,
    running: isRunning(lastRun),
    lastRun,
    nextAt: s.enabled ? nextSlot(s, new Date()).toISOString() : null,
  };
}

/**
 * Giữ chỗ cho một lượt quét. Hai máy chủ hay hai lần bấm cùng lúc cũng chỉ một bên được chạy.
 * `slot`: mốc theo lịch; đã có lượt nào bắt đầu từ mốc đó trở đi thì thôi (kể cả lượt bấm tay hay lượt lỗi,
 * để lỗi cấu hình không bị thử lại từng phút).
 */
export async function beginRun(
  trigger: LeadRun["trigger"],
  slot?: Date,
): Promise<{ id: number } | { skipped: "running" | "done" }> {
  return transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lead:run'))");
    const busy = await db.query(
      `SELECT 1 FROM lead_runs
        WHERE finished_at IS NULL AND started_at > now() - ($1 || ' minutes')::interval LIMIT 1`,
      [String(STALE_MINUTES)],
    );
    if (busy.rowCount) return { skipped: "running" as const };
    if (slot) {
      const done = await db.query("SELECT 1 FROM lead_runs WHERE started_at >= $1 LIMIT 1", [slot]);
      if (done.rowCount) return { skipped: "done" as const };
    }
    const { rows } = await db.query("INSERT INTO lead_runs (trigger) VALUES ($1) RETURNING id", [
      trigger,
    ]);
    return { id: Number(rows[0].id) };
  });
}

export async function finishRun(
  id: number,
  r: { groups: number; scanned: number; fresh: number; kept: number; error: string | null },
) {
  await pool().query(
    `UPDATE lead_runs SET finished_at = now(), groups = $2, scanned = $3, fresh = $4, kept = $5, error = $6
      WHERE id = $1`,
    [id, r.groups, r.scanned, r.fresh, r.kept, r.error?.slice(0, 1000) ?? null],
  );
  // Dọn nhật ký cũ nhân tiện mỗi lượt; bảng nhỏ nên không đáng lập lịch riêng.
  await pool().query("DELETE FROM lead_runs WHERE started_at < now() - interval '60 days'");
  await pool().query("DELETE FROM lead_seen WHERE seen_at < now() - interval '120 days'");
}

export async function loadLeadConfig(): Promise<LeadConfig> {
  const settings = await loadLeadSettings();
  const [sources, runs, scan] = await Promise.all([listSources(), listRuns(), scanState(settings)]);
  return { settings, sources, runs, keys: leadKeys(), scan };
}

// ---------------------------------------------------------------------------
// Lead
// ---------------------------------------------------------------------------

function toLead(r: Row): Lead {
  return {
    id: Number(r.id),
    sourceId: int(r.source_id),
    groupName: String(r.group_name ?? ""),
    postUrl: String(r.post_url),
    author: String(r.author ?? ""),
    authorUrl: String(r.author_url ?? ""),
    content: String(r.content),
    summary: String(r.summary ?? ""),
    phones: (r.phones as string[]) ?? [],
    postedAt: iso(r.posted_at),
    createdAt: iso(r.created_at)!,
    status: isLeadStatus(r.status) ? r.status : "new",
    staffId: int(r.staff_id),
    note: String(r.note ?? ""),
  };
}

export type LeadFilter = {
  status?: string | null;
  /** "none" = chưa giao, "me" = của tôi, hoặc mã tài khoản */
  staff?: string | null;
  q?: string | null;
  page?: string | null;
};

export async function listLeads(user: SessionUser, f: LeadFilter): Promise<LeadPage> {
  const { scope } = leadAccess(user);
  const params: unknown[] = [];
  const arg = (v: unknown) => `$${params.push(v)}`;
  const where: string[] = [];
  if (scope === "own") where.push(`(l.staff_id = ${arg(user.id)} OR l.staff_id IS NULL)`);
  if (f.staff === "none") where.push("l.staff_id IS NULL");
  else if (f.staff === "me") where.push(`l.staff_id = ${arg(user.id)}`);
  else if (f.staff && /^\d{1,15}$/.test(f.staff) && scope === "all")
    where.push(`l.staff_id = ${arg(Number(f.staff))}`);
  const q = f.q?.trim().slice(0, 100);
  if (q) {
    const like = arg(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
    const parts = ["l.content", "l.summary", "l.author", "l.group_name", "l.note"].map(
      (c) => `${c} ILIKE ${like}`,
    );
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 3) parts.push(`array_to_string(l.phones, ' ') LIKE ${arg(`%${digits}%`)}`);
    where.push(`(${parts.join(" OR ")})`);
  }
  const base = where.length ? where.join(" AND ") : "true";

  const tally = await pool().query(
    `SELECT l.status, count(*) AS n,
            count(*) FILTER (WHERE l.staff_id IS NULL AND l.status = 'new') AS free
       FROM leads l WHERE ${base} GROUP BY l.status`,
    params,
  );
  const counts: Record<LeadStatus, number> = { new: 0, contacted: 0, won: 0, lost: 0 };
  let unassigned = 0;
  for (const r of tally.rows) {
    const st: unknown = r.status;
    if (isLeadStatus(st)) counts[st] = Number(r.n);
    unassigned += Number(r.free);
  }

  const status = isLeadStatus(f.status) ? f.status : null;
  const total = status ? counts[status] : Object.values(counts).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(total / LEADS_PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(f.page) || 1));
  const listParams = [...params];
  const statusSql = status ? ` AND l.status = $${listParams.push(status)}` : "";
  const { rows } = await pool().query(
    `SELECT l.* FROM leads l WHERE ${base}${statusSql}
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ${LEADS_PER_PAGE} OFFSET ${(page - 1) * LEADS_PER_PAGE}`,
    listParams,
  );
  return {
    leads: rows.map(toLead),
    total,
    page,
    pages,
    counts,
    unassigned,
    scope,
    scan: await scanState(),
  };
}

/**
 * Sửa trạng thái, ghi chú hoặc người phụ trách của một lead.
 * Nhân viên Bán hàng: chỉ sửa lead của mình; đụng vào lead chưa giao là nhận lead đó về mình;
 * không giao được cho người khác, nhưng trả lại lead của mình được (staffId: null).
 * `handedTo` là tài khoản vừa được người khác giao lead này (để báo cho họ); null nếu không đổi hoặc tự nhận.
 */
export async function updateLead(
  user: SessionUser,
  id: number,
  input: unknown,
): Promise<{ lead: Lead; handedTo: number | null }> {
  const { level, scope } = leadAccess(user);
  if (level !== "edit")
    throw new HttpError(403, "Bạn chỉ có quyền xem mục Lead.", { code: "forbidden" });
  const x = (input ?? {}) as Record<string, unknown>;
  return transaction(async (db) => {
    const row = (await db.query("SELECT * FROM leads WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!row) throw new HttpError(404, "Không tìm thấy lead này, có thể đã bị xoá.");
    const holder = int(row.staff_id);
    if (scope === "own" && holder !== null && holder !== user.id)
      throw new HttpError(403, "Lead này đã được giao cho người khác.", { code: "taken" });

    let staffId = holder;
    if (x.staffId !== undefined) {
      const next = x.staffId === null ? null : Number(x.staffId);
      if (next !== null && (!Number.isSafeInteger(next) || next <= 0))
        throw new HttpError(400, "Người phụ trách không hợp lệ.");
      if (scope === "own" && next !== null && next !== user.id)
        throw new HttpError(403, "Bạn chỉ nhận lead về cho mình, không giao cho người khác được.");
      if (next !== null && next !== holder) {
        const ok = await db.query("SELECT 1 FROM users WHERE id = $1 AND active", [next]);
        if (!ok.rowCount) throw new HttpError(422, "Tài khoản này không còn hoạt động.");
      }
      staffId = next;
    } else if (scope === "own" && holder === null) {
      staffId = user.id;
    }

    let status: LeadStatus = isLeadStatus(row.status) ? row.status : "new";
    if (x.status !== undefined) {
      if (!isLeadStatus(x.status)) throw new HttpError(400, "Trạng thái lead không hợp lệ.");
      status = x.status;
    }
    let note = String(row.note ?? "");
    if (x.note !== undefined) {
      if (typeof x.note !== "string") throw new HttpError(400, "Ghi chú phải là chữ.");
      note = x.note.trim().slice(0, 2000);
    }
    const { rows } = await db.query(
      `UPDATE leads SET status = $2, note = $3, staff_id = $4,
              assigned_at = CASE WHEN $4::bigint IS NOT DISTINCT FROM staff_id THEN assigned_at
                                 WHEN $4::bigint IS NULL THEN NULL ELSE now() END,
              updated_at = now()
        WHERE id = $1 RETURNING *`,
      [id, status, note, staffId],
    );
    const handedTo = staffId !== null && staffId !== holder && staffId !== user.id ? staffId : null;
    return { lead: toLead(rows[0]), handedTo };
  });
}

/** Xoá lead. Bài viết vẫn nằm trong danh sách đã đọc nên lượt quét sau không đưa lại. */
export async function deleteLead(id: number) {
  const { rowCount } = await pool().query("DELETE FROM leads WHERE id = $1", [id]);
  if (!rowCount) throw new HttpError(404, "Không tìm thấy lead này, có thể đã bị xoá.");
}

// ---------------------------------------------------------------------------
// Chia đều lead cho nhân viên Bán hàng
// ---------------------------------------------------------------------------

/**
 * Chia các lead (theo mã, cũ trước) cho nhân viên Bán hàng đang hoạt động: mỗi lead vào tay người
 * đang có ít lead nhận trong hôm nay nhất; bằng nhau thì tới người lâu chưa nhận nhất.
 * Trả về số lead đã chia, số người được chia và mã các lead đã chia.
 */
export async function distribute(db: Db, leadIds: number[], settings: LeadSettings) {
  const none = { assigned: 0, staff: 0, ids: [] as number[] };
  if (!leadIds.length) return none;
  const { rows } = await db.query(
    `SELECT u.id,
            (SELECT count(*) FROM leads l WHERE l.staff_id = u.id AND l.assigned_at >= $1) AS today,
            (SELECT max(l.assigned_at) FROM leads l WHERE l.staff_id = u.id) AS last
       FROM users u
      WHERE u.active AND u.role = 'sales' AND (cardinality($2::bigint[]) = 0 OR u.id = ANY($2::bigint[]))`,
    [vnDayStart(new Date()), settings.assignTo],
  );
  const staff = rows.map((r) => ({
    id: Number(r.id),
    today: Number(r.today),
    last: r.last ? new Date(r.last as string).getTime() : 0,
  }));
  if (!staff.length) return none;
  let tick = Date.now();
  for (const id of leadIds) {
    staff.sort((a, b) => a.today - b.today || a.last - b.last || a.id - b.id);
    const pick = staff[0];
    await db.query(
      "UPDATE leads SET staff_id = $2, assigned_at = now(), updated_at = now() WHERE id = $1",
      [id, pick.id],
    );
    pick.today += 1;
    pick.last = tick++;
  }
  return { assigned: leadIds.length, staff: staff.length, ids: leadIds };
}

/** Chia đều ngay các lead mới chưa giao cho ai. */
export async function assignUnassigned() {
  return transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lead:assign'))");
    const settings = await loadLeadSettings(db);
    const { rows } = await db.query(
      `SELECT id FROM leads WHERE staff_id IS NULL AND status = 'new'
        ORDER BY created_at, id FOR UPDATE`,
    );
    return distribute(
      db,
      rows.map((r) => Number(r.id)),
      settings,
    );
  });
}
