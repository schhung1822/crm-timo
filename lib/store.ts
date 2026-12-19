"use client";

import { useSyncExternalStore } from "react";
import { addSampleDocs } from "./docs";
import { upgradeOrder } from "./orders";
import { addSampleOrders, emptyData, sampleData } from "./sample";
import { toast } from "./toast";
import type { Data } from "./types";

// Giữ khoá cũ để sổ đã lưu trước khi đổi tên vẫn mở được.
const KEY = "thoi-kho-v1";

let cache: Data | null = null;
const listeners = new Set<() => void>();

export function isData(x: unknown): x is Data {
  const d = x as Data | null;
  return (
    !!d &&
    typeof d === "object" &&
    d.version === 1 &&
    typeof d.seq?.id === "number" &&
    typeof d.settings?.lowRolls === "number" &&
    [d.products, d.rolls, d.customers, d.slips, d.receipts, d.returns, d.imports].every(
      Array.isArray,
    )
  );
}

/** Bổ sung các phần mới thêm cho sổ lưu từ bản trước. */
export function upgrade(old: Data): Data {
  const empty = emptyData();
  const d: Data = {
    ...empty,
    ...old,
    seq: { ...empty.seq, ...old.seq },
    settings: { ...empty.settings, ...old.settings },
  };
  if (!old.labels) d.seq.id += empty.labels.length;
  if (!old.labels) d.labels = empty.labels.map((l, i) => ({ ...l, id: d.seq.id - i }));
  // `??=` vì sổ lưu từ bản trước chưa có các trường này.
  for (const p of d.products) p.photos ??= [];
  for (const r of d.rolls) {
    r.orderId ??= null;
    r.cost ??= 0;
  }
  for (const s of d.slips) {
    s.orderId ??= null;
    for (const l of s.lines) l.core ??= 0;
  }
  for (const r of d.receipts) r.orderId ??= null;
  for (const o of d.orders) upgradeOrder(d, o);
  if (!old.orders && d.sample) addSampleOrders(d);
  if (!old.docs && d.sample) addSampleDocs(d);
  for (const x of d.docs) x.shared ??= false;
  return d;
}

function persist(d: Data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    toast("Trình duyệt không lưu được dữ liệu. Hãy tải bản sao lưu ngay.", "error");
  }
}

function read(): Data {
  if (cache) return cache;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isData(parsed)) return (cache = upgrade(parsed));
  } catch {
    // Dữ liệu hỏng: giữ lại bản gốc ở dưới rồi bắt đầu sổ trống.
  }
  if (raw) {
    try {
      localStorage.setItem(`${KEY}-hong`, raw);
    } catch {}
    return (cache = emptyData());
  }
  cache = sampleData();
  persist(cache);
  return cache;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  // Tab khác vừa ghi: bỏ bản đang giữ để không ghi đè dữ liệu mới.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    cache = null;
    fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function replaceData(next: Data) {
  cache = next;
  persist(next);
  listeners.forEach((fn) => fn());
}

/** Chạy một nghiệp vụ trên bản sao; có lỗi thì dữ liệu giữ nguyên. */
export function mutate<T>(fn: (draft: Data) => T): T {
  const draft = structuredClone(read());
  const result = fn(draft);
  replaceData(draft);
  return result;
}

/** Như `mutate`, nhưng báo lỗi bằng toast. Trả về undefined nếu không ghi được. */
export function attempt<T>(fn: (draft: Data) => T): T | undefined {
  try {
    return mutate(fn);
  } catch (e) {
    toast(e instanceof Error ? e.message : "Có lỗi xảy ra.", "error");
  }
}

/** null khi dựng trên máy chủ, vì dữ liệu chỉ có trong trình duyệt. */
export const useMaybeData = () => useSyncExternalStore(subscribe, read, () => null);

export function useData(): Data {
  const d = useMaybeData();
  if (!d) throw new Error("useData chỉ dùng được bên trong AppShell");
  return d;
}
