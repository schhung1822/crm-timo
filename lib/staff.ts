"use client";

import { useEffect, useState } from "react";
import type { StaffMember } from "./account";
import { call } from "./api";
import { ROLE_LABEL } from "./docs";
import { useSessionUser } from "./store";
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
