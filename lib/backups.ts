import { asJson, call, failure } from "./api";
import type { Data } from "./types";

/**
 * Bản sao lưu cả sổ giữ trên máy chủ (bảng `book_backups`). Thay cả sổ ở Cài đặt → Dữ liệu (xoá hết, nạp dữ
 * liệu mẫu, khôi phục bản khác) luôn đi qua đây trước: chủ xưởng nhập lại mật khẩu, máy chủ chụp sổ đang có,
 * rồi mới nhận lần lưu thay sổ. Tệp này dùng chung cho trình duyệt và máy chủ.
 */

/** Việc sắp làm lúc chụp sổ */
export type BackupReason = "wipe" | "sample" | "restore";

export const BACKUP_REASONS: BackupReason[] = ["wipe", "sample", "restore"];

export const REASON_LABEL: Record<BackupReason, string> = {
  wipe: "Trước khi xoá hết",
  sample: "Trước khi nạp dữ liệu mẫu",
  restore: "Trước khi khôi phục bản khác",
};

export type BackupCounts = {
  customers: number;
  suppliers: number;
  products: number;
  /** Cây vải còn trong kho */
  rolls: number;
  orders: number;
  slips: number;
};

export type BackupInfo = {
  id: number;
  /** Lúc chụp, ISO có giờ */
  at: string;
  reason: BackupReason;
  /** Tên hiển thị của người đã nhập mật khẩu */
  by: string;
  counts: BackupCounts;
};

export const countsOf = (d: Data): BackupCounts => ({
  customers: d.customers.length,
  suppliers: d.suppliers.length,
  products: d.products.length,
  rolls: d.rolls.filter((r) => r.slipId === null).length,
  orders: d.orders.length,
  slips: d.slips.length,
});

/** "12 khách, 9 mã vải, 120 cây trong kho, 18 đơn, 30 phiếu xuất" */
export const countsText = (c: BackupCounts) =>
  [
    `${c.customers} khách`,
    `${c.products} mã vải`,
    `${c.rolls} cây trong kho`,
    `${c.orders} đơn đặt hàng`,
    `${c.slips} phiếu xuất`,
  ].join(", ");

// ---------------------------------------------------------------------------
// Phía trình duyệt
// ---------------------------------------------------------------------------

/** `missing`: cơ sở dữ liệu chưa chạy migration thêm bảng bản sao lưu. */
export async function listBackups(): Promise<{ backups: BackupInfo[]; missing: boolean }> {
  return (await call("/api/backups")).json();
}

/**
 * Nhập lại mật khẩu và chụp sổ đang có trên máy chủ. Ném ApiError kèm câu báo nếu sai mật khẩu, bị khoá vì
 * sai nhiều lần, hoặc máy chủ chưa giữ được bản sao.
 */
export async function makeBackup(password: string, reason: BackupReason): Promise<BackupInfo> {
  // fetch trực tiếp: lỗi ở đây hiện ngay trong hộp nhập mật khẩu, không chuyển trang.
  const res = await fetch("/api/backups", {
    method: "POST",
    cache: "no-store",
    ...asJson({ password, reason }),
  });
  if (!res.ok) throw await failure(res);
  return (await res.json()).backup as BackupInfo;
}

/** Sổ của một bản sao lưu trên máy chủ. */
export async function readBackup(id: number): Promise<Data> {
  return (await (await call(`/api/backups/${id}`)).json()).data as Data;
}
