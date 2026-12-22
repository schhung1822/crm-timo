"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { KanbanIcon, PlusIcon, TableIcon, UserRoundIcon } from "lucide-react";
import {
  Confirm,
  DetailDialog,
  goldButton,
  PageTitle,
  Picker,
  SearchInput,
  useLast,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { colorCode } from "@/lib/colors";
import { date, fold, matches } from "@/lib/format";
import { addPhotos, PhotoDrafts } from "@/components/app/photo-gallery";
import { addProof, isWaiting, moveOrder, needsProof, stageLabel } from "@/lib/orders";
import { staffName, useStaff } from "@/lib/staff";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { useReadOnly } from "@/components/app/access";
import { toast } from "@/lib/toast";
import type { Order, Stage } from "@/lib/types";
import { Board } from "./board";
import { OrderDetail } from "./order-detail";
import { OrderFormDialog, type FormTarget } from "./order-form";
import { OrderSlipDialog } from "./order-slip";
import { ReceiveDialog, type ReceiveTarget } from "./receive";
import { OrderTable } from "./table";

export function OrdersView() {
  const data = useData();
  const readOnly = useReadOnly();
  const [view, setView] = useState<"board" | "table">("board");
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState(0);
  const [paletteId, setPaletteId] = useState(0);
  // -1 = mọi người, 0 = chưa giao cho ai, còn lại là mã tài khoản
  const [staffFilter, setStaffFilter] = useState(-1);
  const me = useSessionUser();
  const staff = useStaff();
  const ownOnly = !!me?.ownOrdersOnly;
  const [openId, setOpenId] = useState<number | null>(null);
  const [target, setTarget] = useState<FormTarget | null>(null);
  const [pending, setPending] = useState<{ order: Order; to: Stage } | null>(null);
  const [receiving, setReceiving] = useState<ReceiveTarget | null>(null);
  // Đơn vừa lên xong: hiện phiếu điện tử ngay để gửi khách.
  const [slipId, setSlipId] = useState<number | null>(null);
  // Ảnh xác minh chọn sẵn trong hộp hỏi chuyển trạng thái.
  const [proof, setProof] = useState<File[]>([]);
  // Mở từ trang Tổng quan: bật sẵn chi tiết đúng đơn đó.
  const router = useRouter();
  const params = useSearchParams();
  const fromLink = params.get("don");
  const [applied, setApplied] = useState<string | null>(null);
  if (fromLink !== applied) {
    setApplied(fromLink);
    if (fromLink) setOpenId(Number(fromLink));
  }
  // Mở từ hồ sơ khách ("Lên đơn cho khách này"): bật sẵn form đơn mới điền tên khách đó.
  // Chờ tới khi sổ có khách này rồi mới mở, vì sổ có thể chưa tải xong.
  const forCustomer = readOnly ? null : params.get("khach");
  const [appliedCustomer, setAppliedCustomer] = useState<string | null>(null);
  if (forCustomer !== appliedCustomer) {
    const c = forCustomer ? data.customers.find((x) => x.id === Number(forCustomer)) : null;
    if (!forCustomer || c) {
      setAppliedCustomer(forCustomer);
      if (c) setTarget({ stage: "new", customerId: c.id });
    }
  }
  // Mở từ nút "Lên đơn" ở Tổng quan: bật sẵn form đơn mới.
  const wantsNew = !readOnly && params.get("moi") === "1";
  const [appliedNew, setAppliedNew] = useState(false);
  if (wantsNew !== appliedNew) {
    setAppliedNew(wantsNew);
    if (wantsNew) setTarget({ stage: "new" });
  }
  const closeDetail = () => {
    setOpenId(null);
    if (fromLink) router.replace("/dat-hang");
  };
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setApplied(null);
      setAppliedCustomer(null);
      setAppliedNew(false);
      setOpenId(null);
      setTarget(null);
      setPending(null);
      setReceiving(null);
      setSlipId(null);
    },
    [],
  );

  const open = data.orders.find((o) => o.id === openId);
  const detail = useLast(open);
  // Nhãn đang lọc có thể vừa bị xoá.
  const activeLabel = data.labels.some((l) => l.id === label) ? label : 0;
  // Màu đang lọc có thể vừa bị xoá khỏi danh sách.
  const wantedColor = data.palette.find((c) => c.id === paletteId);
  // Người đang lọc: những ai có đơn, cộng tài khoản đang hoạt động.
  const staffIds = [
    ...new Set([
      ...(staff ?? []).filter((s) => s.active).map((s) => s.id),
      ...data.orders.flatMap((o) => (o.staffId === null ? [] : [o.staffId])),
    ]),
  ];
  const activeStaff = staffFilter > 0 && !staffIds.includes(staffFilter) ? -1 : staffFilter;
  const orders = data.orders.filter(
    (o) =>
      (!activeLabel || o.labels.includes(activeLabel)) &&
      (activeStaff === -1 || (o.staffId ?? 0) === activeStaff) &&
      (!wantedColor || o.lines.some((l) => fold(l.color) === fold(wantedColor.name))) &&
      matches(
        query,
        o.customer,
        o.no,
        date(o.date),
        o.note,
        ...(ownOnly ? [] : [staffName(staff, o.staffId)]),
        ...o.lines.flatMap((l) => [l.product, l.color]),
      ),
  );

  // Bấm, chọn hay kéo thả đều phải xác nhận, để lỡ tay thì đơn không đổi trạng thái.
  const askMove = (id: number, to: Stage) => {
    const order = data.orders.find((o) => o.id === id);
    if (!order || order.stage === to) return;
    // Hàng vừa về thì kiểm và nhập kho luôn, thay cho câu hỏi xác nhận.
    const arriving =
      to === "arrived" && isWaiting(order) && !data.rolls.some((r) => r.orderId === id);
    setProof([]);
    if (arriving) setReceiving({ order, move: true });
    else setPending({ order, to });
  };
  const move = ({ order, to }: { order: Order; to: Stage }) => {
    const moved = attempt((d) => moveOrder(d, order.id, to));
    if (!moved) return;
    toast(`${moved.customer}: đã chuyển sang ${stageLabel(to)}.`);
    if (needsProof(to) && proof.length)
      void addPhotos(proof, (d, ids) => addProof(d, order.id, to, ids));
  };
  const asked = useLast(pending);
  const confirmMove = asked && (
    <Confirm
      open={!!pending}
      onOpenChange={(next) => !next && setPending(null)}
      title={`Chuyển trạng thái đơn ${asked.order.no}?`}
      body={`${asked.order.customer}: từ “${stageLabel(asked.order.stage)}” sang “${stageLabel(asked.to)}”.`}
      action="Chuyển"
      cancel="Huỷ"
      variant="default"
      onConfirm={() => move(asked)}
    >
      {needsProof(asked.to) && (
        <div>
          <p className="mb-1.5 font-medium">
            Ảnh xác minh <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
          </p>
          <PhotoDrafts files={proof} onChange={setProof} />
        </div>
      )}
    </Confirm>
  );
  const dialogs = (
    <>
      {confirmMove}
      <ReceiveDialog target={receiving} onClose={() => setReceiving(null)} />
    </>
  );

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
          {!readOnly && (
            <Button className={cn("h-10", goldButton)} onClick={() => setTarget({ stage: "new" })}>
              <PlusIcon />
              Thêm đơn
            </Button>
          )}
        </div>
      </PageTitle>

      {ownOnly && (
        <p
          role="note"
          className="mb-4 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground"
        >
          <UserRoundIcon className="size-4 shrink-0" />
          Bạn đang thấy các đơn do bạn phụ trách. Đơn của nhân viên khác được ẩn theo cài đặt của
          chủ xưởng.
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput
          label="Tìm khách, mã hàng, màu"
          value={query}
          onChange={setQuery}
          className="min-w-0 basis-full sm:max-w-sm sm:basis-0 sm:flex-1"
        />
        {data.palette.length > 0 && (
          <Picker
            label="Lọc theo màu"
            value={wantedColor ? wantedColor.id : 0}
            onChange={setPaletteId}
            options={[
              { value: 0, label: "Mọi màu" },
              ...[...data.palette]
                .sort((a, b) => a.code - b.code)
                .map((c) => ({
                  value: c.id,
                  label: `${colorCode(c)} ${c.name}`,
                })),
            ]}
            className="w-36 sm:w-44"
          />
        )}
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
        {!ownOnly && (
          <Picker
            label="Lọc theo người phụ trách"
            value={activeStaff}
            onChange={setStaffFilter}
            options={[
              { value: -1, label: "Mọi người" },
              { value: 0, label: "Chưa giao" },
              ...staffIds.map((id) => ({
                value: id,
                label: staffName(staff, id) || "…",
              })),
            ]}
            className="w-32 sm:w-44"
          />
        )}
      </div>

      {view === "board" ? (
        <Board
          orders={orders}
          onOpen={setOpenId}
          onMove={askMove}
          onAdd={(stage) => setTarget({ stage })}
        />
      ) : (
        <OrderTable orders={orders} onOpen={setOpenId} onMove={askMove} />
      )}

      <DetailDialog
        open={!!open}
        onClose={closeDetail}
        className="sm:max-w-[min(88rem,calc(100vw-4rem))]"
      >
        {detail && (
          <OrderDetail
            key={detail.id}
            order={detail}
            onMove={(stage) => askMove(detail.id, stage)}
            onEdit={() => setTarget({ order: detail })}
            onCopy={() => {
              closeDetail();
              setTarget({ copy: detail });
            }}
            onReceive={() => setReceiving({ order: detail, move: false })}
            onClose={closeDetail}
          />
        )}
        {/* Đang xem chi tiết thì hỏi ngay trong popup đó, để trả lời xong popup vẫn mở. */}
        {open && dialogs}
      </DetailDialog>
      {!open && dialogs}
      <OrderSlipDialog
        order={data.orders.find((o) => o.id === slipId) ?? null}
        fresh
        onClose={() => setSlipId(null)}
      />
      <OrderFormDialog
        target={target}
        onSaved={(order) => setSlipId(order.id)}
        onClose={() => {
          setTarget(null);
          if (forCustomer || wantsNew) router.replace("/dat-hang");
        }}
      />
    </>
  );
}
