"use client";

import { cn } from "cn";
import { Picker } from "@/components/app/bits";
import { STAGES, stageLabel } from "@/lib/orders";
import type { Stage } from "@/lib/types";

/**
 * Màu riêng của từng trạng thái đơn đặt hàng, dùng chung ở bảng kéo thả, danh sách, chi tiết đơn và hồ sơ
 * khách, để nhìn màu là biết đơn đang ở bước nào: xám (mới lên), xanh dương (đã báo đơn), tím (đã gom),
 * vàng (hàng về, chờ thanh toán), xanh lá (xong).
 */
export const STAGE_TONE: Record<
  Stage,
  {
    /** Chấm màu */
    dot: string;
    /** Nhãn chữ trên nền nhạt */
    badge: string;
    /** Viền trên của cột ở bảng kéo thả */
    bar: string;
    /** Ô chọn trạng thái */
    field: string;
  }
> = {
  new: {
    dot: "bg-slate-500",
    badge: "bg-slate-100 text-slate-700",
    bar: "border-t-slate-400",
    field: "border-slate-300 bg-slate-50 text-slate-800",
  },
  reported: {
    dot: "bg-sky-500",
    badge: "bg-sky-100 text-sky-800",
    bar: "border-t-sky-500",
    field: "border-sky-300 bg-sky-50 text-sky-900",
  },
  gathered: {
    dot: "bg-violet-500",
    badge: "bg-violet-100 text-violet-800",
    bar: "border-t-violet-500",
    field: "border-violet-300 bg-violet-50 text-violet-900",
  },
  arrived: {
    dot: "bg-amber-500",
    badge: "bg-amber-100 text-amber-900",
    bar: "border-t-amber-500",
    field: "border-amber-300 bg-amber-50 text-amber-900",
  },
  done: {
    dot: "bg-emerald-500",
    badge: "bg-emerald-100 text-emerald-800",
    bar: "border-t-emerald-500",
    field: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
};

export function StageDot({ stage, className }: { stage: Stage; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("size-2.5 shrink-0 rounded-full", STAGE_TONE[stage].dot, className)}
    />
  );
}

/** Tên trạng thái trên nền màu của trạng thái đó. */
export function StageBadge({ stage, className }: { stage: Stage; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap",
        STAGE_TONE[stage].badge,
        className,
      )}
    >
      <StageDot stage={stage} className="size-2" />
      {stageLabel(stage)}
    </span>
  );
}

const OPTIONS = STAGES.map((s) => ({ value: s.id, label: s.label, dot: STAGE_TONE[s.id].dot }));

/** Ô chọn trạng thái đơn, tô theo màu của trạng thái đang chọn. */
export function StagePicker({
  id,
  label,
  value,
  onChange,
  disabled,
  hideDone,
}: {
  id?: string;
  label?: string;
  value: Stage;
  onChange: (stage: Stage) => void;
  disabled?: boolean;
  /** Không cho chọn Hoàn thành ở đây, vì cần đính ảnh thanh toán trước */
  hideDone?: boolean;
}) {
  return (
    <Picker
      id={id}
      label={label}
      value={value}
      options={hideDone && value !== "done" ? OPTIONS.filter((o) => o.value !== "done") : OPTIONS}
      onChange={onChange}
      disabled={disabled}
      className={cn("font-medium", STAGE_TONE[value].field)}
    />
  );
}
