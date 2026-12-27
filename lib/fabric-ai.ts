"use client";

import { blobOrNull, call } from "./api";
import { MAX_SCAN_IMAGE_BYTES, MAX_SCAN_IMAGES, type FabricScan } from "./fabric-scan";
import { photoUrl, scanPicture } from "./photos";

/** Phía trình duyệt của việc AI đọc ảnh thẻ màu: hỏi máy chủ đã có khoá chưa, và gửi ảnh đi đọc. */

let ready: Promise<boolean> | null = null;

/** Máy chủ đã có khoá kie.ai để đọc ảnh chưa. Hỏi một lần rồi nhớ; hỏi lỗi thì lần sau hỏi lại. */
export function aiReady(): Promise<boolean> {
  ready ??= call("/api/fabrics/scan")
    .then((res) => res.json())
    .then((body: { ready?: unknown }) => body.ready === true)
    .catch(() => {
      ready = null;
      return false;
    });
  return ready;
}

/** Ảnh để AI đọc: tệp vừa chọn, hoặc mã của ảnh đã lưu trong kho ảnh. */
export type ScanSource = Blob | string;

/**
 * Gửi tối đa 4 ảnh cho AI đọc, trả về thông tin vải và bảng màu đọc được. Ảnh được thu nhỏ thành JPEG trước khi
 * gửi. Lỗi (chưa có khoá, hết credit, ảnh không đọc được…) ném ra kèm câu báo để hiện cho người dùng.
 */
export async function scanFabric(sources: ScanSource[]): Promise<FabricScan> {
  const form = new FormData();
  for (const source of sources.slice(0, MAX_SCAN_IMAGES)) {
    const blob =
      typeof source === "string" ? await blobOrNull(await photoUrl(source, "full")) : source;
    if (!blob) continue;
    let picture: Blob;
    try {
      picture = await scanPicture(blob, MAX_SCAN_IMAGE_BYTES);
    } catch {
      throw new Error("Không đọc được ảnh để gửi cho AI. Hãy thử ảnh JPG hoặc PNG.");
    }
    form.append("image", picture, "anh.jpg");
  }
  if (!form.has("image")) throw new Error("Ảnh không còn trên máy chủ nên AI chưa đọc được.");
  const res = await call("/api/fabrics/scan", { method: "POST", body: form });
  return ((await res.json()) as { scan: FabricScan }).scan;
}
