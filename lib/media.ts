import { docImageIds } from "./docs";
import { orderPhotoIds } from "./orders";
import type { Data } from "./types";

/**
 * Ảnh và tệp mà một sổ đang dùng, theo mã trong kho ảnh và kho tệp của máy chủ. Mã bắt đầu bằng `data:` là
 * ảnh, tệp mẫu nằm ngay trong sổ nên không tính; tài liệu soạn trên web không có tệp (mã rỗng).
 * Dùng ở cả hai phía: trình duyệt dọn ảnh thừa sau khi thay sổ, máy chủ ghi lại ảnh của một bản sao lưu.
 */
export function mediaIds(d: Pick<Data, "orders" | "products" | "settings" | "docs">) {
  const stored = (ids: string[]) => [
    ...new Set(ids.filter((id) => typeof id === "string" && id && !id.startsWith("data:"))),
  ];
  return {
    photos: stored([
      ...d.orders.flatMap(orderPhotoIds),
      ...d.products.flatMap((p) => p.photos ?? []),
      d.settings.logo,
      // Ảnh chèn trong tài liệu soạn trên web nằm cùng kho ảnh.
      ...d.docs.flatMap((x) => docImageIds(x.body ?? "")),
    ]),
    files: stored(d.docs.map((x) => x.fileId)),
  };
}
