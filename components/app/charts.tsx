"use client";

import { useMemo, useState, type ReactNode } from "react";
import { cn } from "cn";
import { motion, MotionConfig } from "motion/react";
import ActivityRibbon from "@/components/reactbits/activity-ribbon";
import Counter from "@/components/reactbits/counter";
import { compactMoney, compactParts, money, num } from "@/lib/format";

/** Khối số liệu: một khung duy nhất, các ô ngăn nhau bằng đường kẻ mảnh. */
export function Figures({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("grid gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border", className)}>
      {children}
    </div>
  );
}

export function Figure({
  label,
  value,
  digits = 0,
  unit,
  title,
}: {
  label: string;
  value: number;
  digits?: number;
  unit?: string;
  title?: string;
}) {
  return (
    <div title={title} className="flex min-w-0 flex-col justify-center bg-card px-3.5 py-3">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl leading-tight font-semibold">
        <Counter
          value={value}
          locale="vi-VN"
          format={{ maximumFractionDigits: digits }}
          suffix={unit && <span className="ml-1 text-sm font-medium">{unit}</span>}
          fontSize="inherit"
          duration={0.5}
          intro={false}
          motionBlur={false}
        />
      </p>
    </div>
  );
}

/** Ô số tiền viết gọn (128,5 tr); rê chuột để xem số đầy đủ. */
export function MoneyFigure({ label, value }: { label: string; value: number }) {
  const p = compactParts(value);
  return (
    <Figure label={label} value={p.value} digits={p.digits} unit={p.unit || "đ"} title={money(value)} />
  );
}

export type BarRow = { key: string | number; name: string; value: number; text: string; note?: string };

/** Danh sách thanh ngang cùng một gốc: mỗi dòng gồm tên, ghi chú ngắn, con số và một thanh mảnh. */
export function BarList({ rows }: { rows: BarRow[] }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <MotionConfig reducedMotion="user">
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 truncate">{r.name}</span>
              {r.note && <span className="shrink-0 text-xs text-muted-foreground">{r.note}</span>}
              <span className="ml-auto shrink-0 font-medium whitespace-nowrap">{r.text}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-muted">
              <motion.div
                className={cn("h-full rounded-full bg-chart-1", r.value > 0 && "min-w-1.5")}
                initial={{ width: 0 }}
                animate={{ width: `${max > 0 ? (r.value / max) * 100 : 0}%` }}
                transition={{ duration: 0.5, ease: "easeOut" }}
              />
            </div>
          </li>
        ))}
      </ul>
    </MotionConfig>
  );
}

const SERIES = ["bg-chart-1", "bg-chart-2"];

/** Mốc trên cùng của trục: số tròn gần nhất không nhỏ hơn giá trị lớn nhất. */
function niceTop(peak: number) {
  if (peak <= 0) return 1;
  const order = 10 ** Math.floor(Math.log10(peak));
  return [1, 2, 2.5, 4, 5, 8, 10].map((k) => k * order).find((v) => v >= peak) ?? peak;
}

export type MonthPoint = { ym: string; tick: string; label: string; a: number; b: number };

/**
 * Cột đôi theo tháng. Bấm vào một tháng để chọn tháng đó; số liệu của tháng đang trỏ
 * hoặc đang chọn hiện ở phần chú thích phía trên nên điện thoại không cần rê chuột.
 */
export function MonthColumns({
  points,
  series,
  selected,
  onSelect,
}: {
  points: MonthPoint[];
  series: [string, string];
  selected: string;
  onSelect: (ym: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const top = niceTop(Math.max(0, ...points.flatMap((p) => [p.a, p.b])));
  const active =
    points.find((p) => p.ym === hover) ??
    points.find((p) => p.ym === selected) ??
    points[points.length - 1];
  if (!active) return null;

  return (
    <MotionConfig reducedMotion="user">
      <dl className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <dt className="sr-only">Tháng</dt>
        <dd className="font-semibold">{active.label}</dd>
        {series.map((name, i) => (
          <div key={name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-2.5 rounded-[3px]", SERIES[i])} />
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="font-medium">{compactMoney(i === 0 ? active.a : active.b)}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-1.5">
        <div className="relative h-36">
          {[0, 50, 100].map((at) => (
            <span
              key={at}
              aria-hidden="true"
              className={cn("absolute inset-x-0 h-px", at === 100 ? "bg-input" : "bg-border")}
              style={{ top: `${at}%` }}
            />
          ))}
          <div className="absolute inset-0 flex">
            {points.map((p) => (
              <button
                key={p.ym}
                type="button"
                aria-label={`${p.label}: ${series[0]} ${money(p.a)}, ${series[1]} ${money(p.b)}`}
                aria-pressed={p.ym === selected}
                onClick={() => onSelect(p.ym)}
                onPointerEnter={(e) => e.pointerType === "mouse" && setHover(p.ym)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(p.ym)}
                onBlur={() => setHover(null)}
                className={cn(
                  "group flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center gap-0.5 rounded-t-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  p.ym === selected ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
                )}
              >
                {[p.a, p.b].map((v, i) => (
                  <motion.span
                    key={i}
                    className={cn(
                      "w-full max-w-5 rounded-t-[4px] group-hover:brightness-110",
                      SERIES[i],
                      v > 0 && "min-h-0.5",
                    )}
                    initial={{ height: 0 }}
                    animate={{ height: `${(Math.max(0, v) / top) * 100}%` }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                  />
                ))}
              </button>
            ))}
          </div>
        </div>
        <div
          aria-hidden="true"
          className="-my-1.5 flex h-[calc(9rem+0.75rem)] flex-col justify-between text-end text-[11px] leading-3 text-muted-foreground"
        >
          {[top, top / 2, 0].map((v) => (
            <span key={v}>{compactMoney(v)}</span>
          ))}
        </div>
        <div aria-hidden="true" className="flex text-xs text-muted-foreground">
          {points.map((p) => (
            <span
              key={p.ym}
              className={cn("min-w-0 flex-1 text-center", p.ym === selected && "font-semibold text-foreground")}
            >
              {p.tick}
            </span>
          ))}
        </div>
      </div>
    </MotionConfig>
  );
}

export type DayPoint = { label: string; total: number; day: number; count: number };

/** Đường luỹ kế trong tháng: kéo hoặc chạm trên biểu đồ để đọc số đến từng ngày. */
export function MonthRibbon({ title, points }: { title: string; points: DayPoint[] }) {
  const [index, setIndex] = useState(points.length - 1);
  const data = useMemo(() => points.map((p) => ({ label: p.label, value: p.total })), [points]);
  const at = points[Math.min(index, points.length - 1)];
  if (!at) return null;
  return (
    <>
      <ActivityRibbon
        bare
        className="[&_[data-measure]]:text-[24px] [&_[data-measure]]:leading-[30px]"
        width="100%"
        height={104}
        label={title}
        unit="đ"
        data={data}
        index={index}
        onIndexChange={setIndex}
        formatValue={num}
        formatTick={compactMoney}
        color="var(--chart-1)"
        showDelta={false}
      />
      <p className="-mt-1 text-muted-foreground">
        {at.count
          ? `Riêng ngày ${at.label}: ${at.count} phiếu, ${money(at.day)}.`
          : `Ngày ${at.label} không xuất hàng.`}
      </p>
    </>
  );
}
