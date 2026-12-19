"use client";

/**
 * Kho ảnh phiếu và ảnh mã hàng trong IndexedDB. localStorage chỉ chứa được vài MB nên sổ chỉ giữ mã ảnh,
 * còn ảnh đã thu nhỏ nằm ở đây.
 */
export type Picture = { full: Blob; thumb: Blob };
type Stored = Picture & { id: string };
export type PhotoBackup = { id: string; full: string; thumb: string };

let db: Promise<IDBDatabase> | null = null;

function open() {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("crm-timo-photos", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("photos", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    db = null;
    throw e;
  });
  return db;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void) {
  const tx = (await open()).transaction("photos", mode);
  return new Promise<T | undefined>((resolve, reject) => {
    const req = fn(tx.objectStore("photos"));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

async function shrink(image: ImageBitmap, max: number, quality: number) {
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", quality),
  );
}

/** Thu nhỏ ảnh chụp: bản xem đủ nét để đọc chữ viết tay, và bản nhỏ cho thẻ. */
export async function preparePhoto(file: Blob): Promise<Picture> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return { full: await shrink(image, 1800, 0.82), thumb: await shrink(image, 640, 0.75) };
  } finally {
    image.close();
  }
}

export async function savePhotos(pictures: Picture[]) {
  if (!pictures.length) return [];
  // Xin trình duyệt đừng tự dọn ảnh khi máy gần đầy.
  void navigator.storage?.persist?.().catch(() => {});
  const items = pictures.map((p, i) => ({
    ...p,
    id: `${Date.now().toString(36)}${i}-${Math.random().toString(36).slice(2, 10)}`,
  }));
  await run("readwrite", (s) => items.forEach((x) => s.put(x)));
  return items.map((x) => x.id);
}

const urls = new Map<string, string>();

export async function photoUrl(id: string, size: keyof Picture) {
  if (id.startsWith("data:")) return id;
  const key = `${size}:${id}`;
  if (!urls.has(key)) {
    const found = await run<Stored | undefined>("readonly", (s) => s.get(id));
    if (!found) return null;
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(found[size]));
  }
  return urls.get(key)!;
}

export async function deletePhotos(ids: string[]) {
  if (!ids.length) return;
  await run("readwrite", (s) => ids.forEach((id) => s.delete(id)));
  for (const id of ids)
    for (const key of [`full:${id}`, `thumb:${id}`]) {
      const url = urls.get(key);
      if (url) URL.revokeObjectURL(url);
      urls.delete(key);
    }
}

/** Xoá mọi ảnh không còn đơn hay mã hàng nào dùng, sau khi thay cả sổ. */
export async function keepOnlyPhotos(ids: string[]) {
  const keep = new Set(ids);
  const all = (await run("readonly", (s) => s.getAllKeys())) ?? [];
  await deletePhotos(all.map(String).filter((id) => !keep.has(id)));
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function exportPhotos(): Promise<PhotoBackup[]> {
  const all = (await run<Stored[]>("readonly", (s) => s.getAll())) ?? [];
  return Promise.all(
    all.map(async (p) => ({
      id: p.id,
      full: await toDataUrl(p.full),
      thumb: await toDataUrl(p.thumb),
    })),
  );
}

export async function importPhotos(list: unknown) {
  if (!Array.isArray(list)) return;
  const toBlob = async (url: string) => (await fetch(url)).blob();
  const items: Stored[] = [];
  for (const p of list as PhotoBackup[]) {
    if (typeof p?.id !== "string") continue;
    if (![p.full, p.thumb].every((u) => typeof u === "string" && u.startsWith("data:image/jpeg")))
      continue;
    items.push({ id: p.id, full: await toBlob(p.full), thumb: await toBlob(p.thumb) });
  }
  if (items.length) await run("readwrite", (s) => items.forEach((x) => s.put(x)));
}
