"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { cn } from "cn";
import {
  ArrowRightIcon,
  CameraIcon,
  CopyIcon,
  FlagIcon,
  HistoryIcon,
  LockIcon,
  Maximize2Icon,
  PackageIcon,
  PackagePlusIcon,
  PencilIcon,
  SplitIcon,
  StickyNoteIcon,
  Trash2Icon,
  TruckIcon,
  Undo2Icon,
  WalletIcon,
  WarehouseIcon,
} from "lucide-react";
import { Confirm, goldButton, Swatch } from "@/components/app/bits";
import { canvas, Chip, KeyFigure, Panel, type Tone } from "@/components/app/panel";
import { MentionInput, MentionText } from "@/components/app/mention-input";
import { StagePicker } from "@/components/app/stage";
import { DocumentDialog, type DocRef } from "@/components/app/documents";
import { useCanEdit, useHasEdit, useSeesCost } from "@/components/app/access";
import { PhotoGallery } from "@/components/app/photo-gallery";
import { mentionable, mentionedIds } from "@/lib/mentions";
import { orderBranchName } from "@/lib/places";
import { staffName, useOrderStaff, useStaff } from "@/lib/staff";
import { ReturnDialog } from "@/components/app/return-dialog";
import { PaymentDialog } from "@/components/app/supplier-dialogs";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle, usePhone } from "@/components/ui/dialog";
import { colorHex } from "@/lib/colors";
import { colorText } from "@/lib/fabrics";
import { date, kg, money, num, sumKg } from "@/lib/format";
import {
  addProof,
  arrivedPart,
  awaitingPayment,
  commentOrder,
  deleteOrder,
  findProduct,
  heldRolls,
  isWaiting,
  billed,
  cnyMoney,
  lineCny,
  lineShipVnd,
  needsProof,
  nextStage,
  orderLineTotal,
  orderPhotoIds,
  orderReady,
  orderSummary,
  orderTotal,
  PAYER_LABEL,
  paymentProofs,
  proofPhotos,
  attachLogPhotos,
  qtyNum,
  removeLogPhoto,
  shipGroups,
  slipDraftOf,
  baseNo,
  splitConflict,
  splitFamily,
  stageLabel,
  UNIT_LABEL,
} from "@/lib/orders";
import { deletePhotos } from "@/lib/photos";
import { lineCostVnd, orderEconomics } from "@/lib/profit";
import { orderReturns, reasonText, returnSize } from "@/lib/queries";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { orderPayable } from "@/lib/suppliers";
import { toast } from "@/lib/toast";
import type { Order, OrderLine, PartyKind, Stage } from "@/lib/types";
import { LabelChips } from "./labels";
import { OrderSlip, OrderSlipDialog, SlipActions, SlipThumb } from "./order-slip";
import { SplitDialog } from "./split-dialog";
import { SplitLines } from "./split-lines";
import { SupplyDialog } from "./supply-dialog";

function time(iso: string) {
  const t = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(t.getDate())}/${p(t.getMonth() + 1)} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

const figures = "grid grid-cols-[1fr_auto] gap-y-1.5 [&_dd]:text-right [&_dt]:text-muted-foreground";

const BALANCE_INK: Record<Tone, string> = {
  due: "text-destructive",
  good: "text-success",
  info: "text-primary",
};

const footButton = "h-10 max-md:h-12 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:text-xs";

/** Hàng của đơn gom theo mã vải: mỗi mã một khối, bên trong là từng màu với số lượng, giá bán và thành tiền. */
function OrderItems({ order }: { order: Order }) {
  const data = useData();
  return (
    <ul className="flex flex-col gap-2">
      {shipGroups(order.lines).map((g, at) => {
        const product = findProduct(data, g.product);
        return (
          <li key={at} className="overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/6 ring-inset">
            <div className="flex min-w-0 items-center gap-2 px-3 py-2">
              <Chip className="shrink-0 bg-primary text-primary-foreground">
                {g.product || "Chưa ghi mã"}
              </Chip>
              <span className="min-w-0 truncate text-muted-foreground">{product?.fabric}</span>
            </div>
            <ul className="mx-1 mb-1 divide-y rounded-md bg-card">
              {g.lines.map((i) => {
                const l = order.lines[i];
                const sum = orderLineTotal(l);
                const measured = l.unit !== l.per && l.actual > 0;
                return (
                  <li key={i} className="flex items-start justify-between gap-3 px-2.5 py-2">
                    <span className="flex min-w-0 items-start gap-2.5">
                      <Swatch hex={colorHex(data, l.color)} className="mt-0.5 size-4.5" />
                      <span className="min-w-0">
                        <span className="font-semibold">
                          {colorText(data, product, l.color) || "Không ghi màu"}
                        </span>
                        <span className="block text-muted-foreground">
                          {[
                            l.qty > 0 && `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}`,
                            measured && `${qtyNum(l.actual)} ${l.per}`,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                          {l.price > 0 && ` × ${num(l.price)} đ/${l.per}`}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      {sum !== null ? (
                        <span className="font-semibold text-primary">{money(sum)}</span>
                      ) : (
                        <Chip tone="plain">
                          {l.price > 0 ? `Chờ số ${l.per === "kg" ? "ký" : "mét"}` : "Chưa có giá"}
                        </Chip>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

/** Tiền vải và cước của từng dòng bằng tệ, để so với bảng kê của hai bên; dưới là đơn giá tệ và số quy ra đồng. */
function CostTable({ order: o }: { order: Order }) {
  const data = useData();
  const cell = (l: OrderLine, kind: PartyKind) => {
    const cny = kind === "shipping" ? l.shipCny : l.costCny;
    const vnd =
      kind === "shipping" ? lineShipVnd(data, o, l) : cny > 0 ? lineCostVnd(data, o, l) : l.cost;
    if (vnd <= 0)
      return <span className="text-muted-foreground">{kind === "shipping" ? "—" : "Chưa có"}</span>;
    const total = lineCny(l, kind);
    return (
      <>
        {total !== null && <span className="block font-medium">{cnyMoney(total)}</span>}
        <span className="block text-xs text-muted-foreground">
          {cny > 0 && (
            <span className={cn("block", total === null && "text-sm text-foreground")}>
              {cnyMoney(cny)}/{l.per}
            </span>
          )}
          {num(vnd)} đ/{l.per}
        </span>
      </>
    );
  };
  return (
    <table className="w-full [&_td]:py-1.5 [&_td]:align-top [&_td:not(:first-child)]:text-right [&_th]:pb-1 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:not(:first-child)]:text-right">
      <thead>
        <tr>
          <th className="text-left">Hàng</th>
          <th>Tiền vải (¥)</th>
          <th>Cước (¥)</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gold/30">
        {o.lines.map((l, i) => {
          const amount = billed(l);
          return (
            <tr key={i}>
              <td className="pr-2">
                <span className="font-medium">{l.product}</span>{" "}
                {colorText(data, findProduct(data, l.product), l.color)}
                <span className="block text-xs text-muted-foreground">
                  {amount ? `${qtyNum(amount)} ${l.per}` : `Chờ số ${l.per === "kg" ? "ký" : "mét"} thực về`}
                </span>
              </td>
              <td className="whitespace-nowrap">{cell(l, "fabric")}</td>
              <td className="pl-3 whitespace-nowrap">{cell(l, "shipping")}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Khoản phải trả của đơn cho nhà cung cấp hoặc đơn vị vận chuyển. */
function Payable({
  name,
  note,
  label,
  empty,
  sums,
}: {
  name: string;
  note: string;
  label: string;
  /** Ghi thay số tiền khi đơn chưa có giá */
  empty: string;
  sums: ReturnType<typeof orderPayable>;
}) {
  // Có đủ giá tệ thì thêm cột tệ, là số bên kia ghi trên bảng kê.
  const both = sums.cny !== null && sums.paidCny !== null && sums.leftCny !== null;
  const about = (n: number) => `${sums.paid > 0 && n > 0 ? "≈ " : ""}${cnyMoney(n)}`;
  return (
    <div className="border-t border-gold/30 pt-3">
      <p className="mb-1.5">
        <span className="font-semibold">{name}</span>{" "}
        <span className="text-muted-foreground">({note})</span>
      </p>
      <dl
        className={cn(
          "grid gap-x-3 gap-y-1.5 [&_dd]:text-right [&_dd]:whitespace-nowrap [&_dt]:text-muted-foreground",
          both ? "grid-cols-[1fr_auto_auto]" : "grid-cols-[1fr_auto]",
        )}
      >
        <dt>{label}</dt>
        {both && <dd className="font-medium">{cnyMoney(sums.cny!)}</dd>}
        <dd>{sums.cost === null ? "Chờ số ký thực về" : sums.cost ? money(sums.cost) : empty}</dd>
        <dt>Đã trả</dt>
        {both && <dd>{about(sums.paidCny!)}</dd>}
        <dd>{money(sums.paid)}</dd>
        {sums.byCustomer > 0 && (
          <dd className="col-span-full text-muted-foreground">
            {[
              sums.byShop > 0 && `xưởng ứng ${money(sums.byShop)}`,
              `khách trả ${money(sums.byCustomer)}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </dd>
        )}
        {sums.left !== null && sums.cost !== 0 && (
          <>
            <dt>{sums.left < 0 ? "Trả dư" : "Còn phải trả"}</dt>
            {both && (
              <dd className={cn("font-semibold", sums.left > 0 && "text-destructive")}>
                {about(Math.abs(sums.leftCny!))}
              </dd>
            )}
            <dd className={cn("font-semibold", sums.left > 0 && "text-destructive")}>
              {money(Math.abs(sums.left))}
            </dd>
          </>
        )}
      </dl>
      {both && sums.paid > 0 && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Phiếu chi ghi bằng đồng; số tệ có dấu ≈ đổi theo tỷ giá của đơn.
        </p>
      )}
    </div>
  );
}

export function OrderDetail({
  order: o,
  onMove,
  onEdit,
  onCopy,
  onReceive,
  onOpen,
  onClose,
}: {
  order: Order;
  onMove: (stage: Stage) => void;
  onEdit: () => void;
  /** Lên đơn mới với khách và hàng giống đơn này */
  onCopy: () => void;
  onReceive: () => void;
  /** Mở chi tiết một đơn khác: đơn vừa tách ra, hoặc đơn cùng nhóm tách */
  onOpen: (id: number) => void;
  onClose: () => void;
}) {
  const data = useData();
  const [asking, setAsking] = useState(false);
  const [splitting, setSplitting] = useState(false);
  // Đang ghi một lần trả: tiền vải cho nhà cung cấp ("fabric") hoặc cước cho đơn vị vận chuyển ("shipping").
  const [paying, setPaying] = useState<PartyKind | null>(null);
  const [supplying, setSupplying] = useState(false);
  const can = useCanEdit();
  const hasEdit = useHasEdit();
  // Giá nhập, cước và lãi: nhân viên bán hàng và thủ kho không thấy, máy chủ cũng không gửi cho họ.
  const seesCosts = useSeesCost();
  const who = useOrderStaff()(o);
  const edit = can("orders");
  const [doc, setDoc] = useState<DocRef | null>(null);
  const [returning, setReturning] = useState(false);
  const [text, setText] = useState("");
  // Nhắc tên trong nhật ký: những người mở được đơn này, trừ chính người đang ghi.
  const me = useSessionUser();
  const staff = useStaff();
  const taggable = useMemo(
    () => mentionable(staff ?? [], o.staffId, me?.id ?? null),
    [staff, o.staffId, me?.id],
  );
  // Điện thoại: phiếu thu gọn thành khung 16:9 ở đầu, bấm vào mới mở phiếu đầy đủ.
  const phone = usePhone();
  const [slipOpen, setSlipOpen] = useState(false);
  const next = nextStage(o.stage);
  const total = orderTotal(o);
  const eco = orderEconomics(data, o);

  const held = heldRolls(data, o.id);
  // Hàng mới về một phần thì nhắc tách phần đã về thành đơn riêng, để khách thanh toán trước.
  const partial = edit && arrivedPart(data, o) !== null;
  const family = splitFamily(data, o);
  // Các đơn tách đã cùng bước mà khác nhà cung cấp, tỷ giá… thì không tự gộp được: nói rõ vì sao.
  const conflict = family.length > 0 ? splitConflict([o, ...family]) : null;
  const slips = data.slips.filter((s) => s.orderId === o.id);
  const customer = data.customers.find((c) => c.id === o.customerId);
  const shipped = slips.reduce((n, s) => n + s.total, 0);
  // Khách chỉ trả được hàng đã xuất, nên nút trả hàng có từ lúc đơn có phiếu xuất tới cả sau khi hoàn thành.
  const returns = orderReturns(data, o.id);
  const returned = returns.reduce((n, r) => n + r.amount, 0);
  const canReturn = slips.length > 0 && !!customer && hasEdit("debt");
  const open = o.stage !== "done";
  // Kho có hàng cho đơn: cây đã về đang giữ, hoặc hàng bán tự do trùng mã và màu.
  const exportable = open && slipDraftOf(data, o).length > 0;
  const ready = held.length > 0 || (isWaiting(o) && orderReady(data, o));
  // Đã xuất hết hàng đang giữ: việc còn lại là thu tiền, không nhắc xuất tiếp.
  const unpaid = awaitingPayment(data, o);
  const paid = paymentProofs(o);
  // Ô ảnh ở đầu chỉ để nhắc việc còn thiếu: chụp xong thì ảnh nằm ở Nhật ký và ô biến mất.
  // Ba bước Báo đơn, Đã gom, Đã về chờ thanh toán có ảnh xác minh của bước, không bắt buộc. Ảnh xác minh
  // thanh toán thì đính trong hộp hỏi lúc chuyển sang Hoàn thành; ở đây chỉ còn ô bổ sung cho đơn đã hoàn
  // thành mà chưa có ảnh (đơn hoàn thành từ trước khi có quy định này).
  const wantsProof = edit && needsProof(o.stage) && !proofPhotos(o, o.stage).length;
  const wantsPayment = o.stage === "done" && paid.length === 0;
  const supplier = data.suppliers.find((s) => s.id === o.supplierId);
  const payable = orderPayable(data, o);
  const carrier = data.suppliers.find((s) => s.id === o.carrierId);
  const freight = orderPayable(data, o, "shipping");
  // Cách ra lãi tạm tính của đơn, cùng số với trang Báo cáo. Đứng sau các khoản phải trả, vì lãi đã trừ cả tiền vải lẫn
  // cước, và đơn lấy hàng trong kho không có nhà cung cấp cũng có lãi. Chỉ người xem được giá nhập mới thấy.
  const profitRows = (
    <>
      {o.fxRate > 0 && (
        <>
          <dt>Tỷ giá</dt>
          <dd>
            {num(o.fxRate)} đ/¥
            <span className="block text-muted-foreground">
              {o.fxFinal ? "Theo số thực trả" : "Tạm tính, chưa chốt"}
            </span>
          </dd>
        </>
      )}
      {eco.profit !== null && (
        <>
          <dt>Doanh thu</dt>
          <dd>
            {money(eco.revenue!)}
            {eco.settled && slips.length > 0 && (
              <span className="block text-muted-foreground">Theo phiếu xuất, đã trừ hàng trả</span>
            )}
          </dd>
          <dt>Tiền vải</dt>
          <dd>{money(eco.cost!)}</dd>
          {eco.shipping > 0 && (
            <>
              <dt>Cước vận chuyển</dt>
              <dd>{money(eco.shipping)}</dd>
            </>
          )}
        </>
      )}
      {o.otherCost > 0 && (
        <>
          <dt>Chi phí khác</dt>
          <dd>{money(o.otherCost)}</dd>
        </>
      )}
    </>
  );
  const branch = orderBranchName(data, o);
  const hasProfitRows = o.fxRate > 0 || o.otherCost > 0 || eco.profit !== null;
  const hasCosts =
    !!supplier || !!carrier || hasProfitRows || o.lines.some((l) => l.cost > 0 || l.shipCny > 0);
  // Con số chính của đơn: đã xuất hàng thì là tiền hàng đã xuất, chưa thì là phần khách còn phải trả sau cọc.
  const balance: { label: string; value: number; tone: Tone } | null = slips.length
    ? {
        label: returned > 0 ? "Tiền hàng sau khi trả" : "Đã xuất cho khách",
        value: shipped - returned,
        tone: o.stage === "done" ? "good" : "info",
      }
    : total === null
      ? null
      : {
          // Đơn đã hoàn thành là khách đã trả đủ, nên không ghi "còn phải thu" nữa.
          label: total < o.deposit ? "Cọc dư" : open ? "Còn phải thu" : "Tiền hàng sau khi trừ cọc",
          value: Math.abs(total - o.deposit),
          tone: open && total > o.deposit ? "due" : "good",
        };

  return (
    <>
      <DialogHeader className="border-b p-4 pr-12 max-md:gap-1 max-md:px-3 max-md:pt-1 max-md:pb-2.5">
        <DialogTitle className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-lg font-semibold">
          {o.customer}
          <Chip className="text-sm">{o.no}</Chip>
        </DialogTitle>
        <DialogDescription>
          Đặt ngày {date(o.date)}
          {customer?.phone && (
            <>
              {", "}
              <a
                className="font-medium text-primary underline underline-offset-3"
                href={`tel:${customer.phone.replace(/\s/g, "")}`}
              >
                {customer.phone}
              </a>
            </>
          )}
          {customer?.address && `, ${customer.address}`}
        </DialogDescription>
      </DialogHeader>

      <div
        className={cn(
          canvas,
          "grid min-h-0 items-start gap-4 overflow-y-auto overscroll-contain p-4 max-md:gap-2.5 max-md:p-2.5 md:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]",
        )}
      >
        <div className="flex min-w-0 flex-col gap-3 md:sticky md:top-0">
          {phone ? (
            <button
              type="button"
              aria-label={`Xem phiếu đặt hàng ${o.no} đầy đủ`}
              onClick={() => setSlipOpen(true)}
              className="relative block aspect-5/2 w-full overflow-hidden rounded-xl bg-white text-left shadow-xs ring-1 ring-foreground/6 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <SlipThumb order={o} className="w-full" />
              <span className="absolute inset-x-0 bottom-0 flex justify-center bg-linear-to-t from-white via-white/85 to-transparent pt-8 pb-2">
                <span className="flex items-center gap-1.5 rounded-full bg-foreground/85 px-3 py-1.5 text-xs font-medium text-background">
                  <Maximize2Icon className="size-3.5" />
                  Bấm để xem phiếu đầy đủ
                </span>
              </span>
            </button>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl bg-white shadow-xs ring-1 ring-foreground/6">
                <OrderSlip order={o} />
              </div>
              <SlipActions order={o} />
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 max-md:gap-2.5">
          <Panel title="Trạng thái" icon={FlagIcon} aside={<LabelChips ids={o.labels} />}>
            <div className={cn("grid gap-2", next && edit && "lg:grid-cols-2")}>
              <StagePicker label="Trạng thái" value={o.stage} onChange={onMove} disabled={!edit} />
              {next && edit && (
                <Button className={cn("h-10", goldButton)} onClick={() => onMove(next.id)}>
                  Chuyển sang {next.label}
                  <ArrowRightIcon />
                </Button>
              )}
            </div>
            {(branch || who) && (
              <dl className="flex flex-wrap gap-x-6 gap-y-1 [&_dd]:font-medium [&_dt]:text-muted-foreground [&>div]:flex [&>div]:gap-1.5">
                {branch && (
                  <div>
                    <dt>Chi nhánh</dt>
                    <dd>{branch}</dd>
                  </div>
                )}
                {who && (
                  <div>
                    <dt>Phụ trách</dt>
                    <dd>{who}</dd>
                  </div>
                )}
              </dl>
            )}
            {family.length > 0 && (
              <p className="text-muted-foreground">
                Tách từ {baseNo(o.no)}, cùng với:{" "}
                {family.map((x, i) => (
                  <Fragment key={x.id}>
                    {i > 0 && ", "}
                    <button
                      type="button"
                      onClick={() => onOpen(x.id)}
                      className="rounded-sm font-medium text-primary underline underline-offset-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {x.no}
                    </button>{" "}
                    ({stageLabel(x.stage).toLowerCase()})
                  </Fragment>
                ))}
                {conflict
                  ? `. Chưa tự gộp lại được vì hai bên khác ${conflict}: sửa cho giống nhau rồi mới chuyển về cùng trạng thái.`
                  : ". Khi các đơn được chuyển về cùng một trạng thái thì tự gộp lại."}
              </p>
            )}
            {open && !unpaid && paid.length > 0 && (
              <p className="text-muted-foreground">
                Đã có ảnh xác minh thanh toán, xem ở Nhật ký bên dưới.
              </p>
            )}
          </Panel>

          {wantsProof && (
            <Panel title="Ảnh xác minh" icon={CameraIcon}>
              <p className="-mt-1.5 text-muted-foreground max-md:hidden">
                Cho bước “{stageLabel(o.stage)}”, không bắt buộc. Chụp xong ảnh nằm ở Nhật ký bên dưới.
              </p>
              <PhotoGallery
                key={o.stage}
                title={`${o.no}, ${stageLabel(o.stage)}`}
                photos={[]}
                onAdd={(d, ids) => addProof(d, o.id, o.stage, ids)}
              />
            </Panel>
          )}

          {wantsPayment && (
            <Panel title="Ảnh xác minh thanh toán" icon={CameraIcon}>
              <p className="-mt-1.5 text-muted-foreground">
                Đơn hoàn thành từ trước khi có quy định này nên chưa có ảnh chuyển khoản hay biên nhận
                của khách.
              </p>
              {edit && (
                <PhotoGallery
                  title={`${o.no}, ảnh thanh toán`}
                  photos={[]}
                  onAdd={(d, ids) => addProof(d, o.id, "done", ids)}
                />
              )}
            </Panel>
          )}

          <Panel title="Hàng trong kho" icon={WarehouseIcon}>
            <div className="-mt-1.5">
              <p className="text-muted-foreground">
                {held.length > 0
                  ? `Đã về kho và đang giữ cho đơn này ${held.length} cây, ${kg(sumKg(held.map((r) => r.kg)))}.`
                  : !open
                    ? slips.length
                      ? "Đơn đã giao xong."
                      : "Đơn đã hoàn thành, không có phiếu xuất kho nào gắn với đơn."
                    : unpaid
                      ? paid.length
                        ? "Đã xuất hàng cho khách và đã có ảnh thanh toán, chỉ còn chuyển đơn sang Hoàn thành."
                        : "Đã xuất hàng cho khách, đơn đang chờ khách thanh toán."
                      : ready
                      ? "Kho có sẵn đủ mã và màu của đơn này, xuất được ngay mà không cần đặt nhà cung cấp."
                      : exportable
                        ? "Kho có sẵn một phần hàng của đơn này."
                        : "Kho chưa có hàng của đơn này. Đơn sẽ được đối soát rồi đặt nhà cung cấp."}
              </p>
              {partial && (
                <p className="mt-1.5 text-muted-foreground">
                  Hàng mới về một phần. Tách phần đã về thành đơn riêng để khách thanh toán trước,
                  phần còn lại vẫn chờ hàng ở đơn này.
                </p>
              )}
            </div>
            {slips.length > 0 && (
              <ul className="divide-y rounded-lg bg-muted px-3">
                {slips.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setDoc({ kind: "slip", id: s.id })}
                      className="flex w-full justify-between gap-3 py-2 text-left outline-none hover:underline focus-visible:underline"
                    >
                      <span>
                        Đã xuất phiếu {s.no}, {date(s.date)}
                      </span>
                      <span className="font-semibold text-primary">{money(s.total)}</span>
                    </button>
                  </li>
                ))}
                {returns.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setDoc({ kind: "return", id: r.id })}
                      className="flex w-full justify-between gap-3 py-2 text-left outline-none hover:underline focus-visible:underline"
                    >
                      <span>
                        Khách trả phiếu {r.no}, {date(r.date)}
                        <span className="block text-muted-foreground">
                          {[
                            returnSize(r.items),
                            reasonText(r) || r.note,
                            r.restocked ? "đã về tồn kho" : "không nhập kho",
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      <span className="shrink-0 font-medium whitespace-nowrap text-warning">
                        −{money(r.amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {(open || canReturn) && (
              <div className="flex flex-wrap gap-2">
                {exportable && hasEdit("export") && (
                  <Link
                    href={`/xuat-kho?don=${o.id}`}
                    className={cn(
                      buttonVariants({ variant: ready && !unpaid ? "default" : "outline" }),
                      ready && !unpaid && goldButton,
                      "h-10",
                    )}
                  >
                    <TruckIcon />
                    Xuất cho khách
                  </Link>
                )}
                {canReturn && (
                  <Button variant="outline" className="h-10" onClick={() => setReturning(true)}>
                    <Undo2Icon />
                    Khách trả hàng
                  </Button>
                )}
                {open && edit && (
                  <Button variant="outline" className="h-10" onClick={onReceive}>
                    <PackagePlusIcon />
                    Nhập hàng về
                  </Button>
                )}
                {partial && (
                  <Button variant="outline" className="h-10" onClick={() => setSplitting(true)}>
                    <SplitIcon />
                    Tách phần đã về
                  </Button>
                )}
              </div>
            )}
          </Panel>

          {(o.lines.length > 0 || family.length > 0) && (
            <Panel
              title="Sản phẩm"
              icon={PackageIcon}
              aside={<span className="font-medium text-muted-foreground">{orderSummary(o.lines)}</span>}
            >
              <OrderItems order={o} />
              {family.length > 0 && (
                <div className="rounded-lg border border-dashed px-3 py-2">
                  <SplitLines order={o} className="not-first:mt-2" />
                </div>
              )}
            </Panel>
          )}

          <Panel title="Thanh toán" icon={WalletIcon}>
            <dl className={figures}>
              <dt>{slips.length ? "Tổng tiền tạm tính" : "Tổng tiền"}</dt>
              <dd className="font-medium">
                {total === null ? "Chưa đủ số để tính" : money(total)}
              </dd>
              <dt>Đã cọc</dt>
              <dd className={cn("font-medium", o.deposit > 0 && "text-success")}>
                {o.deposit > 0 ? money(o.deposit) : "Không cọc"}
              </dd>
              {returned > 0 && (
                <>
                  <dt>Đã xuất cho khách</dt>
                  <dd className="font-medium">{money(shipped)}</dd>
                  <dt>Khách trả lại</dt>
                  <dd className="font-medium text-warning">−{money(returned)}</dd>
                </>
              )}
            </dl>
            {balance && <KeyFigure {...balance} value={money(balance.value)} />}
            {(slips.length > 0 || o.deposit > 0) && (
              <p className="text-xs text-muted-foreground">
                {slips.length > 0
                  ? "Tiền hàng tính theo phiếu xuất, đã trừ lõi. Số khách còn nợ xem ở Công nợ."
                  : "Tiền cọc đã ghi vào công nợ của khách."}
              </p>
            )}
          </Panel>

          {seesCosts && (hasCosts || can("suppliers")) && (
            <Panel
              title="Giá vốn và lãi"
              icon={LockIcon}
              tone="private"
              aside={<span className="text-xs text-warning">Chỉ quản lý và kế toán thấy</span>}
            >
              {o.lines.some((l) => l.cost > 0 || l.costCny > 0 || l.shipCny > 0) && (
                <CostTable order={o} />
              )}
              {supplier ? (
                <Payable
                  name={supplier.name}
                  note={`Nhà cung cấp, ${PAYER_LABEL[o.payer].toLowerCase()}`}
                  label="Tiền vải nhập"
                  empty="Chưa ghi giá nhập"
                  sums={payable}
                />
              ) : (
                can("suppliers") && (
                  <p className="text-muted-foreground">
                    Chưa chọn nhà cung cấp. Điền khi xác nhận đơn với nhà cung cấp: giá nhập và cước
                    vận chuyển bằng tệ, tỷ giá.
                  </p>
                )
              )}
              {carrier && (
                <Payable
                  name={carrier.name}
                  note="Đơn vị vận chuyển"
                  label="Cước vận chuyển"
                  empty="Chưa ghi cước"
                  sums={freight}
                />
              )}
              {hasProfitRows && <dl className={cn(figures, "border-t border-gold/30 pt-3")}>{profitRows}</dl>}
              {eco.profit !== null && (
                <KeyFigure
                  label="Lãi tạm tính"
                  tone={eco.profit < 0 ? "due" : "good"}
                  value={
                    <>
                      {money(eco.profit)}
                      {eco.margin !== null && (
                        <span className="ml-1.5 text-sm font-medium">
                          {(eco.margin * 100).toFixed(1).replace(".", ",")}%
                        </span>
                      )}
                    </>
                  }
                  note={[
                    eco.estimated && "số ký ước tính",
                    eco.provisional && "tỷ giá chưa chốt",
                    eco.assumed && "giá nhập ước tính",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                />
              )}
              {can("suppliers") && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="h-10 bg-card"
                    onClick={() => setSupplying(true)}
                  >
                    {supplier ? "Sửa giá nhập, cước, tỷ giá" : "Chốt giá nhập, cước và tỷ giá"}
                  </Button>
                  {supplier && (
                    <Button
                      variant="outline"
                      className="h-10 bg-card"
                      onClick={() => setPaying("fabric")}
                    >
                      Trả tiền nhà cung cấp
                    </Button>
                  )}
                  {carrier && (
                    <Button
                      variant="outline"
                      className="h-10 bg-card"
                      onClick={() => setPaying("shipping")}
                    >
                      Trả cước vận chuyển
                    </Button>
                  )}
                </div>
              )}
            </Panel>
          )}

          {o.note && (
            <Panel title="Mô tả" icon={StickyNoteIcon}>
              <p className="whitespace-pre-wrap">{o.note}</p>
            </Panel>
          )}

          <Panel title="Nhật ký" icon={HistoryIcon}>
            {edit && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const mentions = mentionedIds(text, taggable);
                  const ok = attempt((d) => {
                    commentOrder(d, o.id, text, { authorId: me?.id, mentions });
                    return true;
                  });
                  if (!ok) return;
                  setText("");
                  if (mentions.length)
                    toast(
                      `Đã ghi chú. ${taggable
                        .filter((p) => mentions.includes(p.id))
                        .map((p) => p.name)
                        .join(", ")} sẽ nhận thông báo.`,
                    );
                }}
              >
                <MentionInput
                  aria-label="Thêm ghi chú"
                  placeholder={taggable.length ? "Thêm ghi chú, gõ @ để nhắc tên" : "Thêm ghi chú"}
                  value={text}
                  onChange={setText}
                  people={taggable}
                />
                <Button type="submit" variant="outline" className="h-10">
                  Ghi
                </Button>
              </form>
            )}
            {edit && (
              <div>
                <p className="mb-1.5 text-muted-foreground">
                  Đính kèm ảnh vào nhật ký: phiếu giấy, tin nhắn của khách, ảnh hàng.
                </p>
                <PhotoGallery
                  className="grid-cols-6 sm:grid-cols-8"
                  title={`${o.no}, ảnh đính kèm`}
                  photos={[]}
                  onAdd={(d, ids) => attachLogPhotos(d, o.id, ids)}
                />
              </div>
            )}
            <ol className="flex flex-col divide-y">
              {o.log.toReversed().map((x, i) => (
                <li key={o.log.length - i} className="flex gap-3 py-2 last:pb-0">
                  <time dateTime={x.at} className="w-24 shrink-0 text-muted-foreground">
                    {time(x.at)}
                  </time>
                  <span className="min-w-0 flex-1 wrap-break-word">
                    {x.proof === "done"
                      ? "Ảnh xác minh thanh toán"
                      : x.proof
                        ? `Ảnh xác minh “${stageLabel(x.proof)}”`
                      : !x.stage
                        ? (
                            <>
                              {x.authorId !== undefined && staffName(staff, x.authorId) && (
                                <span className="font-medium">{staffName(staff, x.authorId)}: </span>
                              )}
                              <MentionText
                                text={x.text ?? ""}
                                people={(staff ?? [])
                                  .filter((s) => x.mentions?.includes(s.id))
                                  .map((s) => ({ id: s.id, name: s.displayName }))}
                                me={me?.id}
                              />
                            </>
                          )
                        : i === o.log.length - 1
                          ? `Tạo đơn ở cột ${stageLabel(x.stage)}`
                          : `Chuyển sang ${stageLabel(x.stage)}`}
                    {x.photos && !x.photos.length && " (đã xoá)"}
                    {!!x.photos?.length && (
                      <PhotoGallery
                        className="mt-1.5"
                        title={`${o.no}, ${x.proof === "done" ? "ảnh thanh toán" : x.proof ? stageLabel(x.proof) : "ảnh đính kèm"}`}
                        photos={x.photos}
                        onRemove={edit ? (d, id) => removeLogPhoto(d, o.id, id) : undefined}
                      />
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      {/* Nằm ngoài vùng cuộn nên luôn thấy. Điện thoại: một hàng nút đều nhau, biểu tượng trên chữ ngắn. */}
      {edit && (
        <div className="flex shrink-0 gap-2 items-center border-t bg-card p-3 max-md:gap-1.5 max-md:px-2 max-md:py-1.5 md:justify-end md:px-4">
          <Button
            variant="destructive"
            className={cn(footButton, "max-md:order-last")}
            aria-label="Xoá đơn"
            onClick={() => setAsking(true)}
          >
            <Trash2Icon />
            {phone ? "Xoá" : "Xoá đơn"}
          </Button>
          <p className="mx-3 mr-auto min-w-0 max-md:hidden">
            <span className="block">
              Tổng tiền <b>{total === null ? "chưa đủ số" : money(total)}</b>
            </span>
            {balance && (
              <span className="block max-lg:hidden">
                {balance.label}{" "}
                <b className={BALANCE_INK[balance.tone]}>{money(balance.value)}</b>
              </span>
            )}
          </p>
          <Button
            variant="outline"
            className={footButton}
            aria-label="Đặt lại như đơn này"
            onClick={onCopy}
          >
            <CopyIcon />
            {phone ? "Đặt lại" : "Đặt lại như đơn này"}
          </Button>
          {open && o.lines.length > 0 && (
            <Button
              variant="outline"
              className={footButton}
              aria-label="Tách đơn"
              onClick={() => setSplitting(true)}
            >
              <SplitIcon />
              {phone ? "Tách" : "Tách đơn"}
            </Button>
          )}
          <Button className={footButton} aria-label="Sửa đơn" onClick={onEdit}>
            <PencilIcon />
            {phone ? "Sửa" : "Sửa đơn"}
          </Button>
        </div>
      )}

      <DocumentDialog
        doc={doc}
        onClose={() => setDoc(null)}
      />
      {customer && (
        <ReturnDialog
          open={returning}
          onOpenChange={setReturning}
          customer={customer}
          order={o}
          onDone={(next) => {
            setReturning(false);
            setDoc(next);
          }}
        />
      )}
      <OrderSlipDialog order={slipOpen ? o : null} onClose={() => setSlipOpen(false)} />
      <SupplyDialog order={supplying ? o : null} onClose={() => setSupplying(false)} />
      <SplitDialog
        order={splitting ? o : null}
        onClose={() => setSplitting(false)}
        onDone={(id) => {
          setSplitting(false);
          onOpen(id);
        }}
      />
      {supplier && (
        <PaymentDialog
          open={paying === "fabric"}
          onOpenChange={(open) => setPaying(open ? "fabric" : null)}
          supplier={supplier}
          orderId={o.id}
        />
      )}
      {carrier && (
        <PaymentDialog
          open={paying === "shipping"}
          onOpenChange={(open) => setPaying(open ? "shipping" : null)}
          supplier={carrier}
          orderId={o.id}
        />
      )}
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Xoá đơn ${o.no}?`}
        body={[
          `Đơn của ${o.customer} cùng ảnh phiếu, ảnh xác minh sẽ mất, không lấy lại được.`,
          o.deposit > 0 && `Tiền cọc ${money(o.deposit)} cũng bị gỡ khỏi công nợ của khách.`,
          held.length > 0 && `${held.length} cây đang giữ cho đơn sẽ thành hàng bán tự do.`,
        ]
          .filter(Boolean)
          .join(" ")}
        action="Xoá đơn"
        onConfirm={() => {
          const gone = attempt((d) => deleteOrder(d, o.id));
          if (!gone) return;
          void deletePhotos(orderPhotoIds(gone)).catch(() => {});
          toast(`Đã xoá ${gone.no}.`);
          onClose();
        }}
      />
    </>
  );
}
