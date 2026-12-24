"use client";

import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from "react";

/** Chỗ đặt nút của trang trên thanh đầu điện thoại; khung ứng dụng cấp phần tử này. */
export const HeaderSlotContext = createContext<HTMLElement | null>(null);

// Cùng mốc với md: của Tailwind: hẹp hơn thì có thanh đầu, rộng hơn thì có menu bên trái.
const PHONE = "(max-width: 47.999rem)";

function subscribe(notify: () => void) {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/**
 * Trên điện thoại, trả về một hộp nằm trong thanh đầu để đưa nút của trang lên đó (createPortal).
 * Trên máy tính hoặc ngoài khung ứng dụng thì trả về null, trang tự đặt nút như cũ.
 */
export function useHeaderSlot() {
  const slot = useContext(HeaderSlotContext);
  const phone = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
  const [host] = useState(() => {
    if (typeof document === "undefined") return null;
    const el = document.createElement("div");
    el.className = "contents";
    return el;
  });
  const target = phone && slot ? host : null;
  // Next giữ trang cũ lại (ẩn) khi chuyển trang và gỡ effect của nó,
  // nhờ vậy nút của trang đó cũng rời thanh đầu.
  useLayoutEffect(() => {
    if (!slot || !target) return;
    slot.append(target);
    return () => target.remove();
  }, [slot, target]);
  return target;
}
