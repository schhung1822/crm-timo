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
/** Các vai trò được cấp quyền đọc; chủ xưởng luôn đọc được nên không nằm trong danh sách. */
export const GRANTABLE = ROLES.filter((r) => r !== "owner");

export const canRead = (doc: Doc, role: Role) =>
  role === "owner" || doc.shared || doc.roles.includes(role);

/** Ai đọc được tài liệu, viết thành chữ cho chủ xưởng xem. */
export const readers = (doc: Pick<Doc, "shared" | "roles">) =>
  doc.shared
    ? "Tài liệu chung"
    : doc.roles.length === 0
      ? "Chỉ chủ xưởng"
      : GRANTABLE.filter((r) => doc.roles.includes(r))
          .map((r) => ROLE_LABEL[r])
          .join(", ");

export function fileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function ownerOnly(d: Data) {
  if (d.role !== "owner") throw new Error("Chỉ chủ xưởng được thêm, sửa và xoá tài liệu.");
}

export type DocInput = Omit<Doc, "id" | "date" | "kind" | "body">;

/** Thêm các tệp đã tải lên kho tệp. */
export function addDocs(d: Data, inputs: DocInput[]) {
  ownerOnly(d);
  for (const input of inputs) {
    const name = input.name.trim();
    if (!name) throw new Error("Chưa nhập tên tài liệu.");
    d.docs.push({
      ...input,
      kind: "file",
      body: "",
      name,
      note: input.note.trim(),
      id: ++d.seq.id,
      date: today(),
    });
  }
}

/** Nội dung tài liệu soạn trên web dài nhất được lưu (ký tự HTML). */
export const MAX_BODY = 300_000;

export type TextDocInput = Pick<Doc, "name" | "note" | "shared" | "roles" | "body">;

function cleanText(input: TextDocInput) {
  const name = input.name.trim();
  if (!name) throw new Error("Chưa nhập tên tài liệu.");
  if (input.body.length > MAX_BODY)
    throw new Error("Tài liệu dài quá. Hãy tách thành vài tài liệu, hoặc tải lên dưới dạng tệp.");
  return { ...input, name, note: input.note.trim() };
}

/** Tạo một tài liệu soạn trên web. `body` là HTML đã lọc (xem components/app/rich-text.tsx). */
export function addTextDoc(d: Data, input: TextDocInput) {
  ownerOnly(d);
  const doc: Doc = {
    ...cleanText(input),
    kind: "text",
    id: ++d.seq.id,
    fileName: "",
    type: "text/html",
    size: input.body.length,
    fileId: "",
    date: today(),
  };
  d.docs.push(doc);
  return doc;
}

export function updateTextDoc(d: Data, id: number, input: TextDocInput) {
  ownerOnly(d);
  const doc = d.docs.find((x) => x.id === id && x.kind === "text");
  if (!doc) throw new Error("Không tìm thấy tài liệu.");
  Object.assign(doc, cleanText(input), {
    size: input.body.length,
    date: today(),
  });
  return doc;
}

export function updateDoc(
  d: Data,
  id: number,
  patch: Pick<Doc, "name" | "note" | "shared" | "roles">,
) {
  ownerOnly(d);
  const doc = d.docs.find((x) => x.id === id);
  if (!doc) throw new Error("Không tìm thấy tài liệu.");
  const name = patch.name.trim();
  if (!name) throw new Error("Chưa nhập tên tài liệu.");
  Object.assign(doc, {
    name,
    note: patch.note.trim(),
    shared: patch.shared,
    roles: patch.roles,
  });
}

export function deleteDoc(d: Data, id: number) {
  ownerOnly(d);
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
      shared: false,
      roles,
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
      // Chính sách mua hàng ai cũng cần đọc; hướng dẫn chốt đơn dành cho bán hàng.
      shared: t.key === "policy",
      roles: t.key === "policy" ? [] : ["sales"],
      date: today(),
    });
}
