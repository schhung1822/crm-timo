import type { ReactNode } from "react";
import { cn } from "cn";
import type { LucideIcon } from "lucide-react";

/**
 * Nền xám của các hộp nhiều phần (chi tiết đơn, form đơn hàng): mỗi phần là một khối trắng (`Panel`) nổi trên nền này,
 * nhìn là thấy ranh giới giữa các phần mà không cần kẻ viền.
 */
export const canvas = "bg-canvas";

/** Một khối trắng có tiêu đề. `tone="private"`: số liệu nội bộ, nền vàng nhạt để không lẫn với phần nói với khách. */
export function Panel({
  title,
  icon: Icon,
  aside,
  tone,
  className,
  children,
}: {
  title?: string;
  icon?: LucideIcon;
  /** Đứng cùng hàng với tiêu đề, bên phải */
  aside?: ReactNode;
  tone?: "private";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl p-4 shadow-xs ring-1 max-md:p-3",
        tone === "private" ? "bg-[#fffdf5] ring-gold/50" : "bg-card ring-foreground/6",
        className,
      )}
    >
      {title && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h3 className="flex items-center gap-2 text-[0.9375rem] font-semibold">
            {Icon && (
              <Icon
                aria-hidden
                className={cn("size-4.5", tone === "private" ? "text-warning" : "text-primary")}
              />
            )}
            {title}
          </h3>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  /** Tiền còn phải thu, còn phải trả */
  due: "bg-rose-50 text-rose-800 ring-rose-200",
  /** Đã đủ, đã giao, có lãi */
  good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  info: "bg-secondary text-primary ring-primary/15",
} as const;
export type Tone = keyof typeof TONES;

/** Con số quan trọng nhất của một khối, trên nền màu. */
export function KeyFigure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone: Tone;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 rounded-lg px-3 py-2.5 ring-1 ring-inset",
        TONES[tone],
      )}
    >
      <span className="font-medium">
        {label}
        {note && <span className="block text-xs font-normal">{note}</span>}
      </span>
      <span className="text-lg font-bold whitespace-nowrap">{value}</span>
    </div>
  );
}

/** Nhãn nhỏ trên nền màu, đứng cạnh tiêu đề hoặc tên hàng. */
export function Chip({
  tone = "info",
  className,
  children,
}: {
  tone?: Tone | "plain";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset",
        tone === "plain" ? "bg-muted text-muted-foreground ring-foreground/8" : TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
