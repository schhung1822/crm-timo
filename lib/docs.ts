import { DOC_TEMPLATES } from "./doc-templates";
import { today } from "./format";
import type { Data, Doc, Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Chủ xưởng",
  accountant: "Kế toán",
  warehouse: "Thủ kho",
  sales: "Bán hàng",
};
export const ROLES = Object.keys(ROLE_LABEL) as Role[];
/** Các vai trò cấp quyền được; chủ xưởng luôn toàn quyền nên không nằm trong danh sách. */
export const GRANTABLE = ROLES.filter((r) => r !== "owner");

// ---------------------------------------------------------------------------
// Quyền trên từng tài liệu
// ---------------------------------------------------------------------------

/**
 * Mỗi tài liệu có ba mức, dùng chung cho trình duyệt và máy chủ (máy chủ kiểm lại mỗi lần lưu và mỗi lần đọc):
 *   - toàn quyền (sửa, đổi quyền, xoá): chủ xưởng với mọi tài liệu, người tạo với tài liệu của mình;
 *   - sửa nội dung: vai trò trong `editRoles`, tài khoản trong `editors`;
 *   - xem: tài liệu chung, vai trò trong `roles`, tài khoản trong `viewers`.
 */

/** Người đang dùng: mã tài khoản và vai trò. */
export type Reader = { id: number; role: Role };

/** Phần phân quyền của một tài liệu. */
export type Access = Pick<Doc, "shared" | "roles" | "viewers" | "editRoles" | "editors">;
export const PRIVATE: Access = { shared: false, roles: [], viewers: [], editRoles: [], editors: [] };
export const accessOf = (doc: Access): Access => ({
  shared: doc.shared,
  roles: doc.roles,
  viewers: doc.viewers,
  editRoles: doc.editRoles,
  editors: doc.editors,
});

export const canManage = (doc: Pick<Doc, "authorId">, me: Reader) =>
  me.role === "owner" || (doc.authorId !== null && doc.authorId === me.id);

export const canEdit = (doc: Pick<Doc, "authorId" | "editRoles" | "editors">, me: Reader) =>
  canManage(doc, me) || doc.editRoles.includes(me.role) || doc.editors.includes(me.id);

export const canRead = (doc: Pick<Doc, "authorId"> & Access, me: Reader) =>
  canEdit(doc, me) || doc.shared || doc.roles.includes(me.role) || doc.viewers.includes(me.id);

/** Mức quyền cấp cho một vai trò hay một người, như hộp phân quyền hiện. */
export type Grant = "none" | "view" | "edit";
export const GRANT_LABEL: Record<Grant, string> = { none: "Không", view: "Xem", edit: "Sửa" };

export const roleGrant = (a: Access, role: Role): Grant =>
  a.editRoles.includes(role) ? "edit" : a.shared || a.roles.includes(role) ? "view" : "none";

export const userGrant = (a: Access, id: number): Grant =>
  a.editors.includes(id) ? "edit" : a.viewers.includes(id) ? "view" : "none";

const put = <T>(list: T[], item: T, on: boolean) =>
  on ? (list.includes(item) ? list : [...list, item]) : list.filter((x) => x !== item);

export const withRoleGrant = (a: Access, role: Role, grant: Grant): Access => ({
  ...a,
  roles: put(a.roles, role, grant === "view"),
  editRoles: put(a.editRoles, role, grant === "edit"),
});

export const withUserGrant = (a: Access, id: number, grant: Grant): Access => ({
  ...a,
  viewers: put(a.viewers, id, grant === "view"),
  editors: put(a.editors, id, grant === "edit"),
});

/** Những người được cấp quyền riêng (xem hoặc sửa), theo thứ tự đã thêm. */
export const grantedPeople = (a: Access) => [...new Set([...a.editors, ...a.viewers])];

/** Bỏ phần thừa trước khi lưu: vai trò lạ, mục trùng, người tạo (vốn đã toàn quyền). */
function cleanAccess(a: Access, authorId: number | null): Access {
  const roles = (list: Role[]) => GRANTABLE.filter((r) => list.includes(r));
  const people = (list: number[]) => [
    ...new Set(list.filter((id) => Number.isInteger(id) && id > 0 && id !== authorId)),
  ];
  const editRoles = roles(a.editRoles);
  const editors = people(a.editors);
  return {
    shared: !!a.shared,
    roles: roles(a.roles).filter((r) => !editRoles.includes(r)),
    viewers: people(a.viewers).filter((id) => !editors.includes(id)),
    editRoles,
    editors,
  };
}

/** Ai xem và sửa được, viết thành chữ. `nameOf` đổi mã tài khoản thành tên; không có thì chỉ ghi số người. */
export function accessSummary(a: Access, nameOf?: (id: number) => string) {
  const people = (ids: number[]) =>
    nameOf ? ids.map(nameOf) : ids.length ? [`${ids.length} người`] : [];
  const labels = (list: Role[]) =>
    GRANTABLE.filter((r) => list.includes(r)).map((r) => ROLE_LABEL[r]);
  const editing = [...labels(a.editRoles), ...people(a.editors)];
  const viewing = [
    ...labels(a.roles.filter((r) => !a.editRoles.includes(r))),
    ...people(a.viewers.filter((id) => !a.editors.includes(id))),
  ];
  const out: string[] = [];
  if (a.shared) out.push("Ai cũng xem được");
  else if (viewing.length) out.push(`Xem: ${viewing.join(", ")}`);
  if (editing.length) out.push(`Sửa: ${editing.join(", ")}`);
  return out.length ? out.join(". ") : "Chỉ người tạo và chủ xưởng";
}

// ---------------------------------------------------------------------------
// Ảnh chèn trong tài liệu soạn trên web
// ---------------------------------------------------------------------------

const PHOTO_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Đường dẫn của một ảnh trong kho ảnh, tính từ gốc trang: chỉ ảnh như vậy mới được nằm trong tài liệu. */
export const DOC_IMAGE_PATH = new RegExp(`^/api/photos/(${PHOTO_ID})$`);
export const docImageSrc = (id: string) => `/api/photos/${id}?size=full`;

/** Mã các ảnh mà nội dung tài liệu đang chèn (theo kho ảnh của máy chủ), không lặp. */
export function docImageIds(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(new RegExp(`/api/photos/(${PHOTO_ID})`, "g"))) out.add(m[1]);
  return [...out];
}

// ---------------------------------------------------------------------------
// Thêm, sửa, xoá
// ---------------------------------------------------------------------------

export function fileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const NOT_FOUND = "Không tìm thấy tài liệu.";
const NO_EDIT = "Bạn chưa được cấp quyền sửa tài liệu này.";
const NO_MANAGE = "Chỉ người tạo tài liệu và chủ xưởng được đổi quyền hoặc xoá tài liệu này.";

export type DocInput = Omit<Doc, "id" | "date" | "kind" | "body" | "authorId">;

/** Thêm các tệp đã tải lên kho tệp; người thêm là người tạo. */
export function addDocs(d: Data, me: Reader, inputs: DocInput[]) {
  for (const input of inputs) {
    const name = input.name.trim();
    if (!name) throw new Error("Chưa nhập tên tài liệu.");
    d.docs.push({
      ...input,
      ...cleanAccess(input, me.id),
      kind: "file",
      body: "",
      name,
      note: input.note.trim(),
      authorId: me.id,
      id: ++d.seq.id,
      date: today(),
    });
  }
}

/** Nội dung tài liệu soạn trên web dài nhất được lưu (ký tự HTML). */
export const MAX_BODY = 300_000;

export type TextDocInput = Pick<Doc, "name" | "note" | "body"> & Access;

function cleanText({ name, note, body }: Pick<Doc, "name" | "note" | "body">) {
  if (!name.trim()) throw new Error("Chưa nhập tên tài liệu.");
  if (body.length > MAX_BODY)
    throw new Error("Tài liệu dài quá. Hãy tách thành vài tài liệu, hoặc tải lên dưới dạng tệp.");
  return { name: name.trim(), note: note.trim(), body };
}

/** Tạo một tài liệu soạn trên web. `body` là HTML đã lọc (xem components/app/rich-text.tsx). */
export function addTextDoc(d: Data, me: Reader, input: TextDocInput) {
  const doc: Doc = {
    ...cleanText(input),
    ...cleanAccess(input, me.id),
    kind: "text",
    id: ++d.seq.id,
    fileName: "",
    type: "text/html",
    size: input.body.length,
    fileId: "",
    authorId: me.id,
    date: today(),
  };
  d.docs.push(doc);
  return doc;
}

/** Sửa tên, ghi chú, nội dung; phần phân quyền chỉ đổi khi người sửa có toàn quyền với tài liệu. */
export function updateTextDoc(d: Data, me: Reader, id: number, input: TextDocInput) {
  const doc = d.docs.find((x) => x.id === id && x.kind === "text");
  if (!doc) throw new Error(NOT_FOUND);
  if (!canEdit(doc, me)) throw new Error(NO_EDIT);
  Object.assign(doc, cleanText(input), { size: input.body.length, date: today() });
  if (canManage(doc, me)) Object.assign(doc, cleanAccess(input, doc.authorId));
  return doc;
}

export function updateDoc(
  d: Data,
  me: Reader,
  id: number,
  patch: Pick<Doc, "name" | "note"> & Access,
) {
  const doc = d.docs.find((x) => x.id === id);
  if (!doc) throw new Error(NOT_FOUND);
  if (!canEdit(doc, me)) throw new Error(NO_EDIT);
  const name = patch.name.trim();
  if (!name) throw new Error("Chưa nhập tên tài liệu.");
  Object.assign(doc, { name, note: patch.note.trim() });
  if (canManage(doc, me)) Object.assign(doc, cleanAccess(patch, doc.authorId));
}

export function deleteDoc(d: Data, me: Reader, id: number) {
  const doc = d.docs.find((x) => x.id === id);
  if (!doc) return;
  if (!canManage(doc, me)) throw new Error(NO_MANAGE);
  d.docs = d.docs.filter((x) => x.id !== id);
}

/** Vài tài liệu mẫu: tệp chữ để xem thử phân quyền, và hai tài liệu soạn trên web từ mẫu có sẵn. */
export function addSampleDocs(d: Data) {
  const add = (name: string, roles: Role[], lines: string[]) => {
    // Ký tự đầu (BOM) để mở bằng Notepad hay điện thoại vẫn ra đúng tiếng Việt.
    const text = `\uFEFF${[name, "(Tài liệu mẫu)", "", ...lines].join("\r\n")}`;
    const bytes = new TextEncoder().encode(text);
    d.docs.push({
      id: ++d.seq.id,
      kind: "file",
      body: "",
      name,
      note: "",
      fileName: `${name}.txt`,
      type: "text/plain",
      size: bytes.length,
      fileId: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
      ...PRIVATE,
      roles,
      authorId: null,
      date: today(),
    });
  };
  add(
    "Bảng giá sỉ",
    ["sales", "accountant"],
    ["Cotton 4 chiều: 135.000 đ/kg", "Thun lạnh: 98.000 đ/kg", "Cá sấu poly: 98.000 đ/kg"],
  );
  add(
    "Quy trình kiểm hàng về",
    ["warehouse"],
    [
      "1. Đếm số cây theo phiếu của nhà cung cấp.",
      "2. Cân từng cây và ghi số ký.",
      "3. Nhập kho trên CRM, ghi rõ lô và màu.",
    ],
  );
  add(
    "Quy định công nợ khách sỉ",
    ["accountant"],
    ["Khách thanh toán trong 30 ngày kể từ ngày xuất hàng.", "Quá hạn thì tạm ngưng xuất thêm."],
  );
  for (const t of DOC_TEMPLATES.filter((t) => t.key !== "blank"))
    d.docs.push({
      id: ++d.seq.id,
      kind: "text",
      name: t.name,
      note: "",
      body: t.body,
      fileName: "",
      type: "text/html",
      size: t.body.length,
      fileId: "",
      ...PRIVATE,
      // Chính sách mua hàng ai cũng cần đọc; hướng dẫn chốt đơn dành cho bán hàng.
      shared: t.key === "policy",
      roles: t.key === "policy" ? [] : ["sales"],
      authorId: null,
      date: today(),
    });
}
