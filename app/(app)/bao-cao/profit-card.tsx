"use client";

import { cn } from "cn";
import { MonthColumns, type MonthPoint } from "@/components/app/charts";
import type { DocRef } from "@/components/app/documents";
import { Card, CardContent } from "@/components/ui/card";
import { compactMoney, money, month, num } from "@/lib/format";
import { monthProfit, profitIndex, type MonthProfit, type ProfitSum } from "@/lib/profit";
import { useData } from "@/lib/store";
import { LackingList, ProfitBreakdown } from "./profit-breakdown";
import { StaffRanking } from "./staff-card";

const percent = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

/**
 * Lợi nhuận tạm tính của tháng: cách ra số lãi, biểu đồ các tháng, lãi chia theo mã vải, màu, khách, đơn, nhà cung cấp,
 * chi nhánh, xếp hạng nhân viên và những đơn còn thiếu số liệu. Chỉ dành cho người xem được giá nhập.
 */
export function ProfitSection({
  ym,
  months,
  ownOnly,
  onSelect,
  onOpen,
}: {
  ym: string;
  /** Các tháng vẽ trên biểu đồ cột, cũ trước */
  months: string[];
  /** Người xem chỉ thấy đơn của mình: số theo chi nhánh không đủ nên không cho chọn */
  ownOnly: boolean;
  onSelect: (ym: string) => void;
  /** Mở phiếu xuất hoặc phiếu trả hàng */
  onOpen: (doc: DocRef) => void;
}) {
  const data = useData();
  const index = profitIndex(data);
  const m = monthProfit(data, ym, index);
  const trend: MonthPoint[] = months.map((x) => {
    const { total } = x === ym ? m : monthProfit(data, x, index);
    return {
      ym: x,
      tick: `T${Number(x.slice(5, 7))}`,
      label: month(x),
      a: total.revenue,
      b: total.profit,
    };
  });

  return (
    <>
      <h2 className="mt-6 mb-1 font-semibold">Lợi nhuận tạm tính</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Các đơn đặt trong {month(ym)} và các phiếu bán thẳng, không theo đơn nào, xuất trong tháng.
      </p>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Card size="sm">
          <CardContent>
            <h3 className="mb-3 font-semibold">Cách tính lãi</h3>
            <Statement m={m} />
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <h3 className="mb-3 font-semibold">Các tháng</h3>
            <MonthColumns
              points={trend}
              series={["Doanh thu", "Lãi"]}
              selected={ym}
              onSelect={onSelect}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              Chỉ gồm hàng đã tính được lãi. Bấm vào một tháng để xem tháng đó.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card size="sm" className="mt-3">
        <CardContent>
          <ProfitBreakdown key={ym} m={m} ownOnly={ownOnly} onOpen={onOpen} />
        </CardContent>
      </Card>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
        <Card size="sm">
          <CardContent>
            <h3 className="mb-3 font-semibold">Xếp hạng nhân viên bán hàng</h3>
            <StaffRanking ym={ym} profit />
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <h3 className="mb-1 font-semibold">Chưa tính được lãi ({num(m.lacking.length)})</h3>
            <LackingList key={ym} docs={m.lacking} onOpen={onOpen} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

const ROWS: { label: string; pick: (s: ProfitSum) => number; minus?: boolean }[] = [
  { label: "Tiền bán hàng", pick: (s) => s.revenue + s.returned },
  { label: "Hàng trả, giảm trừ", pick: (s) => s.returned, minus: true },
  { label: "Tiền vải", pick: (s) => s.cost, minus: true },
  { label: "Cước vận chuyển", pick: (s) => s.shipping, minus: true },
  { label: "Chi phí khác", pick: (s) => s.other, minus: true },
];

/** Bảng từ tiền bán xuống lãi, tách phần theo đơn và phần bán thẳng. Điện thoại ghi số gọn. */
function Statement({ m }: { m: MonthProfit }) {
  const columns = [
    { label: "Theo đơn", sum: m.orders },
    { label: "Bán thẳng", sum: m.direct },
    { label: "Tổng", sum: m.total },
  ];
  const amount = (n: number, minus = false) => {
    const sign = n !== 0 && minus !== n < 0 ? "−" : "";
    return (
      <span title={money(minus ? -n : n)}>
        {sign}
        <span className="sm:hidden">{compactMoney(Math.abs(n))}</span>
        <span className="max-sm:hidden">{num(Math.abs(n))}</span>
      </span>
    );
  };
  const notes = [
    m.provisional > 0 && `${num(m.provisional)} đơn dùng tỷ giá chưa chốt`,
    m.estimated > 0 && `${num(m.estimated)} đơn dùng số ký ước tính`,
    m.assumed > 0 && `${num(m.assumed)} đơn, phiếu ước giá nhập theo kho hoặc Bảng thông tin vải`,
  ].filter(Boolean);
  return (
    <>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="pb-1.5 text-left font-normal">
              <span className="max-sm:hidden">Đơn vị: đồng</span>
            </th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className="pb-1.5 pl-2 text-right font-normal">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y border-y">
          {ROWS.map((r) => (
            <tr key={r.label}>
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                {r.label}
              </th>
              {columns.map((c, i) => (
                <td
                  key={c.label}
                  className={cn("py-2 pl-2 text-right whitespace-nowrap", i === 2 && "font-medium")}
                >
                  {amount(r.pick(c.sum), r.minus)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" className="pt-2.5 text-left">
              Lãi tạm tính
            </th>
            {columns.map((c, i) => (
              <td
                key={c.label}
                className={cn(
                  "pt-2.5 pl-2 text-right whitespace-nowrap",
                  c.sum.profit < 0 ? "text-destructive" : i === 2 && "text-primary",
                )}
              >
                {amount(c.sum.profit)}
              </td>
            ))}
          </tr>
          <tr className="text-xs text-muted-foreground">
            <th scope="row" className="pt-0.5 text-left font-normal">
              Trên doanh thu
            </th>
            {columns.map((c) => (
              <td key={c.label} className="pt-0.5 pl-2 text-right">
                {c.sum.margin === null ? "–" : percent(c.sum.margin)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>

      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border ring-1 ring-border">
        {[
          { label: "Lãi hàng đã giao", value: m.settled.profit },
          { label: "Lãi dự kiến, đơn đang chạy", value: m.running.profit },
        ].map((x) => (
          <div key={x.label} className="min-w-0 bg-card px-3 py-2">
            <dt className="text-xs text-muted-foreground">{x.label}</dt>
            <dd
              title={money(x.value)}
              className={cn("text-base font-semibold", x.value < 0 && "text-destructive")}
            >
              {compactMoney(x.value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Tính trên {num(m.counted.length)}/{num(m.docs.length)} đơn, phiếu
        {notes.length > 0 && `; ${notes.join(", ")}`}. Hàng đã giao tính theo phiếu xuất, đã trừ lõi và
        hàng trả. Bán thẳng lấy giá nhập ghi trên từng cây, chưa gồm cước.
      </p>
    </>
  );
}

/** Xếp hạng doanh số theo nhân viên bán hàng, cho người không được xem giá nhập và lãi. */
export function SalesSection({ ym }: { ym: string }) {
  return (
    <>
      <h2 className="mt-6 mb-1 font-semibold">Doanh số theo nhân viên bán hàng</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Giá bán của các đơn đặt trong {month(ym)}, ghi cho người phụ trách đơn.
      </p>
      <Card size="sm" className="max-w-2xl">
        <CardContent>
          <StaffRanking ym={ym} profit={false} />
        </CardContent>
      </Card>
    </>
  );
}
