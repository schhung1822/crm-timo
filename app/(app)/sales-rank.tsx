"use client";

import Link from "next/link";
import { ArrowRightIcon, TrophyIcon } from "lucide-react";
import { RankBars } from "@/components/app/charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { compactMoney, money, num } from "@/lib/format";
import { ranked, useSalesBoard } from "@/lib/staff";

/** Số người hiện trên bảng; người đang xem đứng ngoài nhóm này thì được nối thêm ở cuối. */
const TOP = 5;

/** Bảng xếp hạng bán hàng của tháng ở trang Tổng quan: doanh số các đơn đặt trong tháng theo người phụ trách. */
export function SalesRankCard({ ym }: { ym: string }) {
  const board = useSalesBoard(ym);
  const list = board ? ranked(board.rows, (r) => r.revenue) : [];
  const at = list.findIndex((x) => x.row.me);
  const mine = at >= 0 ? list[at] : null;
  const shown = mine && at >= TOP ? [...list.slice(0, TOP), mine] : list.slice(0, TOP);
  const leader = list[0]?.rank ? list[0].row : null;
  const none = board?.unassigned;

  // Câu nhắc vị trí của người đang xem, để biết còn cách hạng trên bao nhiêu.
  const standing = !mine
    ? null
    : mine.rank === 1
      ? `Bạn đang dẫn đầu${
          list[1]?.rank ? `, hơn hạng 2 ${compactMoney(mine.row.revenue - list[1].row.revenue)}` : ""
        }.`
      : mine.rank
        ? `Bạn đang hạng ${mine.rank}, còn cách hạng ${mine.rank - 1} ${compactMoney(
            list[at - 1].row.revenue - mine.row.revenue,
          )}.`
        : leader
          ? `Bạn chưa có doanh số tháng này. Hạng 1 đang có ${compactMoney(leader.revenue)}.`
          : "Chưa ai có doanh số tháng này. Lên đơn đầu tiên để dẫn đầu.";

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2">
            <TrophyIcon className="size-4 shrink-0 text-gold" />
            <span className="truncate">Xếp hạng bán hàng tháng {Number(ym.slice(5, 7))}</span>
          </h2>
          <Link
            href="/bao-cao"
            className="inline-flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Báo cáo
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!board ? (
          <p className="text-muted-foreground">Đang tải bảng xếp hạng…</p>
        ) : board.failed ? (
          <p className="text-muted-foreground">Chưa tải được bảng xếp hạng. Thử tải lại trang.</p>
        ) : list.length === 0 ? (
          <p className="text-muted-foreground">
            Chưa có tài khoản Bán hàng nào và chưa đơn nào trong tháng được giao người phụ trách.
          </p>
        ) : (
          <RankBars
            rows={shown.map(({ row, rank }) => ({
              key: row.staffId,
              rank,
              name: row.name,
              tag: row.me ? "Bạn" : undefined,
              highlight: row.me,
              text: compactMoney(row.revenue),
              title: money(row.revenue),
              note: row.orders ? `${num(row.orders)} đơn` : "chưa có đơn",
              a: row.revenue,
            }))}
          />
        )}
        {standing && <p className="mt-2 font-medium">{standing}</p>}
        <p className="mt-2 border-t pt-2.5 text-xs text-muted-foreground">
          Doanh số là giá bán các đơn đặt trong tháng, ghi cho người phụ trách đơn.
          {none &&
            ` ${num(none.orders)} đơn (${compactMoney(none.revenue)}) chưa giao người phụ trách nên chưa tính cho ai.`}
        </p>
      </CardContent>
    </Card>
  );
}
