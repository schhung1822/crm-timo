"use client";

import { cn } from "cn";
import { Card, CardContent } from "@/components/ui/card";
import { date, money, month, num } from "@/lib/format";
import { monthEconomics } from "@/lib/profit";
import { useData } from "@/lib/store";

/** Số đơn liệt kê trước khi ghi "còn N đơn nữa". */
const TOP = 8;

const percent = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

/** Doanh thu và lãi tạm tính của các đơn đặt hàng trong tháng, theo giá nhập tệ và tỷ giá. */
export function ProfitSection({ ym }: { ym: string }) {
  const data = useData();
  const m = monthEconomics(data, ym);
  const ranked = [...m.counted].sort((a, b) => b.e.profit! - a.e.profit!);
  const lacking = m.waiting.cost + m.waiting.price + m.waiting.qty;

  return (
    <>
      <h2 className="mt-6 mb-1 font-semibold">Lãi tạm tính theo đơn đặt hàng</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Các đơn đặt trong {month(ym)}: doanh thu theo giá bán, giá vốn theo giá nhập tệ nhân tỷ giá
        của đơn, trừ chi phí khác.
      </p>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border lg:grid-cols-4">
        {[
          { label: "Doanh thu", value: money(m.revenue) },
          { label: "Giá vốn tiền vải", value: money(m.cost) },
          { label: "Chi phí khác", value: money(m.other) },
          {
            label: "Lãi tạm tính",
            value: money(m.profit),
            note: m.margin !== null ? `${percent(m.margin)} doanh thu` : undefined,
            strong: true,
          },
        ].map((f) => (
          <div key={f.label} className="flex min-w-0 flex-col bg-card px-3.5 py-3">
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

      {ranked.length > 0 && (
        <Card size="sm" className="mt-3">
          <CardContent>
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
                    <span className={cn("block font-medium", e.profit! < 0 && "text-destructive")}>
                      {money(e.profit!)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {e.margin !== null ? percent(e.margin) : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {ranked.length > TOP && (
              <p className="mt-2 text-xs text-muted-foreground">
                Còn {ranked.length - TOP} đơn nữa.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
