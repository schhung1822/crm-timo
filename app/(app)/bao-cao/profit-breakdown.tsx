"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "cn";
import { ChevronDownIcon } from "lucide-react";
import { useCanSee } from "@/components/app/access";
import { Picker } from "@/components/app/bits";
import type { DocRef } from "@/components/app/documents";
import { Button } from "@/components/ui/button";
import { colorText } from "@/lib/fabrics";
import { compactMoney, date, kgNum, money, num } from "@/lib/format";
import { manyBranches } from "@/lib/places";
import {
  profitGroups,
  profitSum,
  type LineEconomics,
  type MonthProfit,
  type ProfitDim,
  type ProfitDoc,
  type ProfitGroup,
  type ProfitSum,
} from "@/lib/profit";
import { useData } from "@/lib/store";
import type { Data } from "@/lib/types";

/** Số dòng hiện sẵn trước khi bấm xem tất cả. */
const TOP = 8;

const percent = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

const DIMS: { value: ProfitDim; label: string }[] = [
  { value: "fabric", label: "Mã vải" },
  { value: "color", label: "Từng màu" },
  { value: "customer", label: "Khách hàng" },
  { value: "doc", label: "Đơn, phiếu" },
  { value: "supplier", label: "Nhà cung cấp" },
  { value: "branch", label: "Chi nhánh" },
];

type Sort = "profit" | "loss" | "margin" | "revenue";

const SORTS: { value: Sort; label: string; by: (s: ProfitSum) => number }[] = [
  { value: "profit", label: "Lãi nhiều trước", by: (s) => -s.profit },
  { value: "loss", label: "Lãi ít, lỗ trước", by: (s) => s.profit },
  { value: "margin", label: "Tỷ lệ lãi thấp trước", by: (s) => s.margin ?? -Infinity },
  { value: "revenue", label: "Doanh thu cao trước", by: (s) => -s.revenue },
];

const amountText = (s: Pick<ProfitSum, "kg" | "m">) =>
  [s.kg > 0 && `${kgNum(s.kg)} kg`, s.m > 0 && `${kgNum(s.m)} m`].filter(Boolean).join(", ");

/** "3 đơn, 2 phiếu": số chứng từ góp vào một nhóm. */
const docCount = (docs: ProfitDoc[]) => {
  const orders = docs.filter((x) => x.kind === "order").length;
  return [
    orders > 0 && `${num(orders)} đơn`,
    docs.length > orders && `${num(docs.length - orders)} phiếu`,
  ]
    .filter(Boolean)
    .join(", ");
};

/** Màu của một dòng như xưởng gọi: "W101, 05 Xanh đậu". */
const lineName = (d: Data, l: LineEconomics) =>
  [l.product?.code ?? l.text, colorText(d, l.product, l.color)].filter(Boolean).join(", ");

const flags = (x: ProfitDoc) =>
  [
    !x.settled && "dự kiến",
    x.provisional && "tỷ giá chưa chốt",
    x.estimated && "số ký ước tính",
    x.assumed && "giá nhập ước tính",
  ].filter(Boolean);

/** Lãi của tháng chia theo mã vải, màu, khách, chứng từ, nhà cung cấp, chi nhánh. Bấm một dòng để xem cách tính. */
export function ProfitBreakdown({
  m,
  ownOnly,
  onOpen,
}: {
  m: MonthProfit;
  ownOnly: boolean;
  onOpen: (doc: DocRef) => void;
}) {
  const data = useData();
  const [dim, setDim] = useState<ProfitDim>("fabric");
  const [sort, setSort] = useState<Sort>("profit");
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const by = SORTS.find((s) => s.value === sort)!.by;
  const groups = profitGroups(data, m.docs, dim).sort((a, b) => by(a.sum) - by(b.sum));
  const customer = (id: number) =>
    data.customers.find((c) => c.id === id)?.name ?? "Khách đã xoá";

  const note = (g: ProfitGroup) => {
    if (dim === "doc")
      return [customer(g.docs[0].customerId), date(g.docs[0].date), ...flags(g.docs[0])].join(", ");
    return [amountText(g.sum), docCount(g.docs)].filter(Boolean).join(", ");
  };

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="font-semibold max-sm:w-full sm:mr-auto">Lãi theo từng nhóm</h3>
        <Picker
          label="Chia lãi theo"
          value={dim}
          onChange={(v) => {
            setDim(v);
            setOpen(null);
            setAll(false);
          }}
          options={DIMS.filter((x) => x.value !== "branch" || (manyBranches(data) && !ownOnly))}
          className="w-40 max-sm:w-auto max-sm:flex-1"
        />
        <Picker
          label="Xếp theo"
          value={sort}
          onChange={setSort}
          options={SORTS}
          className="w-48 max-sm:w-auto max-sm:flex-1"
        />
      </div>
      {groups.length === 0 ? (
        <p className="text-muted-foreground">
          Tháng này chưa có đơn hay phiếu nào đủ giá bán và giá nhập để tính lãi.
        </p>
      ) : (
        <>
          <div
            aria-hidden="true"
            className={cn(ROW, "py-1.5 text-xs text-muted-foreground max-md:hidden")}
          >
            <span>{DIMS.find((x) => x.value === dim)!.label}</span>
            <span className="text-right">Doanh thu</span>
            <span className="text-right">Tổng chi phí</span>
            <span className="text-right">Lãi</span>
            <span className="text-right">Tỷ lệ</span>
            <span />
          </div>
          <ul className="divide-y border-t">
            {(all ? groups : groups.slice(0, TOP)).map((g) => (
              <li key={g.key}>
                <button
                  type="button"
                  aria-expanded={open === g.key}
                  onClick={() => setOpen(open === g.key ? null : g.key)}
                  className={cn(
                    ROW,
                    "w-full py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{g.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{note(g)}</span>
                  </span>
                  <span className="text-right whitespace-nowrap max-md:hidden">
                    {num(g.sum.revenue)}
                  </span>
                  <span className="text-right whitespace-nowrap text-muted-foreground max-md:hidden">
                    {num(g.sum.cost + g.sum.shipping + g.sum.other)}
                  </span>
                  <span
                    className={cn(
                      "text-right font-semibold whitespace-nowrap",
                      g.sum.profit < 0 && "text-destructive",
                    )}
                  >
                    <span className="md:hidden">{compactMoney(g.sum.profit)}</span>
                    <span className="max-md:hidden">{num(g.sum.profit)}</span>
                    <span className="block text-xs font-normal text-muted-foreground md:hidden">
                      {g.sum.margin === null ? "–" : percent(g.sum.margin)}
                    </span>
                  </span>
                  <span className="text-right max-md:hidden">
                    {g.sum.margin === null ? "–" : percent(g.sum.margin)}
                  </span>
                  <ChevronDownIcon
                    className={cn(
                      "size-4 text-muted-foreground transition-transform",
                      open === g.key && "rotate-180",
                    )}
                  />
                </button>
                {open === g.key && <Detail g={g} dim={dim} onOpen={onOpen} />}
              </li>
            ))}
          </ul>
          {groups.length > TOP && (
            <Button
              variant="ghost"
              className="mt-1 h-10 w-full"
              onClick={() => setAll((x) => !x)}
            >
              {all ? "Thu gọn" : `Xem tất cả ${num(groups.length)} dòng`}
            </Button>
          )}
        </>
      )}
    </>
  );
}

const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 px-1 text-sm tabular-nums md:grid-cols-[minmax(0,1fr)_8rem_8rem_8rem_4rem_1rem]";

/** Cách ra số lãi của một nhóm: từng khoản, bình quân một ký hoặc mét, rồi các đơn, phiếu hoặc dòng hàng góp vào. */
function Detail({
  g,
  dim,
  onOpen,
}: {
  g: ProfitGroup;
  dim: ProfitDim;
  onOpen: (doc: DocRef) => void;
}) {
  const data = useData();
  const s = g.sum;
  const one = dim === "doc" ? g.docs[0] : null;
  // Bình quân chỉ có nghĩa khi cả nhóm cùng một đơn vị.
  const unit = s.kg > 0 && !s.m ? "kg" : s.m > 0 && !s.kg ? "m" : null;
  const each = (n: number) => `${num(Math.round(n / (unit === "m" ? s.m : s.kg)))} đ`;
  const spent = s.cost + s.shipping + s.other;
  return (
    <div className="mb-3 grid gap-x-8 gap-y-4 rounded-lg bg-muted/50 p-3 text-sm md:grid-cols-2">
      <dl className="grid grid-cols-[1fr_auto] content-start gap-y-1 tabular-nums [&_dd]:text-right [&_dt]:text-muted-foreground">
        <dt>Doanh thu</dt>
        <dd>{money(s.revenue)}</dd>
        {s.returned > 0 && (
          <>
            <dt className="pl-3">đã trừ hàng trả, giảm trừ</dt>
            <dd className="text-muted-foreground">{money(s.returned)}</dd>
          </>
        )}
        <dt>Tiền vải</dt>
        <dd>{money(s.cost)}</dd>
        <dt>Cước vận chuyển</dt>
        <dd>{money(s.shipping)}</dd>
        <dt>Chi phí khác</dt>
        <dd>{money(s.other)}</dd>
        <dt className="font-semibold text-foreground!">Lãi tạm tính</dt>
        <dd className={cn("font-semibold", s.profit < 0 && "text-destructive")}>{money(s.profit)}</dd>
        {unit && (
          <>
            <dt className="mt-1.5">Bình quân mỗi {unit}</dt>
            <dd className="mt-1.5">
              bán {each(s.revenue)}
              <span className="block">vốn {each(spent)}</span>
              <span className="block font-medium">lãi {each(s.profit)}</span>
            </dd>
          </>
        )}
      </dl>
      <div className="min-w-0">
        <p className="mb-1 text-xs text-muted-foreground">
          {one ? "Từng dòng hàng" : "Các đơn, phiếu góp vào"}
        </p>
        <ul className="divide-y tabular-nums">
          {one
            ? one.lines.map((l, i) => (
                <li key={i} className="flex items-baseline gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate">
                    {lineName(data, l)}
                    {l.amount ? (
                      <span className="text-muted-foreground">
                        , {kgNum(l.amount)} {l.per}
                      </span>
                    ) : null}
                  </span>
                  <span className={cn("shrink-0", (l.profit ?? 0) < 0 && "text-destructive")}>
                    {l.profit === null ? "chưa có giá nhập" : money(l.profit)}
                  </span>
                </li>
              ))
            : [...g.docs]
                .map((x) => {
                  const mine = new Set(g.lines);
                  return { x, sum: profitSum(x.lines.filter((l) => mine.has(l))) };
                })
                .sort((a, b) => b.sum.profit - a.sum.profit)
                .slice(0, TOP)
                .map(({ x, sum }) => (
                  <li key={x.key} className="flex items-baseline gap-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate">
                      <OpenDoc x={x} onOpen={onOpen}>
                        {x.no}
                      </OpenDoc>
                      <span className="text-muted-foreground">
                        {", "}
                        {[
                          dim === "customer"
                            ? date(x.date)
                            : (data.customers.find((c) => c.id === x.customerId)?.name ??
                              "Khách đã xoá"),
                          amountText(sum),
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                    <span className={cn("shrink-0", sum.profit < 0 && "text-destructive")}>
                      {money(sum.profit)}
                    </span>
                  </li>
                ))}
        </ul>
        {!one && g.docs.length > TOP && (
          <p className="mt-1 text-xs text-muted-foreground">
            Còn {num(g.docs.length - TOP)} đơn, phiếu nữa. Chọn &quot;Đơn, phiếu&quot; để xem hết.
          </p>
        )}
        {one && (
          <p className="mt-2">
            <OpenDoc x={one} onOpen={onOpen}>
              {one.kind === "order" ? `Mở đơn ${one.no}` : `Mở phiếu ${one.no}`}
            </OpenDoc>
          </p>
        )}
      </div>
    </div>
  );
}

/** Mở đơn đặt hàng ở trang Đặt hàng, hoặc mở phiếu xuất, phiếu giảm trừ ngay tại chỗ. */
function OpenDoc({
  x,
  onOpen,
  children,
}: {
  x: ProfitDoc;
  onOpen: (doc: DocRef) => void;
  children: ReactNode;
}) {
  const sees = useCanSee();
  const link = "font-medium underline underline-offset-3 outline-none focus-visible:ring-2 focus-visible:ring-ring";
  if (x.kind === "order")
    return sees("orders") ? (
      <Link href={`/dat-hang?don=${x.id}`} className={link}>
        {children}
      </Link>
    ) : (
      <span className="font-medium">{children}</span>
    );
  return (
    <button
      type="button"
      className={cn(link, "cursor-pointer")}
      onClick={() => onOpen({ kind: x.kind === "slip" ? "slip" : "return", id: x.id })}
    >
      {children}
    </button>
  );
}

const REASON = {
  cost: "chưa có giá nhập",
  price: "chưa có giá bán",
  qty: "chưa đủ số ký hoặc mét",
} as const;

/** Đơn, phiếu còn thiếu số liệu nên chưa vào lãi, kèm lý do để bổ sung. */
export function LackingList({
  docs,
  onOpen,
}: {
  docs: ProfitDoc[];
  onOpen: (doc: DocRef) => void;
}) {
  const data = useData();
  const [all, setAll] = useState(false);
  if (!docs.length)
    return <p className="text-muted-foreground">Mọi đơn, phiếu trong tháng đều đã tính được lãi.</p>;
  return (
    <>
      <p className="mb-1 text-xs text-muted-foreground">
        Bổ sung giá nhập ở Chốt giá nhập trong chi tiết đơn, hoặc ghi giá nhập cho mã vải ở Bảng thông tin
        vải.
      </p>
      <ul className="divide-y">
        {(all ? docs : docs.slice(0, TOP)).map((x) => {
          const lines = x.lines.filter((l) =>
            x.missing === "qty"
              ? l.amount === null
              : x.missing === "price"
                ? l.revenue === null
                : l.cost === null,
          );
          const names = [...new Set(lines.map((l) => l.product?.code ?? l.text))].join(", ");
          const sold = lines.reduce((n, l) => n + (l.revenue ?? 0), 0);
          return (
            <li key={x.key} className="flex items-baseline gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <OpenDoc x={x} onOpen={onOpen}>
                    {x.no}
                  </OpenDoc>
                  {", "}
                  {data.customers.find((c) => c.id === x.customerId)?.name ?? "Khách đã xoá"}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {names && `${names}: `}
                  {REASON[x.missing!]}
                </span>
              </span>
              {sold > 0 && (
                <span className="shrink-0 text-xs text-muted-foreground">bán {compactMoney(sold)}</span>
              )}
            </li>
          );
        })}
      </ul>
      {docs.length > TOP && (
        <Button variant="ghost" className="mt-1 h-10 w-full" onClick={() => setAll((v) => !v)}>
          {all ? "Thu gọn" : `Xem tất cả ${num(docs.length)} đơn, phiếu`}
        </Button>
      )}
    </>
  );
}
