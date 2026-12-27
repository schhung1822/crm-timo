import type { Data } from "./types";

/**
 * Tính phần thay đổi giữa hai bản của sổ để gửi lên máy chủ. Không dùng API của trình duyệt
 * nên chạy được ở cả hai phía.
 */

/** Các danh sách trong `Data`; mỗi phần tử có `id` riêng. */
export const COLLECTIONS = [
  "customers",
  "suppliers",
  "labels",
  "palette",
  "products",
  "rolls",
  "slips",
  "receipts",
  "returns",
  "imports",
  "orders",
  "payments",
  "docs",
  "branches",
  "warehouses",
] as const;

export type Collection = (typeof COLLECTIONS)[number];
type Entity = { id: number };

export type Meta = Pick<Data, "sample" | "seq" | "settings">;
export type Change = { upsert: Entity[]; remove: number[] };
export type Commit = {
  /** Phiên bản của sổ trên máy chủ mà các thay đổi này dựa vào; 0 = chưa có sổ */
  base: number;
  meta: Meta;
  tables: Partial<Record<Collection, Change>>;
};

/** Dạng chuỗi của từng phần tử, để so xem phần tử nào đã đổi mà không giữ cả bản sao. */
export type Snapshot = { meta: string; tables: Record<Collection, Map<number, string>> };

const metaOf = (d: Data): Meta => ({ sample: d.sample, seq: d.seq, settings: d.settings });

export const emptySnapshot = (): Snapshot => ({
  meta: "",
  tables: Object.fromEntries(COLLECTIONS.map((k) => [k, new Map()])) as Snapshot["tables"],
});

export function snapshotOf(d: Data): Snapshot {
  const tables = {} as Snapshot["tables"];
  for (const k of COLLECTIONS)
    tables[k] = new Map((d[k] as Entity[]).map((e) => [e.id, JSON.stringify(e)]));
  return { meta: JSON.stringify(metaOf(d)), tables };
}

/** Phần tử mới hoặc đã đổi, và mã những phần tử đã mất, so với `prev`. null nếu không có gì đổi. */
export function diff(prev: Snapshot, next: Snapshot, d: Data): Omit<Commit, "base"> | null {
  const tables: Commit["tables"] = {};
  for (const k of COLLECTIONS) {
    const was = prev.tables[k];
    const now = next.tables[k];
    const upsert = (d[k] as Entity[]).filter((e) => was.get(e.id) !== now.get(e.id));
    const remove = [...was.keys()].filter((id) => !now.has(id));
    if (upsert.length || remove.length) tables[k] = { upsert, remove };
  }
  if (prev.meta === next.meta && !Object.keys(tables).length) return null;
  return { meta: metaOf(d), tables };
}
