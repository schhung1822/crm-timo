"use client";

import {
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "cn";
import { motion, MotionConfig } from "motion/react";
import ActivityRibbon from "@/components/reactbits/activity-ribbon";
import Counter from "@/components/reactbits/counter";
import { compactMoney, compactParts, money, num } from "@/lib/format";
import type { PacePoint } from "@/lib/overview";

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

export type RankRow = {
  key: string | number;
  /** Thứ hạng; null = không xếp hạng (chưa có số, hoặc dòng gom "chưa giao") */
  rank: number | null;
  name: string;
  /** Nhãn nhỏ cạnh tên, vd. "Bạn" */
  tag?: string;
  /** Ghi chú dưới tên và con số phụ ở bên phải của dòng ghi chú */
  note?: string;
  subtext?: string;
  /** Con số chính bên phải tên */
  text: string;
  title?: string;
  /** Độ dài thanh chính; có `b` thì vẽ thêm thanh phụ trên cùng thang đo */
  a: number;
  b?: number;
  /** Tô nổi dòng này (dòng của người đang xem) */
  highlight?: boolean;
};

/** Huy hiệu thứ hạng: vàng, bạc, đồng cho ba hạng đầu; số thường cho các hạng sau. */
export function RankBadge({ rank, className }: { rank: number | null; className?: string }) {
  return (
    <span
      aria-label={rank ? `Hạng ${rank}` : "Chưa xếp hạng"}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums",
        rank === 1
          ? "bg-gold text-navy ring-2 ring-gold/30"
          : rank === 2
            ? "bg-slate-300 text-slate-800"
            : rank === 3
              ? "bg-orange-300 text-orange-950"
              : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {rank ?? "–"}
    </span>
  );
}

/**
 * Bảng xếp hạng có thanh ngang: mỗi dòng gồm huy hiệu thứ hạng, tên, con số chính và một hoặc hai thanh
 * cùng thang đo (vd. doanh số và lợi nhuận). `series` là tên hai thanh, có thì in chú thích màu phía trên.
 */
export function RankBars({ rows, series }: { rows: RankRow[]; series?: [string, string] }) {
  const max = Math.max(0, ...rows.flatMap((r) => [r.a, r.b ?? 0]));
  const width = (v: number) => `${max > 0 ? (Math.max(0, v) / max) * 100 : 0}%`;
  return (
    <MotionConfig reducedMotion="user">
      {series && (
        <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {series.map((name, i) => (
            <span key={name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("size-2.5 rounded-[3px]", SERIES[i])} />
              {name}
            </span>
          ))}
        </p>
      )}
      <ol className="space-y-1">
        {rows.map((r) => (
          <li
            key={r.key}
            className={cn(
              "-mx-2 flex gap-3 rounded-lg px-2 py-2",
              r.highlight && "bg-gold/10 ring-1 ring-gold/40",
            )}
          >
            <RankBadge rank={r.rank} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className={cn("min-w-0 truncate font-medium", !r.rank && "text-muted-foreground")}>
                  {r.name}
                </span>
                {r.tag && (
                  <span className="shrink-0 rounded-md bg-primary px-1.5 py-px text-[11px] font-semibold text-primary-foreground">
                    {r.tag}
                  </span>
                )}
                <span title={r.title} className="ml-auto shrink-0 font-semibold whitespace-nowrap">
                  {r.text}
                </span>
              </div>
              {(r.note || r.subtext) && (
                <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{r.note}</span>
                  {r.subtext && <span className="ml-auto shrink-0 whitespace-nowrap">{r.subtext}</span>}
                </div>
              )}
              <div className="mt-1.5 space-y-1">
                {[r.a, ...(r.b === undefined ? [] : [r.b])].map((v, i) => (
                  <div key={i} className="h-1.5 rounded-full bg-muted">
                    <motion.div
                      className={cn("h-full rounded-full", SERIES[i], v > 0 && "min-w-1.5")}
                      initial={{ width: 0 }}
                      animate={{ width: width(v) }}
                      transition={{ duration: 0.5, ease: "easeOut" }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </MotionConfig>
  );
}

/** Mốc trên cùng của trục: số tròn gần nhất không nhỏ hơn giá trị lớn nhất. */
export function niceTop(peak: number) {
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

export type Segment = { key: string; label: string; value: number; color: string };

/**
 * Thanh mảnh chia phần của một tổng. Không in chữ lên thanh: danh sách ngay bên dưới đã ghi tên và số
 * của từng phần, mỗi dòng có ô màu trùng với phần của nó.
 */
export function SegmentBar({ parts, label }: { parts: Segment[]; label: string }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div
      role="img"
      aria-label={`${label}: ${parts.map((p) => `${p.label} ${num(p.value)}`).join(", ")}`}
      className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
    >
      {shown.map((p) => (
        <span
          key={p.key}
          title={`${p.label}: ${num(p.value)}`}
          className="h-full min-w-1.5"
          style={{ flexGrow: p.value, flexBasis: 0, background: p.color }}
        />
      ))}
    </div>
  );
}

/** Các mốc ngày ghi dưới trục: đầu tháng, rồi cách nhau một tuần. */
const DAY_TICKS = [1, 8, 15, 22, 29];

/**
 * Hàng xuất cộng dồn trong tháng, so với tháng trước: tháng này là đường chính, tháng trước là đường xám làm nền.
 * Rê chuột, chạm hoặc dùng phím mũi tên để đọc số đến từng ngày; số hiện ở dòng chú thích phía trên
 * nên điện thoại không cần rê chuột.
 */
export function PaceChart({ points, names }: { points: PacePoint[]; names: [string, string] }) {
  const [hover, setHover] = useState<number | null>(null);
  const last = Math.max(0, points.findLastIndex((p) => p.now !== null));
  const index = Math.min(hover ?? last, points.length - 1);
  const at = points[index];
  const peak = Math.max(0, ...points.flatMap((p) => [p.now ?? 0, p.before ?? 0]));
  if (!at || peak <= 0)
    return <p className="text-muted-foreground">Hai tháng này chưa có phiếu xuất nào.</p>;

  const top = niceTop(peak);
  const n = points.length;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 0);
  const y = (v: number) => 100 - (v / top) * 100;
  const line = (key: "now" | "before") =>
    points.flatMap((p, i) => (p[key] === null ? [] : [`${x(i)},${y(p[key])}`]));
  const now = line("now");
  const before = line("before");
  const series = [
    { name: names[0], value: at.now, color: "bg-chart-1" },
    { name: names[1], value: at.before, color: "bg-chart-muted" },
  ];

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = box.width > 0 ? (e.clientX - box.left) / box.width : 0;
    setHover(Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1)))));
  };
  const key = (e: ReactKeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (step) setHover(Math.max(0, Math.min(n - 1, index + step)));
    else if (e.key === "Home") setHover(0);
    else if (e.key === "End") setHover(n - 1);
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  };

  return (
    <figure>
      <figcaption>
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1" aria-live="polite">
          <dt className="sr-only">Ngày</dt>
          <dd className="basis-full font-semibold">Đến ngày {at.day}</dd>
          {series.map((s) => (
            <div key={s.name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("h-0.5 w-3.5 rounded-full", s.color)} />
              <dt className="text-muted-foreground">{s.name}</dt>
              <dd className="font-medium">{s.value === null ? "chưa tới" : compactMoney(s.value)}</dd>
            </div>
          ))}
        </dl>
      </figcaption>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-1.5">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Ngày đang xem trên biểu đồ hàng xuất cộng dồn"
          aria-valuemin={1}
          aria-valuemax={n}
          aria-valuenow={at.day}
          aria-valuetext={`Đến ngày ${at.day}: ${series
            .map((s) => `${s.name} ${s.value === null ? "chưa tới" : money(s.value)}`)
            .join(", ")}`}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          onKeyDown={key}
          onBlur={() => setHover(null)}
          className="relative h-36 cursor-crosshair touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
        >
          {[0, 50, 100].map((v) => (
            <span
              key={v}
              aria-hidden="true"
              className={cn("absolute inset-x-0 h-px", v === 100 ? "bg-input" : "bg-border")}
              style={{ top: `${v}%` }}
            />
          ))}
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {now.length > 1 && (
              <polygon
                points={`${now.join(" ")} ${now.at(-1)!.split(",")[0]},100 ${now[0].split(",")[0]},100`}
                className="fill-chart-1/10"
              />
            )}
            {[
              { pts: before, stroke: "stroke-chart-muted" },
              { pts: now, stroke: "stroke-chart-1" },
            ].map(
              (l) =>
                l.pts.length > 1 && (
                  <polyline
                    key={l.stroke}
                    points={l.pts.join(" ")}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className={l.stroke}
                  />
                ),
            )}
          </svg>
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground/25"
            style={{ left: `${x(index)}%` }}
          />
          {series.map(
            (s) =>
              s.value !== null && (
                <span
                  key={s.name}
                  aria-hidden="true"
                  className={cn(
                    "absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card",
                    s.color,
                  )}
                  style={{ left: `${x(index)}%`, top: `${y(s.value)}%` }}
                />
              ),
          )}
        </div>
        <div
          aria-hidden="true"
          className="-my-1.5 flex h-[calc(9rem+0.75rem)] flex-col justify-between text-end text-[11px] leading-3 text-muted-foreground"
        >
          {[top, top / 2, 0].map((v) => (
            <span key={v}>{compactMoney(v)}</span>
          ))}
        </div>
        <div aria-hidden="true" className="relative h-4 text-xs text-muted-foreground">
          {DAY_TICKS.filter((d) => d <= n).map((d) => (
            <span
              key={d}
              className={cn("absolute top-0", d > 1 && "-translate-x-1/2")}
              style={{ left: `${x(d - 1)}%` }}
            >
              {d}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
