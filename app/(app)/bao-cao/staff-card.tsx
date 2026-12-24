"use client";

import { useState } from "react";
import { RankBars, type RankRow } from "@/components/app/charts";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compactMoney, money, month, num } from "@/lib/format";
import type { StaffSales } from "@/lib/profit";
import { ranked, useSalesBoard } from "@/lib/staff";

const percent = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

/**
 * Xếp hạng người phụ trách đơn theo doanh số các đơn đặt trong tháng. Có `profit` (người xem được giá nhập)
 * thì vẽ thêm thanh lợi nhuận và cho đổi cách xếp hạng giữa doanh số và lợi nhuận.
 */
export function StaffRanking({ ym, profit }: { ym: string; profit: boolean }) {
  const board = useSalesBoard(ym);
  const [chosen, setChosen] = useState<"revenue" | "profit">("revenue");
  if (!board) return <p className="text-muted-foreground">Đang tải bảng xếp hạng…</p>;
  if (board.failed)
    return <p className="text-muted-foreground">Chưa tải được bảng xếp hạng. Thử tải lại trang.</p>;

  const by = profit ? chosen : "revenue";
  const { rows, unassigned } = board;
  const everyone: StaffSales[] = unassigned ? [...rows, unassigned] : rows;
  const total = everyone.reduce((n, r) => n + r.revenue, 0);
  const costed = everyone.reduce((n, r) => n + r.costed, 0);
  const estimated = everyone.reduce((n, r) => n + r.estimated, 0);
  if (everyone.every((r) => r.orders === 0))
    return <p className="text-muted-foreground">{month(ym)} chưa có đơn đặt hàng nào.</p>;

  const line = (r: StaffSales, rank: number | null, name: string, me = false): RankRow => {
    const gain = r.counted
      ? `lãi ${compactMoney(r.profit)}${r.costed > 0 ? ` (${percent(r.profit / r.costed)})` : ""}`
      : r.orders
        ? "chưa tính được lãi"
        : undefined;
    const sold = `doanh số ${compactMoney(r.revenue)}`;
    return {
      key: r.staffId ?? "none",
      rank,
      name,
      tag: me ? "Bạn" : undefined,
      highlight: me,
      text: by !== "profit" ? compactMoney(r.revenue) : r.counted ? compactMoney(r.profit) : "–",
      title: money(by === "profit" ? r.profit : r.revenue),
      note: [
        r.orders ? `${num(r.orders)} đơn` : "chưa có đơn",
        r.unpriced > 0 && `${num(r.unpriced)} chưa có giá bán`,
        profit &&
          r.counted > 0 &&
          r.counted < r.orders - r.unpriced &&
          `${num(r.counted)} đã tính lãi`,
      ]
        .filter(Boolean)
        .join(", "),
      subtext: !profit
        ? total > 0 && r.revenue > 0
          ? `${Math.round((r.revenue / total) * 100)}% tổng doanh số`
          : undefined
        : by === "profit"
          ? sold
          : gain,
      a: r.revenue,
      b: profit ? r.profit : undefined,
    };
  };

  return (
    <>
      {profit && (
        <Tabs value={by} onValueChange={(v) => setChosen(v as typeof chosen)} className="mb-3">
          <TabsList className="group-data-horizontal/tabs:h-9">
            <TabsTrigger value="revenue">Xếp theo doanh số</TabsTrigger>
            <TabsTrigger value="profit">Xếp theo lợi nhuận</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      <RankBars
        series={profit ? ["Doanh số", "Lợi nhuận"] : undefined}
        rows={[
          ...ranked(rows, (r) => r[by]).map(({ row, rank }) => line(row, rank, row.name, row.me)),
          ...(unassigned ? [line(unassigned, null, "Chưa giao người phụ trách")] : []),
        ]}
      />
      <p className="mt-3 text-xs text-muted-foreground">
        Doanh số là giá bán của các đơn đặt trong {month(ym)}, ghi cho người phụ trách đơn. Tổng{" "}
        {money(total)}
        {profit && costed < total && `, trong đó ${money(costed)} đã đủ giá nhập để tính lãi`}
        {estimated > 0 && `; ${num(estimated)} đơn tính theo số ký ước tính vì hàng chưa về`}.
        {unassigned &&
          " Đơn chưa giao người phụ trách không tính cho ai: mở đơn, bấm Sửa đơn rồi chọn Người phụ trách."}
      </p>
    </>
  );
}
