import type { SessionUser } from "../account";
import { canEdit, canManage, GRANTABLE, type Access, type Reader } from "../docs";
import type { Change } from "../sync";
import type { Doc } from "../types";
import { docAccessReady } from "./book";
import { pool } from "./db";

/**
 * Quyền trên từng tài liệu, kiểm ở máy chủ. Quy tắc nằm ở lib/docs.ts (dùng chung với trình duyệt); ở đây đối
 * chiếu mỗi lần lưu và mỗi lần đọc tệp với tài liệu đang có trong cơ sở dữ liệu, nên sửa giao diện hay gọi thẳng
 * API cũng không vượt được quyền. Chủ xưởng toàn quyền với mọi tài liệu nên không qua các kiểm tra này.
 */

type Saved = Pick<Doc, "id" | "kind" | "fileId" | "fileName" | "type" | "authorId"> & Access;

const NOT_MIGRATED =
  'Cơ sở dữ liệu chưa được cập nhật nên nhân viên chưa tạo và sửa được tài liệu. Hãy nhờ chủ xưởng chạy "npm run db:migrate".';

async function savedDocs(ids: number[]): Promise<Map<number, Saved>> {
  if (!ids.length) return new Map();
  const { rows } = await pool().query(
    `SELECT id, kind, file_id AS "fileId", file_name AS "fileName", type, shared, roles,
            author_id AS "authorId", viewers, edit_roles AS "editRoles", editors
       FROM docs WHERE id = ANY($1::int[])`,
    [ids],
  );
  return new Map(
    rows.map((r) => [
      Number(r.id),
      {
        ...r,
        id: Number(r.id),
        authorId: r.authorId === null ? null : Number(r.authorId),
        roles: r.roles ?? [],
        viewers: (r.viewers ?? []).map(Number),
        editRoles: r.editRoles ?? [],
        editors: (r.editors ?? []).map(Number),
      } as Saved,
    ]),
  );
}

const isIds = (x: unknown): x is number[] =>
  Array.isArray(x) && x.every((n) => Number.isInteger(n) && n > 0);
const isRoles = (x: unknown) =>
  Array.isArray(x) && x.every((r) => (GRANTABLE as string[]).includes(r));
const sameSet = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

const sameAccess = (a: Access, b: Access) =>
  a.shared === b.shared &&
  sameSet(a.roles, b.roles) &&
  sameSet(a.viewers, b.viewers) &&
  sameSet(a.editRoles, b.editRoles) &&
  sameSet(a.editors, b.editors);

/**
 * Người không phải chủ xưởng lưu thay đổi ở bảng tài liệu: tài liệu mới phải đứng tên mình; tài liệu đã có thì
 * phải được sửa nó, và chỉ người tạo mới đổi được quyền hay xoá. Trả về câu báo lỗi, hoặc null nếu được.
 */
export async function foreignDocChange(
  user: SessionUser,
  change: Change | undefined,
): Promise<string | null> {
  if (user.role === "owner" || !change || (!change.upsert.length && !change.remove.length))
    return null;
  if (user.permissions.docs === "none") return "Tài khoản của bạn chưa được vào mục Tài liệu.";
  if (!(await docAccessReady())) return NOT_MIGRATED;
  const me: Reader = { id: user.id, role: user.role };
  const upserts = change.upsert as (Partial<Doc> & { id: number })[];
  const old = await savedDocs([...upserts.map((d) => d.id), ...change.remove]);

  for (const id of change.remove) {
    const was = old.get(id);
    if (was && !canManage(was, me))
      return "Chỉ người tạo tài liệu và chủ xưởng được xoá tài liệu này.";
  }
  for (const doc of upserts) {
    if (
      typeof doc.shared !== "boolean" ||
      !isRoles(doc.roles) ||
      !isRoles(doc.editRoles) ||
      !isIds(doc.viewers) ||
      !isIds(doc.editors)
    )
      return "Phần phân quyền của tài liệu gửi lên không hợp lệ. Hãy tải lại trang rồi thử lại.";
    const was = old.get(doc.id);
    if (!was) {
      if (doc.authorId !== user.id) return "Tài liệu mới phải đứng tên chính người tạo.";
      continue;
    }
    if (!canEdit(was, me)) return "Bạn chưa được cấp quyền sửa tài liệu này.";
    if (
      doc.kind !== was.kind ||
      doc.fileId !== was.fileId ||
      doc.fileName !== was.fileName ||
      doc.type !== was.type
    )
      return "Không đổi được tệp của một tài liệu đã có. Hãy tải tệp mới lên thành tài liệu khác.";
    if (doc.authorId !== was.authorId) return "Không đổi được người tạo của tài liệu.";
    if (!canManage(was, me) && !sameAccess(doc as Access, was))
      return "Chỉ người tạo tài liệu và chủ xưởng được đổi quyền của tài liệu này.";
  }
  return null;
}

/** Người này có đọc được tệp `fileId` không: tệp phải thuộc một tài liệu mà họ được xem. */
export async function canReadFile(user: SessionUser, fileId: string): Promise<boolean> {
  if (user.role === "owner") return true;
  if (user.permissions.docs === "none") return false;
  const found = (await docAccessReady())
    ? await pool().query(
        `SELECT 1 FROM docs
          WHERE file_id = $1
            AND (shared OR $2 = ANY(roles) OR $2 = ANY(edit_roles)
                 OR author_id = $3 OR $3 = ANY(viewers) OR $3 = ANY(editors))
          LIMIT 1`,
        [fileId, user.role, user.id],
      )
    : await pool().query(
        "SELECT 1 FROM docs WHERE file_id = $1 AND (shared OR $2 = ANY(roles)) LIMIT 1",
        [fileId, user.role],
      );
  return !!found.rowCount;
}

/**
 * Trong các tệp `ids`, những tệp người này không được xoá: tệp đang thuộc tài liệu của người khác. Tệp chưa gắn
 * với tài liệu nào (vừa tải lên mà chưa lưu được) và tệp của tài liệu mình tạo thì xoá được.
 */
export async function filesOfOthers(user: SessionUser, ids: string[]): Promise<string[]> {
  if (user.role === "owner" || !ids.length) return [];
  const { rows } = (await docAccessReady())
    ? await pool().query(
        `SELECT DISTINCT file_id FROM docs
          WHERE file_id = ANY($1::text[]) AND author_id IS DISTINCT FROM $2`,
        [ids, user.id],
      )
    : await pool().query("SELECT DISTINCT file_id FROM docs WHERE file_id = ANY($1::text[])", [ids]);
  return rows.map((r) => r.file_id as string);
}

/** Trong các ảnh `ids`, những ảnh còn được một tài liệu soạn trên web chèn: chưa xoá được. */
export async function photosInDocs(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { rows } = await pool().query(
    `SELECT p.id FROM unnest($1::text[]) AS p(id)
      WHERE length(p.id) >= 8
        AND EXISTS (SELECT 1 FROM docs d WHERE d.kind = 'text' AND position(p.id in d.body) > 0)`,
    [ids],
  );
  return rows.map((r) => r.id as string);
}
