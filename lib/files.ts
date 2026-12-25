"use client";

import { asDataUrl, asJson, batches, blobOrNull, call, failure, pooled } from "./api";

export { MAX_FILE } from "./api";

/**
 * Tệp tài liệu: nội dung nằm trong cơ sở dữ liệu của máy chủ; sổ chỉ giữ mã tệp. Mã bắt đầu bằng
 * `data:` là tệp mẫu nằm ngay trong sổ.
 */
export type FileBackup = { id: string; data: string };

/** Gửi tệp lên máy chủ, trả về mã của từng tệp theo đúng thứ tự. */
export async function saveFiles(files: Blob[]) {
  const form = new FormData();
  for (const f of files) form.append("file", f, f instanceof File ? f.name : "tep");
  const { ids } = await (await call("/api/files", { method: "POST", body: form })).json();
  return ids as string[];
}

/** null nếu tệp không còn trên máy chủ. */
export async function readFile(id: string) {
  if (id.startsWith("data:")) return (await fetch(id)).blob();
  const res = await fetch(`/api/files/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw await failure(res);
  return res.blob();
}

// Tài liệu soạn trên web không có tệp (mã rỗng); mã `data:` là tệp mẫu nằm ngay trong sổ.
const stored = (ids: string[]) => ids.filter((id) => id && !id.startsWith("data:"));

export async function deleteFiles(ids: string[]) {
  const list = stored(ids);
  if (list.length) await call("/api/files", { method: "DELETE", ...asJson({ ids: list }) });
}

/** Xoá mọi tệp không còn tài liệu nào dùng, sau khi thay cả sổ. */
export async function keepOnlyFiles(ids: string[]) {
  await call("/api/files", { method: "DELETE", ...asJson({ keep: stored(ids) }) });
}

/** Đọc từng tệp theo mã để đưa vào bản sao lưu; tệp không còn trên máy chủ thì bỏ qua. */
export async function exportFiles(
  ids: string[],
  onEach?: (done: number, total: number) => void,
): Promise<FileBackup[]> {
  const list = stored(ids);
  const out: FileBackup[] = [];
  let done = 0;
  await pooled(list, async (id) => {
    const blob = await blobOrNull(`/api/files/${encodeURIComponent(id)}`);
    if (blob) out.push({ id, data: await asDataUrl(blob) });
    onEach?.(++done, list.length);
  });
  return out;
}

export async function importFiles(list: unknown) {
  if (!Array.isArray(list)) return;
  const items = (list as FileBackup[]).filter(
    (f) => typeof f?.id === "string" && typeof f.data === "string" && f.data.startsWith("data:"),
  );
  for (const batch of batches(items, (f) => f.data.length))
    await call("/api/files", { method: "PUT", ...asJson({ items: batch }) });
}
