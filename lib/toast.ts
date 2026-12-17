"use client";

import { useSyncExternalStore } from "react";

export type Toast = { id: number; text: string; tone: "ok" | "error" };

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Toast | null) {
  current = next;
  listeners.forEach((fn) => fn());
}

export function toast(text: string, tone: Toast["tone"] = "ok") {
  clearTimeout(timer);
  set({ id: (current?.id ?? 0) + 1, text, tone });
  timer = setTimeout(() => set(null), tone === "error" ? 5000 : 3000);
}

export const useToast = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
    () => null,
  );
