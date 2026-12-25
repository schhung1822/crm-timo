"use client";

import { exportFiles, type FileBackup } from "./files";
import { mediaIds } from "./media";
import { exportPhotos, type PhotoBackup } from "./photos";
import type { Data } from "./types";

/**
 * Tệp sao lưu tải về máy: cả sổ dạng JSON, kèm ảnh (phiếu, đơn, mã hàng, logo) và tệp tài liệu mà sổ dùng.
 * Khôi phục từ tệp này ở Cài đặt → Dữ liệu là có lại đúng sổ lúc tải.
 */

/**
 * Dựng tệp sao lưu của `data`. Ảnh và tệp đọc từng cái một từ máy chủ; đọc không được thì tệp vẫn có đủ sổ,
 * chỉ thiếu ảnh và tài liệu (`media` = false) để việc đang làm không bị kẹt lại vì một tấm ảnh.
 */
export async function backupFile(
  data: Data,
  onProgress?: (text: string) => void,
): Promise<{ blob: Blob; media: boolean }> {
  const ids = mediaIds(data);
  let photos: PhotoBackup[] = [];
  let files: FileBackup[] = [];
  let media = true;
  try {
    photos = await exportPhotos(ids.photos, (n, all) => onProgress?.(`Đang đọc ảnh ${n}/${all}…`));
    files = await exportFiles(ids.files, (n, all) => onProgress?.(`Đang đọc tài liệu ${n}/${all}…`));
  } catch {
    media = false;
    photos = [];
    files = [];
  }
  // Ghép từng mảnh thay vì dựng một chuỗi JSON duy nhất: sổ có vài trăm ảnh thì chuỗi đó quá lớn cho bộ nhớ.
  const list = (items: unknown[]) => items.flatMap((x, i) => [i ? "," : "", JSON.stringify(x)]);
  const parts = [
    JSON.stringify(data).slice(0, -1),
    ',"photos":[',
    ...list(photos),
    '],"files":[',
    ...list(files),
    "]}",
  ];
  return { blob: new Blob(parts, { type: "application/json" }), media };
}

/** Đưa một tệp vừa dựng về máy người dùng. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Thu hồi muộn một chút: có trình duyệt huỷ lượt tải nếu địa chỉ biến mất ngay.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "2026-12-25-1403": ngày giờ trên máy, để tên các tệp tải trong cùng một ngày không trùng nhau. */
export function fileStamp(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
}
