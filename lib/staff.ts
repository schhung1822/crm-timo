"use client";

import { useEffect, useState } from "react";
import type { StaffMember } from "./account";
import { call } from "./api";
import { ROLE_LABEL } from "./docs";
import { staffSales, type StaffSales } from "./profit";
import { useData, useSessionUser } from "./store";
import type { Order } from "./types";

/**
 * Danh sách tên tài khoản để hiện và chọn người phụ trách đơn. Lấy một lần rồi giữ lại,
 * quá một phút thì lấy lại để thấy tài khoản mới tạo.
 */
let cached: { at: number; list: StaffMember[] } | null = null;
let inflight: Promise<StaffMember[]> | null = null;
const FRESH_MS = 60_000;

function loadStaff() {
  inflight ??= call("/api/staff")
    .then((res) => res.json() as Promise<{ staff: StaffMember[] }>)
    .then(({ staff }) => {
      cached = { at: Date.now(), list: staff };
      return staff;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useStaff(): StaffMember[] | null {
  const [list, setList] = useState(cached?.list ?? null);
  useEffect(() => {
    if (cached && Date.now() - cached.at < FRESH_MS) return;
    let alive = true;
    loadStaff()
      .then((staff) => alive && setList(staff))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

/** Tên người phụ trách để hiện trên đơn. */
export function staffName(list: StaffMember[] | null, id: number | null) {
  if (id === null) return "Chưa giao";
  if (!list) return "";
  return list.find((s) => s.id === id)?.displayName ?? "Tài khoản đã xoá";
}

/** Lựa chọn người phụ trách: tài khoản đang hoạt động, cộng người đang giữ đơn nếu đã bị khoá. 0 = chưa giao. */
export function staffOptions(list: StaffMember[] | null, current: number | null) {
  const people = (list ?? []).filter((s) => s.active || s.id === current);
  const options = people.map((s) => ({
    value: s.id,
    label: `${s.displayName} (${ROLE_LABEL[s.role]})`,
  }));
  if (current !== null && !people.some((s) => s.id === current))
    options.push({ value: current, label: list ? "Tài khoản đã xoá" : "Đang tải…" });
  return [{ value: 0, label: "Chưa giao cho ai" }, ...options];
}

/** Tên người phụ trách của một đơn để hiện trên thẻ, bảng, chi tiết; null nếu người xem chỉ thấy đơn của mình. */
export function useOrderStaff() {
  const me = useSessionUser();
  const staff = useStaff();
  return (o: Pick<Order, "staffId">) => (me?.ownOrdersOnly ? null : staffName(staff, o.staffId));
}

/** Một dòng của bảng xếp hạng bán hàng: số liệu kèm tên tài khoản. */
export type SalesRow = StaffSales & {
  staffId: number;
  name: string;
  /** Là người đang xem */
  me: boolean;
};

export type SalesBoard = {
  /** Từng người phụ trách, doanh số cao trước; tài khoản Bán hàng đang hoạt động mà chưa có đơn vẫn có mặt */
  rows: SalesRow[];
  /** Các đơn chưa giao cho ai; null nếu không có đơn nào như vậy */
  unassigned: StaffSales | null;
  /** Không lấy được số liệu từ máy chủ */
  failed?: true;
};

const NOBODY: Omit<StaffSales, "staffId"> = {
  orders: 0,
  revenue: 0,
  unpriced: 0,
  estimated: 0,
  profit: 0,
  costed: 0,
  counted: 0,
};

/**
 * Doanh số theo người phụ trách đơn của tháng `ym`, để vẽ bảng xếp hạng. Người chỉ thấy đơn của mình thì
 * sổ trong trình duyệt thiếu đơn của người khác, nên lấy số đã cộng gộp từ máy chủ; còn lại tính ngay từ
 * sổ đang mở. null khi đang tải.
 */
export function useSalesBoard(ym: string, enabled = true): SalesBoard | null {
  const data = useData();
  const me = useSessionUser();
  const staff = useStaff();
  const remote = enabled && !!me?.ownOrdersOnly;
  const [fetched, setFetched] = useState<{ ym: string; rows: StaffSales[] | null } | null>(null);
  // Sổ đổi (vừa lên đơn, sửa giá) thì hỏi lại, chờ một nhịp cho lần lưu kịp tới máy chủ.
  const orders = data.orders;
  useEffect(() => {
    if (!remote) return;
    let alive = true;
    const timer = setTimeout(() => {
      call(`/api/sales-board?month=${ym}`)
        .then((res) => res.json() as Promise<{ rows: StaffSales[] }>)
        .then((body) => alive && setFetched({ ym, rows: body.rows }))
        .catch(() => alive && setFetched({ ym, rows: null }));
    }, 600);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [remote, ym, orders]);

  if (!enabled || !staff) return null;
  if (remote && fetched?.ym !== ym) return null;
  const sales = remote ? fetched!.rows : staffSales(data, ym);
  if (!sales) return { rows: [], unassigned: null, failed: true };
  const named = (r: StaffSales & { staffId: number }): SalesRow => ({
    ...r,
    name: staffName(staff, r.staffId),
    me: r.staffId === me?.id,
  });
  const rows = sales.filter((r): r is StaffSales & { staffId: number } => r.staffId !== null);
  // Nhân viên bán hàng chưa có đơn nào trong tháng vẫn đứng trong bảng, ở cuối.
  const idle = staff
    .filter((s) => s.active && s.role === "sales" && !rows.some((r) => r.staffId === s.id))
    .map((s) => ({ ...NOBODY, staffId: s.id }));
  return {
    rows: [...rows, ...idle].map(named),
    unassigned: sales.find((r) => r.staffId === null) ?? null,
  };
}

/** Thứ hạng theo `pick` (số lớn đứng trước); chưa có số thì không xếp hạng (null). */
export function ranked<T>(rows: T[], pick: (row: T) => number) {
  return [...rows]
    .sort((a, b) => pick(b) - pick(a))
    .map((row, i) => ({ row, rank: pick(row) > 0 ? i + 1 : null }));
}
