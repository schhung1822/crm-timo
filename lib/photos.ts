"use client";

import { asDataUrl, asJson, batches, blobOrNull, call, pooled } from "./api";

/**
 * Ảnh phiếu và ảnh mã hàng. Sổ chỉ giữ mã ảnh; ảnh đã thu nhỏ nằm trong cơ sở dữ liệu của máy chủ.
 * Mã bắt đầu bằng `data:` là ảnh mẫu nằm ngay trong sổ.
 *
 * Ảnh lưu ở dạng WebP: cùng độ nét mà nhẹ hơn JPEG, nên cơ sở dữ liệu đỡ đầy và ảnh tải nhanh hơn. Ảnh có từ
 * trước vẫn là JPEG. Tải ảnh về máy thì luôn ra JPEG (`photoAsJpeg`), vì máy nào, ứng dụng nào cũng mở được.
 */
export type Picture = { full: Blob; thumb: Blob };
export type PhotoBackup = { id: string; full: string; thumb: string };

const WEBP = "image/webp";
const JPEG = "image/jpeg";

/** Vẽ ảnh lên khung, cạnh dài không quá `max`, trên nền trắng (ảnh nền trong suốt không ra nền đen). */
function draw(image: ImageBitmap, max = Infinity) {
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), type, quality),
  );

/**
 * Thu nhỏ rồi nén thành WebP. Trình duyệt không tự nén được WebP (Safari trên iPhone) trả về PNG khi được yêu
 * cầu WebP: khi đó gửi JPEG như trước, máy chủ đổi sang WebP lúc nhận (app/api/photos/route.ts).
 */
async function shrink(image: ImageBitmap, max: number, quality: { webp: number; jpeg: number }) {
  const canvas = draw(image, max);
  const blob = await encode(canvas, WEBP, quality.webp);
  return blob.type === WEBP ? blob : encode(canvas, JPEG, quality.jpeg);
}

/** Thu nhỏ ảnh chụp: bản xem đủ nét để đọc chữ viết tay, và bản nhỏ cho thẻ. */
export async function preparePhoto(file: Blob): Promise<Picture> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return {
      full: await shrink(image, 1800, { webp: 0.8, jpeg: 0.82 }),
      thumb: await shrink(image, 640, { webp: 0.72, jpeg: 0.75 }),
    };
  } finally {
    image.close();
  }
}

/**
 * Bản JPEG gửi cho AI đọc (thẻ màu của nhà cung cấp): cạnh dài tối đa 1600 điểm, đủ nét để đọc chữ nhỏ. Ảnh
 * vẫn nặng hơn `maxBytes` thì nén mạnh dần, vì một lần gọi API chỉ gửi được vài MB.
 */
export async function scanPicture(file: Blob, maxBytes: number): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    let blob: Blob | null = null;
    for (const [max, quality] of [
      [1600, 0.85],
      [1600, 0.7],
      [1280, 0.7],
      [1024, 0.6],
    ]) {
      blob = await encode(draw(image, max), JPEG, quality);
      if (blob.size <= maxBytes) break;
    }
    return blob!;
  } finally {
    image.close();
  }
}

/** Ảnh vẽ sẵn trên khung (cạnh dài không quá `max`, đã xoay đúng chiều) để đọc màu từng điểm ngay trong trình duyệt. */
export async function pictureCanvas(file: Blob, max: number) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return draw(image, max);
  } finally {
    image.close();
  }
}

/** Bản JPEG của một ảnh. Ảnh đã là JPEG thì giữ nguyên, không nén lại. */
export async function asJpeg(blob: Blob): Promise<Blob> {
  if (blob.type === JPEG) return blob;
  const image = await createImageBitmap(blob);
  try {
    return await encode(draw(image), JPEG, 0.92);
  } finally {
    image.close();
  }
}

/** Bản xem của ảnh `id` dưới dạng JPEG, để tải về máy; null nếu ảnh không còn trên máy chủ. */
export async function photoAsJpeg(id: string): Promise<Blob | null> {
  const blob = await blobOrNull(await photoUrl(id, "full"));
  return blob && asJpeg(blob);
}

/** Gửi ảnh lên máy chủ, trả về mã của từng ảnh theo đúng thứ tự. */
export async function savePhotos(pictures: Picture[]) {
  if (!pictures.length) return [];
  const form = new FormData();
  const name = (size: string, blob: Blob) => `${size}.${blob.type === WEBP ? "webp" : "jpg"}`;
  for (const p of pictures) {
    form.append("full", p.full, name("full", p.full));
    form.append("thumb", p.thumb, name("thumb", p.thumb));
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

/** Bản sao lưu giữ ảnh đúng dạng đang lưu (WebP, hoặc JPEG với ảnh cũ), nên khôi phục lại không mất nét. */
const typeOf = (blob: Blob) => (blob.type === WEBP ? WEBP : JPEG);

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
      out.push({
        id,
        full: await asDataUrl(full, typeOf(full)),
        thumb: await asDataUrl(thumb, typeOf(thumb)),
      });
    onEach?.(++done, list.length);
  });
  return out;
}

export async function importPhotos(list: unknown) {
  if (!Array.isArray(list)) return;
  const items = (list as PhotoBackup[]).filter(
    (p) =>
      typeof p?.id === "string" &&
      [p.full, p.thumb].every((u) => typeof u === "string" && /^data:image\/(jpeg|webp)[;,]/.test(u)),
  );
  for (const batch of batches(items, (p) => p.full.length + p.thumb.length))
    await call("/api/photos", { method: "PUT", ...asJson({ items: batch }) });
}
