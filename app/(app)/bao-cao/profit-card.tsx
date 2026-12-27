"use client";

import { cn } from "cn";
import { MonthColumns, type MonthPoint } from "@/components/app/charts";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { date, money, month, num } from "@/lib/format";
import { monthEconomics } from "@/lib/profit";
import { useData } from "@/lib/store";
import { StaffRanking } from "./staff-card";

/** Số đơn liệt kê trước khi ghi "còn N đơn nữa". */
const TOP = 8;

const percent = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

/**
 * Doanh số và lợi nhuận tạm tính của các đơn đặt hàng trong tháng, theo giá nhập tệ và tỷ giá: số tổng,
 * xếp hạng nhân viên bán hàng, biểu đồ các tháng và lãi từng đơn. Chỉ dành cho người xem được giá nhập.
 */
export function ProfitSection({
  ym,
  months,
  onSelect,
}: {
  ym: string;
  /** Các tháng vẽ trên biểu đồ cột, cũ trước */
  months: string[];
  onSelect: (ym: string) => void;
}) {
  const data = useData();
  const m = monthEconomics(data, ym);
  const ranked = [...m.counted].sort((a, b) => b.e.profit! - a.e.profit!);
  const lacking = m.waiting.cost + m.waiting.price + m.waiting.qty;
  const trend: MonthPoint[] = months.map((x) => {
    const e = x === ym ? m : monthEconomics(data, x);
    return {
      ym: x,
      tick: `T${Number(x.slice(5, 7))}`,
      label: month(x),
      a: e.revenue,
      b: e.profit,
    };
  });

  return (
    <>
      <h2 className="mt-6 mb-1 font-semibold">Doanh số và lợi nhuận theo đơn đặt hàng</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Các đơn đặt trong {month(ym)}: doanh thu theo giá bán, giá vốn theo giá nhập tệ nhân tỷ giá
        của đơn, trừ cước vận chuyển (cũng ghi bằng tệ) và chi phí khác. Lợi nhuận là số tạm tính.
      </p>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border lg:grid-cols-5">
        {[
          { label: "Doanh thu", value: money(m.revenue) },
          { label: "Giá vốn tiền vải", value: money(m.cost) },
          { label: "Cước vận chuyển", value: money(m.shipping) },
          { label: "Chi phí khác", value: money(m.other) },
          {
            label: "Lãi tạm tính",
            value: money(m.profit),
            note: m.margin !== null ? `${percent(m.margin)} doanh thu` : undefined,
            strong: true,
          },
        ].map((f) => (
          <div
            key={f.label}
            // Năm ô trên lưới hai cột: ô lãi đứng một mình thì trải hết hàng.
            className={cn(
              "flex min-w-0 flex-col bg-card px-3.5 py-3",
              f.strong && "max-lg:col-span-2",
            )}
          >
            <dt className="truncate text-xs text-muted-foreground">{f.label}</dt>
            <dd className={cn("mt-1 text-xl leading-tight font-semibold", f.strong && "text-primary")}>
              {f.value}
            </dd>
            {f.note && <dd className="text-xs text-muted-foreground">{f.note}</dd>}
          </div>
        ))}
        <p className="col-span-full bg-card px-3.5 py-2 text-xs text-muted-foreground">
          Tính trên {num(m.counted.length)} đơn đủ số liệu
          {m.provisional > 0 && `, ${num(m.provisional)} đơn dùng tỷ giá chưa chốt`}
          {m.estimated > 0 && `, ${num(m.estimated)} đơn dùng số ký ước tính`}.
          {lacking > 0 && (
            <>
              {" "}
              Chưa tính: {num(lacking)} đơn
              {[
                m.waiting.cost > 0 && `${m.waiting.cost} chưa có giá nhập`,
                m.waiting.price > 0 && `${m.waiting.price} chưa có giá bán`,
                m.waiting.qty > 0 && `${m.waiting.qty} chưa đủ số lượng`,
              ]
                .filter(Boolean)
                .map((t, i) => (i === 0 ? ` (${t}` : `, ${t}`))
                .join("")}
              ).
            </>
          )}
        </p>
      </dl>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
        <Card size="sm">
          <CardContent>
            <h3 className="mb-3 font-semibold">Xếp hạng nhân viên bán hàng</h3>
            <StaffRanking ym={ym} profit />
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <Tabs defaultValue="months" className="gap-3">
              <TabsList className="w-full group-data-horizontal/tabs:h-9">
                <TabsTrigger value="months">Các tháng</TabsTrigger>
                <TabsTrigger value="orders">Lãi từng đơn ({num(ranked.length)})</TabsTrigger>
              </TabsList>
              <TabsContent value="months">
                <MonthColumns
                  points={trend}
                  series={["Doanh thu", "Lãi"]}
                  selected={ym}
                  onSelect={onSelect}
                />
                <p className="mt-3 text-xs text-muted-foreground">
                  Doanh thu và lãi tạm tính của các đơn đủ giá bán và giá nhập, theo tháng đặt hàng.
                  Bấm vào một tháng để xem tháng đó.
                </p>
              </TabsContent>
              <TabsContent value="orders">
                {ranked.length === 0 ? (
                  <p className="text-muted-foreground">
                    {month(ym)} chưa có đơn nào đủ giá bán và giá nhập để tính lãi.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {ranked.slice(0, TOP).map(({ order, e }) => (
                      <li key={order.id} className="flex items-baseline gap-3 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{order.customer}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[
                              order.no,
                              date(order.date),
                              e.provisional && "tỷ giá chưa chốt",
                              e.estimated && "số ký ước tính",
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span
                            className={cn("block font-medium", e.profit! < 0 && "text-destructive")}
                          >
                            {money(e.profit!)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {e.margin !== null ? percent(e.margin) : ""}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {ranked.length > TOP && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Còn {ranked.length - TOP} đơn nữa.
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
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
