"use client";

import { useEffect, useRef, useState } from "react";
import type { Stage } from "@/lib/types";

export type Drag = { id: number; width: number; x: number; y: number };

const HOLD_MS = 280;
const EDGE = 56;

/**
 * Kéo thả thẻ giữa các cột. Chuột: kéo là đi. Cảm ứng: nhấn giữ rồi kéo,
 * để vuốt bình thường vẫn cuộn được bảng. Cột nhận thẻ có thuộc tính `data-stage`.
 */
export function useCardDrag(onDrop: (id: number, stage: Stage) => void) {
  const board = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<Stage | null>(null);

  useEffect(() => {
    // Phải gắn sẵn từ đầu: Safari bỏ qua preventDefault của trình nghe gắn sau khi đã chạm.
    const hold = (e: TouchEvent) => {
      if (active.current && e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", hold, { passive: false });
    return () => {
      document.removeEventListener("touchmove", hold);
      stop.current?.();
    };
  }, []);

  const start = (e: React.PointerEvent<HTMLElement>, id: number, from: Stage) => {
    if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest("[data-no-drag]")) return;
    stop.current?.();
    const { pointerId, pointerType } = e;
    const mouse = pointerType === "mouse";
    const box = e.currentTarget.getBoundingClientRect();
    const [x0, y0] = [e.clientX, e.clientY];
    const [dx, dy] = [x0 - box.x, y0 - box.y];
    let [x, y] = [x0, y0];
    let target: Stage | null = from;
    let frame = 0;

    const tick = () => {
      if (ghost.current)
        ghost.current.style.transform = `translate(${x - dx}px, ${y - dy}px) rotate(2deg)`;
      const el = board.current;
      if (el) {
        const b = el.getBoundingClientRect();
        if (x < b.left + EDGE) el.scrollLeft -= 10;
        else if (x > b.right - EDGE) el.scrollLeft += 10;
      }
      const column = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-stage]");
      target = (column?.dataset.stage as Stage | undefined) ?? null;
      setOver(target);
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      active.current = true;
      setDrag({ id, width: box.width, x: box.x, y: box.y });
      if (!mouse) navigator.vibrate?.(15);
      tick();
    };
    const timer = mouse ? undefined : setTimeout(begin, HOLD_MS);

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      [x, y] = [ev.clientX, ev.clientY];
      if (active.current || Math.hypot(x - x0, y - y0) <= (mouse ? 5 : 10)) return;
      if (mouse) begin();
      else end();
    };
    const end = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      stop.current = null;
      if (!active.current) return;
      active.current = false;
      setDrag(null);
      setOver(null);
      // Thả tay xong trình duyệt còn bắn một lượt bấm, đừng để nó mở chi tiết đơn.
      const swallow = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 50);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const to = active.current ? target : null;
      end();
      if (to && to !== from) onDrop(id, to);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) end();
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") end();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    stop.current = end;
  };

  return { board, ghost, drag, over, start };
}
