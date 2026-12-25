import type { PoolClient } from "pg";
import { BACKUP_REASONS, countsOf, type BackupInfo, type BackupReason } from "../backups";
import { mediaIds } from "../media";
import type { Data } from "../types";
import type { Auth } from "./auth";
import { loadBook } from "./book";
import { HttpError, pool, transaction } from "./db";

/**
 * Bản sao lưu cả sổ giữ trên máy chủ (bảng `book_backups`, xem db/migrations/0016_book_backups.sql).
 *
 * - Chỉ được tạo sau khi chủ xưởng nhập đúng mật khẩu (app/api/backups/route.ts), ngay trước khi thay cả sổ.
 * - Lần lưu thay cả sổ chỉ được nhận khi phiên gửi nó vừa tạo bản chụp của đúng phiên bản sổ sắp bị thay
 *   (`hasGrant`), nên không có cách nào xoá sổ mà không để lại bản sao ở đây.
 * - Không có đường nào xoá từng bản: bản cũ chỉ tự dọn theo hạn dưới đây.
 * - Ảnh và tệp không chép vào bản sao lưu; bản sao lưu chỉ ghi mã, và ảnh, tệp còn được bản nào nhắc tới thì
 *   chưa bị xoá khỏi kho (xem `deleteBlobs` ở ./blobs.ts).
 */

/** Bản sao lưu được giữ ít nhất ngần này ngày, làm bao nhiêu lần xoá sổ liên tiếp cũng không đẩy được nó đi. */
const KEEP_DAYS = 30;
/** Quá hạn rồi vẫn giữ lại ngần này bản mới nhất. */
const KEEP_NEWEST = 5;
/** Nhập mật khẩu xong, được thay sổ trong ngần này phút. */
const GRANT_MINUTES = 15;

type Row = Record<string, unknown>;

const SUMMARY = "id, created_at, reason, user_name, counts";

const toInfo = (r: Row): BackupInfo => ({
  id: Number(r.id),
  at: (r.created_at as Date).toISOString(),
  reason: r.reason as BackupReason,
  by: r.user_name as string,
  counts: r.counts as BackupInfo["counts"],
});

/** Bảng chưa có: cơ sở dữ liệu chưa chạy migration 0016. */
const noTable = (e: unknown) => (e as { code?: string } | null)?.code === "42P01";

const notMigrated = () =>
  new HttpError(
    503,
    'Cơ sở dữ liệu chưa có chỗ giữ bản sao lưu nên chưa thay sổ được. Hãy chạy "npm run db:migrate" rồi làm lại.',
    { code: "migrate" },
  );

export function parseReason(x: unknown): BackupReason {
  if (!BACKUP_REASONS.includes(x as BackupReason))
    throw new HttpError(400, "Thiếu lý do sao lưu.");
  return x as BackupReason;
}

/**
 * Dọn bản quá hạn, rồi xoá ảnh và tệp mà chỉ các bản vừa dọn còn giữ: sổ đang dùng (`current`) và các bản
 * sao lưu còn lại không nhắc tới chúng nữa.
 */
async function prune(db: PoolClient, current: { photos: string[]; files: string[] }) {
  const old: Row[] = (
    await db.query(
      `DELETE FROM book_backups
        WHERE created_at < now() - ($1 || ' days')::interval
          AND id NOT IN (SELECT id FROM book_backups ORDER BY created_at DESC, id DESC LIMIT $2)
        RETURNING photo_ids, file_ids`,
      [String(KEEP_DAYS), KEEP_NEWEST],
    )
  ).rows;
  if (!old.length) return;
  const stores = [
    { table: "photos", col: "photo_ids", used: current.photos },
    { table: "files", col: "file_ids", used: current.files },
  ];
  for (const { table, col, used } of stores) {
    const freed = [...new Set(old.flatMap((r) => r[col] as string[]))];
    if (!freed.length) continue;
    await db.query(
      `DELETE FROM ${table}
        WHERE id = ANY($1::text[]) AND NOT (id = ANY($2::text[]))
          AND NOT EXISTS (SELECT 1 FROM book_backups b WHERE ${table}.id = ANY(b.${col}))`,
      [freed, used],
    );
  }
}

/**
 * Chụp sổ đang có vào bảng bản sao lưu, đứng tên người vừa nhập mật khẩu. Sổ chưa đổi từ bản chụp gần nhất
 * (cùng phiên bản) thì dùng lại dòng đó thay vì chép cả sổ thêm lần nữa.
 */
export async function createBackup(auth: Auth, reason: BackupReason): Promise<BackupInfo> {
  // Đọc với vai trò chủ xưởng để bản chụp có đủ mọi thứ: tài liệu, giá nhập, nhà cung cấp, đơn của mọi người.
  const { rev, data } = await loadBook({ id: auth.user.id, role: "owner" });
  if (!data) throw new HttpError(409, "Sổ chưa có dữ liệu nên không có gì để sao lưu.");
  const media = mediaIds(data);
  const who = [reason, auth.user.id, auth.user.displayName, auth.sessionId];
  try {
    return await transaction(async (db) => {
      const same = (
        await db.query("SELECT id FROM book_backups WHERE rev = $1 ORDER BY id DESC LIMIT 1 FOR UPDATE", [rev])
      ).rows[0];
      const made = same
        ? await db.query(
            `UPDATE book_backups
                SET reason = $1, user_id = $2, user_name = $3, session_id = $4, confirmed_at = now(), created_at = now()
              WHERE id = $5 RETURNING ${SUMMARY}`,
            [...who, same.id],
          )
        : await db.query(
            `INSERT INTO book_backups (reason, user_id, user_name, session_id, rev, counts, data, photo_ids, file_ids)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${SUMMARY}`,
            [...who, rev, JSON.stringify(countsOf(data)), JSON.stringify(data), media.photos, media.files],
          );
      await prune(db, media);
      return toInfo(made.rows[0]);
    });
  } catch (e) {
    throw noTable(e) ? notMigrated() : e;
  }
}

/**
 * Phiên này vừa nhập mật khẩu và đã có bản chụp của đúng phiên bản `rev` của sổ hay chưa. Lần lưu thay cả sổ
 * (xem `replacesBook` ở ./book.ts) dựa trên phiên bản nào thì phải có bản chụp của phiên bản đó.
 */
export async function hasGrant(sessionId: string, rev: number): Promise<boolean> {
  try {
    const found = await pool().query(
      `SELECT 1 FROM book_backups
        WHERE session_id = $1 AND rev = $2 AND confirmed_at > now() - ($3 || ' minutes')::interval
        LIMIT 1`,
      [sessionId, rev, String(GRANT_MINUTES)],
    );
    return !!found.rowCount;
  } catch (e) {
    if (noTable(e)) return false;
    throw e;
  }
}

/** Các bản sao lưu đang giữ, mới nhất trước. `missing`: chưa chạy migration thêm bảng. */
export async function listBackups(): Promise<{ backups: BackupInfo[]; missing: boolean }> {
  try {
    const { rows } = await pool().query(
      `SELECT ${SUMMARY} FROM book_backups ORDER BY created_at DESC, id DESC LIMIT 100`,
    );
    return { backups: rows.map(toInfo), missing: false };
  } catch (e) {
    if (noTable(e)) return { backups: [], missing: true };
    throw e;
  }
}

export async function readBackup(id: number): Promise<{ backup: BackupInfo; data: Data }> {
  const none = () => new HttpError(404, "Không còn bản sao lưu này, có thể đã quá hạn giữ.");
  if (!Number.isSafeInteger(id) || id <= 0) throw none();
  try {
    const row = (await pool().query(`SELECT ${SUMMARY}, data FROM book_backups WHERE id = $1`, [id])).rows[0];
    if (!row) throw none();
    return { backup: toInfo(row), data: row.data as Data };
  } catch (e) {
    throw noTable(e) ? none() : e;
  }
}
