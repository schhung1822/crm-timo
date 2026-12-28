"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import {
  KanbanIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  TableIcon,
  UserRoundIcon,
} from "lucide-react";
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
import { orderCodeFinder } from "@/lib/fabrics";
import { date, fold, matches } from "@/lib/format";
import { addPhotos, PhotoDrafts, uploadPhotos } from "@/components/app/photo-gallery";
import {
  addProof,
  heldRolls,
  isWaiting,
  moveOrder,
  needsProof,
  paymentProofs,
  stageLabel,
} from "@/lib/orders";
import { deletePhotos } from "@/lib/photos";
import { branchIdOf, branchName, manyBranches, orderBranch } from "@/lib/places";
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
  // 0 = mọi chi nhánh
  const [branchFilter, setBranchFilter] = useState(0);
  // Điện thoại: các ô lọc ẩn sau nút "Lọc" cho đỡ chiếm chỗ.
  const [showFilters, setShowFilters] = useState(false);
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
  // Đang tải ảnh thanh toán lên, trước khi đơn được chuyển sang Hoàn thành.
  const [saving, setSaving] = useState(false);
  // Chặn bấm đúp: nút chỉ khoá sau khi dựng lại, còn ref khoá ngay.
  const uploading = useRef(false);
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

  // Đơn tách đang mở mà vừa gộp vào đơn gốc thì mở tiếp đơn gốc, thay vì đóng popup.
  const picked = data.orders.find((o) => o.id === openId);
  const seen = useLast(picked);
  const open =
    picked ??
    (seen && seen.id === openId && seen.splitFrom !== null
      ? data.orders.find((o) => o.id === seen.splitFrom)
      : undefined);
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
  // Chi nhánh đang lọc có thể vừa bị xoá; chỉ có một chi nhánh thì không lọc.
  const byBranch = manyBranches(data);
  const activeBranch = byBranch && branchIdOf(data, branchFilter) === branchFilter ? branchFilter : 0;
  const colorCodeOf = useMemo(() => orderCodeFinder(data), [data]);
  const orders = data.orders.filter(
    (o) =>
      (!activeLabel || o.labels.includes(activeLabel)) &&
      (!activeBranch || orderBranch(data, o) === activeBranch) &&
      (activeStaff === -1 || (o.staffId ?? 0) === activeStaff) &&
      (!wantedColor || o.lines.some((l) => fold(l.color) === fold(wantedColor.name))) &&
      matches(
        query,
        o.customer,
        o.no,
        date(o.date),
        o.note,
        ...(ownOnly ? [] : [staffName(staff, o.staffId)]),
        ...(byBranch ? [branchName(data, o.branchId)] : []),
        ...o.lines.flatMap((l) => [l.product, colorCodeOf(l), l.color]),
      ),
  );

  const hasFilters = data.palette.length > 0 || data.labels.length > 0 || !ownOnly || byBranch;
  const filtering = [!!wantedColor, !!activeLabel, activeStaff !== -1, !!activeBranch].filter(
    Boolean,
  ).length;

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
  const move = async ({ order, to }: { order: Order; to: Stage }) => {
    // Sang Hoàn thành: ảnh thanh toán phải lưu được trước, rồi mới chuyển đơn.
    let payment: string[] = [];
    if (to === "done" && proof.length) {
      if (uploading.current) return;
      uploading.current = true;
      setSaving(true);
      const ids = await uploadPhotos(proof);
      setSaving(false);
      uploading.current = false;
      if (!ids) return;
      payment = ids;
    }
    const moved = attempt((d) => moveOrder(d, order.id, to, { payment }));
    if (!moved) return void deletePhotos(payment).catch(() => {});
    setPending(null);
    // Đơn tách về cùng trạng thái với phần kia thì đã gộp, `moved` là đơn sau khi gộp.
    const joined = moved.no !== order.no ? ` Các đơn tách đã gộp lại thành ${moved.no}.` : "";
    toast(`${moved.customer}: đã chuyển sang ${stageLabel(to)}.${joined}`);
    if (needsProof(to) && proof.length)
      void addPhotos(proof, (d, ids) => addProof(d, moved.id, to, ids));
  };
  const asked = useLast(pending);
  // Sang Hoàn thành mà đơn chưa có ảnh thanh toán thì bắt buộc đính ảnh ngay trong hộp hỏi.
  const paying = asked?.to === "done";
  const current = asked && data.orders.find((o) => o.id === asked.order.id);
  const mustProve = paying && !!current && paymentProofs(current).length === 0;
  const stillHeld = paying ? heldRolls(data, asked.order.id).length : 0;
  const confirmMove = asked && (
    <Confirm
      open={!!pending}
      onOpenChange={(next) => !next && !saving && setPending(null)}
      title={`Chuyển trạng thái đơn ${asked.order.no}?`}
      body={`${asked.order.customer}: từ “${stageLabel(asked.order.stage)}” sang “${stageLabel(asked.to)}”.`}
      action="Chuyển"
      cancel="Huỷ"
      variant="default"
      disabled={mustProve && proof.length === 0}
      busy={saving}
      keepOpen
      onConfirm={() => void move(asked)}
    >
      {stillHeld > 0 && (
        <p role="note" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          Còn {stillHeld} cây đang giữ cho đơn này mà chưa xuất. Hoàn thành thì các cây đó trở về hàng
          bán tự do. Nếu khách trả tiền trước khi lấy hàng, hãy huỷ: xuất hàng cho khách xong rồi mới
          chuyển sang Hoàn thành.
        </p>
      )}
      {paying ? (
        <div>
          <p className="mb-1.5 font-medium">
            Ảnh xác minh thanh toán{" "}
            <span className="font-normal text-muted-foreground">
              {mustProve ? "(bắt buộc)" : "(đơn đã có ảnh, thêm nếu cần)"}
            </span>
          </p>
          <PhotoDrafts files={proof} onChange={setProof} />
        </div>
      ) : (
        needsProof(asked.to) && (
          <div>
            <p className="mb-1.5 font-medium">
              Ảnh xác minh <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
            </p>
            <PhotoDrafts files={proof} onChange={setProof} />
          </div>
        )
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
              {/* Điện thoại rất hẹp: chỉ còn dấu cộng, để tên trang và cái chuông còn chỗ. */}
              <span className="max-[22rem]:sr-only">Thêm đơn</span>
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

      <div className="mb-3 flex flex-wrap gap-2 md:mb-4">
        <SearchInput
          label="Tìm khách, mã hàng, màu"
          value={query}
          onChange={setQuery}
          className="min-w-0 flex-1 basis-0 md:max-w-sm"
        />
        {hasFilters && (
          <Button
            variant="outline"
            className="h-10 bg-card md:hidden"
            aria-expanded={showFilters}
            aria-controls="order-filters"
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontalIcon />
            Lọc
            {filtering > 0 && (
              <span className="min-w-5 rounded-full bg-primary px-1 text-center text-xs text-primary-foreground tabular-nums">
                {filtering}
              </span>
            )}
          </Button>
        )}
        <div
          id="order-filters"
          className={cn("flex w-full gap-2 md:contents", !showFilters && "max-md:hidden")}
        >
        {byBranch && (
          <Picker
            label="Lọc theo chi nhánh"
            value={activeBranch}
            onChange={setBranchFilter}
            options={[
              { value: 0, label: "Mọi chi nhánh" },
              ...data.branches.map((b) => ({ value: b.id, label: b.name })),
            ]}
            className="min-w-0 flex-1 md:w-44 md:flex-none"
          />
        )}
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
            className="min-w-0 flex-1 md:w-44 md:flex-none"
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
            className="min-w-0 flex-1 md:w-44 md:flex-none"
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
            className="min-w-0 flex-1 md:w-44 md:flex-none"
          />
        )}
        </div>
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
            onOpen={setOpenId}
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
