"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { KanbanIcon, PlusIcon, TableIcon } from "lucide-react";
import {
  DetailDialog,
  goldButton,
  PageTitle,
  Picker,
  SearchInput,
  useLast,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { date, matches } from "@/lib/format";
import { moveOrder, stageLabel } from "@/lib/orders";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Stage } from "@/lib/types";
import { Board } from "./board";
import { OrderDetail } from "./order-detail";
import { OrderFormDialog, type FormTarget } from "./order-form";
import { OrderTable } from "./table";

export function OrdersView() {
  const data = useData();
  const [view, setView] = useState<"board" | "table">("board");
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [target, setTarget] = useState<FormTarget | null>(null);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setOpenId(null);
      setTarget(null);
    },
    [],
  );

  const open = data.orders.find((o) => o.id === openId);
  const detail = useLast(open);
  // Nhãn đang lọc có thể vừa bị xoá.
  const activeLabel = data.labels.some((l) => l.id === label) ? label : 0;
  const orders = data.orders.filter(
    (o) =>
      (!activeLabel || o.labels.includes(activeLabel)) &&
      matches(
        query,
        o.customer,
        o.no,
        date(o.date),
        o.note,
        ...o.lines.flatMap((l) => [l.product, l.color]),
      ),
  );

  const move = (id: number, stage: Stage) => {
    const moved = attempt((d) => moveOrder(d, id, stage));
    if (moved) toast(`${moved.customer}: đã chuyển sang ${stageLabel(stage)}.`);
  };

  return (
    <>
      <PageTitle title="Đặt hàng">
        <div className="flex items-center gap-2">
          <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
            <TabsList className="group-data-horizontal/tabs:h-10">
              <TabsTrigger value="board" aria-label="Kanban" className="px-3">
                <KanbanIcon />
                <span className="hidden sm:inline">Kanban</span>
              </TabsTrigger>
              <TabsTrigger value="table" aria-label="Bảng" className="px-3">
                <TableIcon />
                <span className="hidden sm:inline">Bảng</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button className={cn("h-10", goldButton)} onClick={() => setTarget({ stage: "new" })}>
            <PlusIcon />
            Thêm đơn
          </Button>
        </div>
      </PageTitle>

      <div className="mb-4 flex gap-2">
        <SearchInput
          label="Tìm khách, mã hàng, màu"
          value={query}
          onChange={setQuery}
          className="min-w-0 flex-1 sm:max-w-sm"
        />
        {data.labels.length > 0 && (
          <Picker
            label="Lọc theo nhãn"
            value={activeLabel}
            onChange={setLabel}
            options={[
              { value: 0, label: "Mọi nhãn" },
              ...data.labels.map((l) => ({ value: l.id, label: l.name })),
            ]}
            className="w-32 sm:w-44"
          />
        )}
      </div>

      {view === "board" ? (
        <Board
          orders={orders}
          onOpen={setOpenId}
          onMove={move}
          onAdd={(stage) => setTarget({ stage })}
        />
      ) : (
        <OrderTable orders={orders} onOpen={setOpenId} onMove={move} />
      )}

      <DetailDialog open={!!open} onClose={() => setOpenId(null)} className="sm:max-w-5xl">
        {detail && (
          <OrderDetail
            key={detail.id}
            order={detail}
            onMove={(stage) => move(detail.id, stage)}
            onEdit={() => setTarget({ order: detail })}
            onClose={() => setOpenId(null)}
          />
        )}
      </DetailDialog>
      <OrderFormDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}
