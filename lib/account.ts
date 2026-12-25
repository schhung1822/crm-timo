import type { Permissions } from "./permissions";
import type { Role } from "./types";

/** Dùng chung cho máy chủ và trình duyệt: hình dạng dữ liệu tài khoản và vài quy tắc nhập liệu. */

/** Người đang đăng nhập, như máy chủ trả về. */
export type SessionUser = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  mustChangePassword: boolean;
  /** Mức quyền theo từng mục; chủ xưởng luôn "edit" hết */
  permissions: Permissions;
  /** Chỉ thấy và chỉ sửa được đơn đặt hàng mình phụ trách (nhân viên Bán hàng, khi chủ xưởng bật ở Cài đặt) */
  ownOrdersOnly: boolean;
};

/** Quy tắc xem dữ liệu chủ xưởng bật ở Cài đặt. */
export type AccessRules = {
  /** Nhân viên Bán hàng chỉ thấy đơn đặt hàng mình phụ trách */
  salesOwnOrders: boolean;
};

/** Tên một tài khoản, để hiện người phụ trách đơn và chọn người nhắc tới trong nhật ký đơn. */
export type StaffMember = {
  id: number;
  displayName: string;
  role: Role;
  active: boolean;
  /** Được vào mục Đặt hàng */
  seesOrders: boolean;
  /** Được vào mục Tài liệu, tức là chia sẻ tài liệu cho người này thì họ mở được */
  seesDocs: boolean;
  /** Chỉ thấy đơn mình phụ trách (nhân viên Bán hàng, khi chủ xưởng bật quy tắc này) */
  ownOrdersOnly: boolean;
};

/** Một dòng trong danh sách tài khoản của quản trị viên. */
export type UserRow = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Số thiết bị đang đăng nhập */
  sessions: number;
};

/** Tên cookie phiên; proxy chỉ cần biết tên để xem có cookie hay không. */
export const SESSION_COOKIE = "timo_session";
export const LOGIN_PATH = "/dang-nhap";
export const CHANGE_PASSWORD_PATH = "/doi-mat-khau";

/**
 * Địa chỉ quay lại sau khi đăng nhập, lấy từ `?next=`. Chỉ nhận đường dẫn nội bộ,
 * nếu không đăng nhập xong có thể bị đưa sang trang lạ.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  if (/^\/(dang-nhap|doi-mat-khau|api)(\/|\?|#|$)/.test(next)) return "/";
  return next;
}

/** `path` kèm `?next=` để quay lại trang đang định vào (bỏ qua nếu là trang chủ). */
export const withNext = (path: string, next: string) =>
  next === "/" ? path : `${path}?next=${encodeURIComponent(next)}`;

export const PASSWORD_MIN_LENGTH = 8;

/** Mật khẩu tạm ngẫu nhiên dễ đọc (bỏ ký tự dễ nhầm như 0/O, 1/l/I) để quản trị viên đọc hoặc gửi cho nhân viên. */
export function randomPassword(length = 10): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  // Chỉ nhận byte nhỏ hơn bội số lớn nhất của độ dài bảng ký tự để các ký tự có xác suất như nhau.
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < limit && out.length < length) out += alphabet[byte % alphabet.length];
    }
  }
  return out;
}
