"use client";

/**
 * Kho tệp tài liệu trong IndexedDB; sổ chỉ giữ mã tệp. Mã bắt đầu bằng `data:` là tệp mẫu
 * nằm ngay trong sổ.
 */
type Stored = { id: string; blob: Blob };
export type FileBackup = { id: string; data: string };

export const MAX_FILE = 25 * 1024 * 1024;

let db: Promise<IDBDatabase> | null = null;

function open() {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("crm-timo-files", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    db = null;
    throw e;
  });
  return db;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void) {
  const tx = (await open()).transaction("files", mode);
  return new Promise<T | undefined>((resolve, reject) => {
    const req = fn(tx.objectStore("files"));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export async function saveFiles(files: Blob[]) {
  // Xin trình duyệt đừng tự dọn tệp khi máy gần đầy.
  void navigator.storage?.persist?.().catch(() => {});
  const items = files.map((blob, i) => ({
    blob,
    id: `${Date.now().toString(36)}${i}-${Math.random().toString(36).slice(2, 10)}`,
  }));
  await run("readwrite", (s) => items.forEach((x) => s.put(x)));
  return items.map((x) => x.id);
}

export async function readFile(id: string) {
  if (id.startsWith("data:")) return (await fetch(id)).blob();
  const found = await run<Stored | undefined>("readonly", (s) => s.get(id));
  return found?.blob ?? null;
}

export async function deleteFiles(ids: string[]) {
  if (ids.length) await run("readwrite", (s) => ids.forEach((id) => s.delete(id)));
}

/** Xoá mọi tệp không còn tài liệu nào dùng, sau khi thay cả sổ. */
export async function keepOnlyFiles(ids: string[]) {
  const keep = new Set(ids);
  const all = (await run("readonly", (s) => s.getAllKeys())) ?? [];
  await deleteFiles(all.map(String).filter((id) => !keep.has(id)));
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function exportFiles(): Promise<FileBackup[]> {
  const all = (await run<Stored[]>("readonly", (s) => s.getAll())) ?? [];
  return Promise.all(all.map(async (f) => ({ id: f.id, data: await toDataUrl(f.blob) })));
}

export async function importFiles(list: unknown) {
  if (!Array.isArray(list)) return;
  const items: Stored[] = [];
  for (const f of list as FileBackup[]) {
    if (typeof f?.id !== "string" || typeof f.data !== "string" || !f.data.startsWith("data:"))
      continue;
    items.push({ id: f.id, blob: await (await fetch(f.data)).blob() });
  }
  if (items.length) await run("readwrite", (s) => items.forEach((x) => s.put(x)));
}
