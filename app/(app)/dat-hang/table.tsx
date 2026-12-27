"use client";

import { useState } from "react";
import { cn } from "cn";
import { useReadOnly } from "@/components/app/access";
import { useOrderStaff } from "@/lib/staff";
import { Empty, Pager } from "@/components/app/bits";
import { StageDot, StagePicker } from "@/components/app/stage";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { date, money } from "@/lib/format";
import { orderLineText, orderNoText, orderTotal, STAGES } from "@/lib/orders";
import { orderBranchName } from "@/lib/places";
import { useData } from "@/lib/store";
import type { Order, Stage } from "@/lib/types";
import { LabelChips } from "./labels";
import { SlipThumb } from "./order-slip";

const PAGE = 20;
const columns =
  "grid items-center gap-x-5 px-4 lg:grid-cols-[4rem_minmax(0,1.2fr)_6rem_minmax(0,1.6fr)_8rem_8rem_13rem]";

export function OrderTable({
  orders,
  onOpen,
  onMove,
}: {
  orders: Order[];
  onOpen: (id: number) => void;
  onMove: (id: number, stage: Stage) => void;
}) {
  const [stage, setStage] = useState<Stage | "all">("all");
  const [page, setPage] = useState(1);
  const readOnly = useReadOnly();
  const staffOf = useOrderStaff();
  const data = useData();
  const rows = orders
    .filter((o) => stage === "all" || o.stage === stage)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages);
  const shown = rows.slice((at - 1) * PAGE, at * PAGE);

  return (
    <>
      <div className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Tabs
          value={stage}
          onValueChange={(v) => {
            setStage(v as typeof stage);
            setPage(1);
          }}
        >
          <TabsList className="group-data-horizontal/tabs:h-10">
            {[{ id: "all" as const, label: "Tất cả" }, ...STAGES].map((s) => (
              <TabsTrigger key={s.id} value={s.id} className="px-3">
                {s.id !== "all" && <StageDot stage={s.id} />}
                {s.label}
                <span className="text-muted-foreground">
                  {s.id === "all" ? orders.length : orders.filter((o) => o.stage === s.id).length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {shown.length === 0 ? (
        <Empty>Không có đơn nào khớp.</Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          <li
            aria-hidden
            className={cn(
              columns,
              "hidden bg-secondary py-2.5 text-sm font-medium text-secondary-foreground lg:grid",
            )}
          >
            <span>Phiếu</span>
            <span>Khách hàng</span>
            <span>Ngày đặt</span>
            <span>Hàng đặt</span>
            <span className="text-right">Tiền cọc</span>
            <span className="text-right">Tổng tiền</span>
            <span>Trạng thái</span>
          </li>
          {shown.map((o) => {
            const total = orderTotal(o);
            return (
              <li
                key={o.id}
                className={cn(
                  columns,
                  "relative grid-cols-[4rem_minmax(0,1fr)_auto] gap-y-3 py-3 text-sm hover:bg-muted/60",
                )}
              >
                {o.lines.length > 0 ? (
                  <SlipThumb order={o} className="max-h-12 w-16 rounded-md border" />
                ) : (
                  <span className="h-12 w-16 rounded-md bg-muted" />
                )}
                <span className="flex min-w-0 flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => onOpen(o.id)}
                    className="truncate text-left text-base font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
                  >
                    {o.customer}
                  </button>
                  <span className="text-muted-foreground">
                    {orderNoText(data, o)}
                    <span className="lg:hidden">, {date(o.date).slice(0, 5)}</span>
                    {orderBranchName(data, o) && <>, {orderBranchName(data, o)}</>}
                    {staffOf(o) && <>, {staffOf(o)}</>}
                  </span>
                  <LabelChips ids={o.labels} />
                </span>
                <span className="hidden lg:block">{date(o.date)}</span>
                <span className="min-w-0 max-lg:order-1 max-lg:col-span-3">
                  {o.lines.map((l, i) => (
                    <span key={i} className="block truncate">
                      {orderLineText(l)}
                    </span>
                  ))}
                  {o.lines.length === 0 && (
                    <span className="text-muted-foreground">Chưa nhập hàng</span>
                  )}
                </span>
                <span className="hidden text-right lg:block">
                  {o.deposit > 0 ? money(o.deposit) : "Không cọc"}
                </span>
                <span className="text-right">
                  {total === null ? (
                    <span className="text-muted-foreground">Chưa đủ số</span>
                  ) : (
                    <span className="font-semibold">{money(total)}</span>
                  )}
                  <span className="block text-muted-foreground lg:hidden">
                    {o.deposit > 0 ? `cọc ${money(o.deposit)}` : "không cọc"}
                  </span>
                </span>
                <div className="relative z-1 max-lg:order-2 max-lg:col-span-3">
                  <StagePicker
                    label={`Trạng thái của ${o.no}`}
                    value={o.stage}
                    onChange={(to) => onMove(o.id, to)}
                    disabled={readOnly}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={at} pages={pages} onChange={setPage}>
        {rows.length} đơn
      </Pager>
    </>
  );
}
