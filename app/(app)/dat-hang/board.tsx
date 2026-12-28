"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { useCanSee, useReadOnly } from "@/components/app/access";
import { STAGE_TONE, StageDot } from "@/components/app/stage";
import { Button } from "@/components/ui/button";
import { date, money } from "@/lib/format";
import {
  awaitingPayment,
  heldRolls,
  isWaiting,
  movedAt,
  nextStage,
  orderReady,
  orderSummary,
  STAGES,
} from "@/lib/orders";
import { orderBranchName } from "@/lib/places";
import { COST_PENDING_LABEL, costPending } from "@/lib/profit";
import { orderReturns, returnSize } from "@/lib/queries";
import { useOrderStaff } from "@/lib/staff";
import { useData } from "@/lib/store";
import type { Order, Stage } from "@/lib/types";
import { LabelChips } from "./labels";
import { SlipThumb } from "./order-slip";
import { SplitLines } from "./split-lines";
import { useCardDrag } from "./use-card-drag";

const STEP = 20;

export function Board({
  orders,
  onOpen,
  onMove,
  onAdd,
}: {
  orders: Order[];
  onOpen: (id: number) => void;
  onMove: (id: number, stage: Stage) => void;
  onAdd: (stage: Stage) => void;
}) {
  const data = useData();
  const { board, ghost, drag, over, start } = useCardDrag(onMove);
  // Chỉ được xem: không kéo thả, không chuyển bước, không thêm đơn.
  const readOnly = useReadOnly();
  const staffOf = useOrderStaff();
  /** Nhãn nhỏ trên thẻ: hàng của đơn đã nằm trong kho, hoặc kho có sẵn nên khỏi đặt. */
  const stockNote = (o: Order) => {
    const held = heldRolls(data, o.id).length;
    const back = returnSize(orderReturns(data, o.id).flatMap((r) => r.items));
    const tail = back && `khách trả ${back}`;
    if (held) return [`Trong kho ${held} cây`, tail].filter(Boolean).join(", ");
    if (awaitingPayment(data, o)) return ["Đã xuất hàng", tail].filter(Boolean).join(", ");
    if (back) return `Khách trả ${back}`;
    return isWaiting(o) && orderReady(data, o) ? "Kho có sẵn" : undefined;
  };
  // Nhắc kế toán chốt giá nhập: chỉ người xem được Nhà cung cấp thấy.
  const canSeeCost = useCanSee()("suppliers");
  const costNote = (o: Order) => {
    const pending = canSeeCost ? costPending(data, o) : null;
    return pending ? COST_PENDING_LABEL[pending] : undefined;
  };
  const [limits, setLimits] = useState<Partial<Record<Stage, number>>>({});
  const dragged = drag && orders.find((o) => o.id === drag.id);

  return (
    <>
      {/* Khung bọc để thanh cuộn ngang của bảng chỉ hiện khi rê chuột vào bảng (xem `scroll-quiet` trong globals.css). */}
      <div className="scroll-quiet-host">
        <div
          ref={board}
          className={cn(
            "scroll-quiet -mx-4 flex h-[calc(100dvh-11.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-96 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 md:-mx-8 md:h-[calc(100dvh-12.75rem)] md:px-8",
            !drag && "max-md:snap-x max-md:snap-mandatory",
          )}
        >
          {STAGES.map((stage) => {
            const cards = orders
              .filter((o) => o.stage === stage.id)
              .sort((a, b) => movedAt(b).localeCompare(movedAt(a)) || b.id - a.id);
            const limit = limits[stage.id] ?? STEP;
            return (
              <section
                key={stage.id}
                data-stage={stage.id}
                aria-label={stage.label}
                className={cn(
                  "scroll-quiet-host flex w-[82vw] max-w-80 shrink-0 snap-center flex-col rounded-xl bg-secondary/70 md:w-auto md:max-w-none md:min-w-68 md:flex-1 md:basis-0",
                  drag && over === stage.id && "bg-secondary ring-2 ring-primary ring-inset",
                )}
              >
                <header className="flex min-h-12 items-center gap-2 py-1.5 pr-2 pl-3.5">
                  <StageDot stage={stage.id} />
                  <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{stage.label}</h2>
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                      STAGE_TONE[stage.id].badge,
                    )}
                  >
                    {cards.length}
                  </span>
                  {/* Đơn mới chưa thể Hoàn thành nên cột này không có nút thêm. */}
                  {!readOnly && stage.id !== "done" && (
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={`Thêm đơn vào ${stage.label}`}
                      onClick={() => onAdd(stage.id)}
                    >
                      <PlusIcon />
                    </Button>
                  )}
                </header>
                <ul className="scroll-quiet scroll-quiet-y flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-y-contain px-2 pb-2">
                  {cards.slice(0, limit).map((o) => (
                    <li key={o.id}>
                      <Card
                        order={o}
                        stock={stockNote(o)}
                        cost={costNote(o)}
                        staff={staffOf(o)}
                        onOpen={() => onOpen(o.id)}
                        onMove={readOnly ? undefined : (to) => onMove(o.id, to)}
                        onPointerDown={readOnly ? undefined : (e) => start(e, o.id, o.stage)}
                        className={cn(drag?.id === o.id && "opacity-35")}
                      />
                    </li>
                  ))}
                  {cards.length === 0 && (
                    <li className="px-2 py-6 text-center text-sm text-muted-foreground">
                      Chưa có đơn nào
                    </li>
                  )}
                  {cards.length > limit && (
                    <li>
                      <Button
                        variant="ghost"
                        size="lg"
                        className="w-full"
                        onClick={() => setLimits({ ...limits, [stage.id]: limit + STEP })}
                      >
                        Xem thêm {Math.min(STEP, cards.length - limit)} đơn
                      </Button>
                    </li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      {drag &&
        dragged &&
        createPortal(
          <div
            ref={ghost}
            aria-hidden
            className="pointer-events-none fixed top-0 left-0 z-50 rounded-xl shadow-xl"
            style={{ width: drag.width, transform: `translate(${drag.x}px, ${drag.y}px)` }}
          >
            <Card
              order={dragged}
              stock={stockNote(dragged)}
              cost={costNote(dragged)}
              staff={staffOf(dragged)}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

function Card({
  order: o,
  stock,
  cost,
  className,
  onOpen,
  onMove,
  onPointerDown,
  staff,
}: {
  order: Order;
  stock?: string;
  /** Nhắc việc kế toán: chờ chốt giá nhập hoặc tỷ giá */
  cost?: string;
  /** Tên người phụ trách; không truyền thì không hiện */
  staff?: string | null;
  className?: string;
  onOpen?: () => void;
  onMove?: (stage: Stage) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
}) {
  const next = nextStage(o.stage);
  const summary = orderSummary(o.lines);
  const data = useData();
  const branch = orderBranchName(data, o);
  const deposit = o.deposit > 0 ? `Cọc ${money(o.deposit)}` : "Không cọc";
  return (
    <article
      onPointerDown={onPointerDown}
      onContextMenu={(e) => {
        // Nhấn giữ trên điện thoại là để kéo, không mở menu lưu ảnh.
        if ((e.nativeEvent as PointerEvent).pointerType !== "mouse") e.preventDefault();
      }}
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-sm select-none [-webkit-touch-callout:none]",
        onPointerDown && "md:cursor-grab",
        className,
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left outline-none focus-visible:bg-muted md:cursor-[inherit]"
      >
        {/* Phiếu điện tử là ảnh đại diện của đơn. */}
        {o.lines.length > 0 && <SlipThumb order={o} className="max-h-28 w-full border-b md:max-h-60" />}
        <span className="flex flex-col gap-1 px-3 pt-2 pb-2 md:gap-2 md:pt-2.5">
          <LabelChips ids={o.labels} />
          <span className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate text-base font-semibold">{o.customer}</span>
            <span className="shrink-0 text-muted-foreground">{date(o.date).slice(0, 5)}</span>
          </span>
          {summary && <span className="font-medium">{summary}</span>}
          <SplitLines order={o} summary />
          {stock && (
            <span className="self-start rounded-md bg-gold/30 px-2 py-0.5 text-xs font-semibold text-navy">
              {stock}
            </span>
          )}
          {cost && (
            <span className="self-start rounded-md bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
              {cost}
            </span>
          )}
          {/* Điện thoại: gộp vào một dòng để thẻ thấp, thấy được nhiều đơn hơn. */}
          <span className="text-muted-foreground md:hidden">
            {[branch, staff, deposit].filter(Boolean).join(", ")}
          </span>
          {branch && (
            <span className="truncate text-muted-foreground max-md:hidden">Chi nhánh: {branch}</span>
          )}
          {staff && (
            <span className="truncate text-muted-foreground max-md:hidden">Phụ trách: {staff}</span>
          )}
          <span className="text-muted-foreground max-md:hidden">{deposit}</span>
        </span>
      </button>
      {next && onMove && (
        <div data-no-drag className="px-2 pb-2">
          <Button
            variant="secondary"
            size="lg"
            className="w-full justify-between"
            aria-label={`Chuyển ${o.no} sang ${next.label}`}
            onClick={() => onMove?.(next.id)}
          >
            <span className="truncate">Sang {next.label}</span>
            <ArrowRightIcon />
          </Button>
        </div>
      )}
    </article>
  );
}
