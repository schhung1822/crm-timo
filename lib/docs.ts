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

export function fileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function ownerOnly(d: Data) {
  if (d.role !== "owner") throw new Error("Chỉ chủ xưởng được thêm, sửa và xoá tài liệu.");
}

export type DocInput = Omit<Doc, "id" | "date">;

export function addDocs(d: Data, inputs: DocInput[]) {
  ownerOnly(d);
  for (const input of inputs) {
    const name = input.name.trim();
    if (!name) throw new Error("Chưa nhập tên tài liệu.");
    d.docs.push({ ...input, name, note: input.note.trim(), id: ++d.seq.id, date: today() });
  }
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
  Object.assign(doc, { name, note: patch.note.trim(), shared: patch.shared, roles: patch.roles });
}

export function deleteDoc(d: Data, id: number) {
  ownerOnly(d);
  d.docs = d.docs.filter((x) => x.id !== id);
}

/** Vài tài liệu chữ để xem thử phân quyền. */
export function addSampleDocs(d: Data) {
  const add = (name: string, roles: Role[], lines: string[]) => {
    // Ký tự đầu (BOM) để mở bằng Notepad hay điện thoại vẫn ra đúng tiếng Việt.
    const text = `\uFEFF${[name, "(Tài liệu mẫu)", "", ...lines].join("\r\n")}`;
    const bytes = new TextEncoder().encode(text);
    d.docs.push({
      id: ++d.seq.id,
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
  add("Bảng giá sỉ", ["sales", "accountant"], [
    "Cotton 4 chiều: 135.000 đ/kg",
    "Thun lạnh: 98.000 đ/kg",
    "Cá sấu poly: 98.000 đ/kg",
  ]);
  add("Quy trình kiểm hàng về", ["warehouse"], [
    "1. Đếm số cây theo phiếu của nhà cung cấp.",
    "2. Cân từng cây và ghi số ký.",
    "3. Nhập kho trên CRM, ghi rõ lô và màu.",
  ]);
  add("Quy định công nợ khách sỉ", ["accountant"], [
    "Khách thanh toán trong 30 ngày kể từ ngày xuất hàng.",
    "Quá hạn thì tạm ngưng xuất thêm.",
  ]);
}
