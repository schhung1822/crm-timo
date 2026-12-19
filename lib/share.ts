"use client";

import { toast } from "./toast";

export type ChatApp = { name: "Zalo" | "Messenger" | "WeChat"; url: string; color: string };

export const ZALO: ChatApp = { name: "Zalo", url: "https://chat.zalo.me/", color: "#0068ff" };
export const CHAT_APPS: ChatApp[] = [
  ZALO,
  { name: "Messenger", url: "https://www.facebook.com/messages/", color: "#0866ff" },
  { name: "WeChat", url: "https://web.wechat.com/", color: "#07c160" },
];

export function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  // Đợi trình duyệt bắt đầu tải rồi mới thu hồi đường dẫn.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const openApp = (app: ChatApp) => window.open(app.url, "_blank", "noopener,noreferrer");

/**
 * Gửi tệp sang ứng dụng chat. Điện thoại: mở bảng chia sẻ của máy. Máy tính: ảnh thì chép
 * sẵn để dán, tệp khác thì tải về để đính kèm. Gọi ngay trong lúc bấm nút, với tệp đã có sẵn.
 */
export async function shareFile(file: File, app: ChatApp) {
  const data = { files: [file], title: file.name };
  const phone = window.matchMedia("(pointer: coarse)").matches;
  if (phone && navigator.canShare?.(data)) {
    toast(`Chọn ${app.name} trong bảng chia sẻ.`);
    await navigator.share(data).catch((e: Error) => {
      // Người dùng tự đóng bảng chia sẻ thì không phải lỗi.
      if (e.name !== "AbortError") toast("Không mở được bảng chia sẻ.", "error");
    });
    return;
  }
  if (!phone && file.type === "image/png" && window.ClipboardItem) {
    try {
      // Chép trước khi mở tab mới, vì mất tiêu điểm thì trình duyệt không cho chép.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": file })]);
      openApp(app);
      toast(`Đã chép ảnh. Chọn người nhận trên ${app.name} rồi bấm Ctrl+V.`);
      return;
    } catch {
      // Trình duyệt không cho chép: tải về như tệp thường.
    }
  }
  downloadFile(file, file.name);
  if (phone) return toast(`Đã tải tệp. Mở ${app.name} rồi đính kèm để gửi.`);
  openApp(app);
  toast(`Đã tải tệp. Đính kèm vào ${app.name} để gửi.`);
}
