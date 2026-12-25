"use client";

import { asDataUrl, asJson, batches, blobOrNull, call, pooled } from "./api";

/**
 * Ảnh phiếu và ảnh mã hàng. Sổ chỉ giữ mã ảnh; ảnh đã thu nhỏ nằm trong cơ sở dữ liệu của máy chủ.
 * Mã bắt đầu bằng `data:` là ảnh mẫu nằm ngay trong sổ.
 */
export type Picture = { full: Blob; thumb: Blob };
export type PhotoBackup = { id: string; full: string; thumb: string };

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

/** Gửi ảnh lên máy chủ, trả về mã của từng ảnh theo đúng thứ tự. */
export async function savePhotos(pictures: Picture[]) {
  if (!pictures.length) return [];
  const form = new FormData();
  for (const p of pictures) {
    form.append("full", p.full, "full.jpg");
    form.append("thumb", p.thumb, "thumb.jpg");
  }
  const { ids } = await (await call("/api/photos", { method: "POST", body: form })).json();
  return ids as string[];
}

/** Địa chỉ của ảnh. Ảnh không còn trên máy chủ thì thẻ <img> báo lỗi tải, nơi dùng tự hiện chỗ trống. */
export async function photoUrl(id: string, size: keyof Picture) {
  return id.startsWith("data:") ? id : `/api/photos/${encodeURIComponent(id)}?size=${size}`;
}

const stored = (ids: string[]) => ids.filter((id) => !id.startsWith("data:"));

export async function deletePhotos(ids: string[]) {
  const list = stored(ids);
  if (list.length) await call("/api/photos", { method: "DELETE", ...asJson({ ids: list }) });
}

/** Xoá mọi ảnh không còn đơn hay mã hàng nào dùng, sau khi thay cả sổ. */
export async function keepOnlyPhotos(ids: string[]) {
  await call("/api/photos", { method: "DELETE", ...asJson({ keep: stored(ids) }) });
}

/**
 * Đọc từng ảnh theo mã để đưa vào bản sao lưu. Mỗi ảnh là một lần hỏi riêng nên không có phản hồi nào quá lớn
 * (máy chủ giới hạn vài MB mỗi phản hồi). Ảnh không còn trên máy chủ thì bỏ qua; `onEach` báo tiến độ.
 */
export async function exportPhotos(
  ids: string[],
  onEach?: (done: number, total: number) => void,
): Promise<PhotoBackup[]> {
  const list = stored(ids);
  const out: PhotoBackup[] = [];
  let done = 0;
  await pooled(list, async (id) => {
    const [full, thumb] = await Promise.all(
      (["full", "thumb"] as const).map((size) =>
        blobOrNull(`/api/photos/${encodeURIComponent(id)}?size=${size}`),
      ),
    );
    if (full && thumb)
      out.push({ id, full: await asDataUrl(full, "image/jpeg"), thumb: await asDataUrl(thumb, "image/jpeg") });
    onEach?.(++done, list.length);
  });
  return out;
}

export async function importPhotos(list: unknown) {
  if (!Array.isArray(list)) return;
  const items = (list as PhotoBackup[]).filter(
    (p) =>
      typeof p?.id === "string" &&
      [p.full, p.thumb].every((u) => typeof u === "string" && u.startsWith("data:image/jpeg")),
  );
  for (const batch of batches(items, (p) => p.full.length + p.thumb.length))
    await call("/api/photos", { method: "PUT", ...asJson({ items: batch }) });
}
