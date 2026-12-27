"use client";

import { useState } from "react";
import { Picker } from "@/components/app/bits";
import { branchIdOf, warehouseIdOf, warehouseLabel } from "@/lib/places";
import { useData } from "@/lib/store";

/**
 * Kho và chi nhánh chọn lần trước trên máy này, để lần sau điền sẵn: máy ở kho nào thì hầu như chỉ nhập xuất
 * kho đó, nhân viên chi nhánh nào thì lên đơn cho chi nhánh đó. Chỉ là giá trị điền sẵn, vẫn đổi được từng lần.
 */
const KEYS = { warehouse: "timo.kho", branch: "timo.chi-nhanh" };

function recall(key: string): number | null {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    // Trình duyệt chặn bộ nhớ (chế độ riêng tư): coi như chưa chọn lần nào.
    return null;
  }
}

function remember(key: string, id: number | null) {
  try {
    if (id === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(id));
  } catch {
    // Không lưu được thì lần sau điền kho, chi nhánh mặc định.
  }
}

/** Kho đang chọn trên máy này: [mã kho hợp lệ hoặc null khi sổ chưa có kho, hàm đổi kho]. */
export function useWarehouseChoice(): [number | null, (id: number) => void] {
  const data = useData();
  const [picked, setPicked] = useState(() => recall(KEYS.warehouse));
  return [
    warehouseIdOf(data, picked),
    (id) => {
      setPicked(id);
      remember(KEYS.warehouse, id);
    },
  ];
}

/** Chi nhánh chọn lần trước trên máy này, đã đối chiếu với danh sách đang có. */
export const lastBranch = (d: Parameters<typeof branchIdOf>[0]) =>
  branchIdOf(d, recall(KEYS.branch));
export const rememberBranch = (id: number | null) => remember(KEYS.branch, id);
/** Ghi nhớ kho vừa dùng ở nơi không dùng `useWarehouseChoice` (vd. hộp nhận hàng về). */
export const rememberWarehouse = (id: number | null) => remember(KEYS.warehouse, id);

/** Ô chọn kho. `all`: thêm lựa chọn xem mọi kho (giá trị null). */
export function WarehousePicker({
  id,
  label,
  value,
  onChange,
  all,
  className,
  disabled,
}: {
  id?: string;
  label?: string;
  value: number | null;
  onChange: (id: number | null) => void;
  /** Nhãn của lựa chọn "mọi kho"; không truyền thì bắt buộc chọn một kho */
  all?: string;
  className?: string;
  disabled?: boolean;
}) {
  const data = useData();
  return (
    <Picker
      id={id}
      label={label}
      // Chưa chọn: 0 là dòng "mọi kho" nếu có, không thì để trống cho hiện lời nhắc "Chọn kho".
      value={value ?? (all ? 0 : null)}
      disabled={disabled}
      placeholder="Chọn kho"
      onChange={(v) => onChange(v || null)}
      className={className}
      options={[
        ...(all ? [{ value: 0, label: all }] : []),
        ...data.warehouses.map((w) => ({ value: w.id, label: warehouseLabel(data, w) })),
      ]}
    />
  );
}

/** Ô chọn chi nhánh. `all`: thêm lựa chọn mọi chi nhánh (giá trị null). */
export function BranchPicker({
  id,
  label,
  value,
  onChange,
  all,
  className,
  disabled,
}: {
  id?: string;
  label?: string;
  value: number | null;
  onChange: (id: number | null) => void;
  all?: string;
  className?: string;
  disabled?: boolean;
}) {
  const data = useData();
  return (
    <Picker
      id={id}
      label={label}
      value={value ?? (all ? 0 : null)}
      disabled={disabled}
      placeholder="Chọn chi nhánh"
      onChange={(v) => onChange(v || null)}
      className={className}
      options={[
        ...(all ? [{ value: 0, label: all }] : []),
        ...data.branches.map((b) => ({ value: b.id, label: b.name })),
      ]}
    />
  );
}
