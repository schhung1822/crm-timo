"use client";

import { type FileBackup, importFiles } from "./files";
import { importPhotos, type PhotoBackup } from "./photos";

/**
 * Trước khi có cơ sở dữ liệu, sổ nằm trong localStorage còn ảnh và tệp nằm trong IndexedDB của
 * trình duyệt. Lần đầu mở khi máy chủ chưa có sổ, ta chuyển hết chúng lên máy chủ.
 */

const KEY = "thoi-kho-v1";

/** Nội dung sổ cũ trong trình duyệt này, nếu có. */
export function readLegacy(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Đã chuyển xong: giữ bản gốc dưới tên khác để không mất, và để lần sau không chuyển lại. */
export function retireLegacy(raw: string) {
  try {
    localStorage.setItem(`${KEY}-da-chuyen`, raw);
    localStorage.removeItem(KEY);
  } catch {
    // Không ghi được tên mới thì giữ nguyên khoá cũ; lần sau sổ trên máy chủ đã có nên không chuyển nữa.
  }
}

async function readAll<T>(name: string, store: string): Promise<T[]> {
  // Mở một kho chưa từng có sẽ vô tình tạo nó ra, nên hỏi danh sách trước.
  const known = (await indexedDB.databases?.().catch(() => [])) ?? [];
  if (!known.some((d) => d.name === name)) return [];
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    if (!db.objectStoreNames.contains(store)) return [];
    return await new Promise<T[]>((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result as T[]);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Đưa ảnh và tệp trong IndexedDB cũ lên máy chủ, giữ nguyên mã để sổ vẫn trỏ đúng. Bản cũ được giữ lại. */
export async function uploadLegacyMedia() {
  const photos = await readAll<{ id: string; full: Blob; thumb: Blob }>("crm-timo-photos", "photos");
  const files = await readAll<{ id: string; blob: Blob }>("crm-timo-files", "files");
  const photoBackups: PhotoBackup[] = [];
  for (const p of photos)
    photoBackups.push({ id: p.id, full: await toDataUrl(p.full), thumb: await toDataUrl(p.thumb) });
  const fileBackups: FileBackup[] = [];
  for (const f of files) fileBackups.push({ id: f.id, data: await toDataUrl(f.blob) });
  await importPhotos(photoBackups);
  await importFiles(fileBackups);
}
