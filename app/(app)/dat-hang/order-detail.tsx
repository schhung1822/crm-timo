"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { cn } from "cn";
import {
  ArrowRightIcon,
  CopyIcon,
  Maximize2Icon,
  PackagePlusIcon,
  PencilIcon,
  SplitIcon,
  TruckIcon,
} from "lucide-react";
import { Confirm, Field, goldButton } from "@/components/app/bits";
import { MentionInput, MentionText } from "@/components/app/mention-input";
import { StagePicker } from "@/components/app/stage";
import { DocumentDialog } from "@/components/app/documents";
import { useCanEdit, useHasEdit } from "@/components/app/access";
import { PhotoGallery } from "@/components/app/photo-gallery";
import { mentionable, mentionedIds } from "@/lib/mentions";
import { orderBranchName } from "@/lib/places";
import { staffName, useOrderStaff, useStaff } from "@/lib/staff";
import { PaymentDialog } from "@/components/app/supplier-dialogs";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle, usePhone } from "@/components/ui/dialog";
import { date, kg, money, num, sumKg } from "@/lib/format";
import {
  addProof,
  arrivedPart,
  awaitingPayment,
  commentOrder,
  deleteOrder,
  heldRolls,
  isWaiting,
  lineShipVnd,
  needsProof,
  nextStage,
  orderLineTotal,
  orderPhotoIds,
  orderReady,
  orderTotal,
  PAYER_LABEL,
  paymentProofs,
  proofPhotos,
  attachLogPhotos,
  qtyNum,
  removeLogPhoto,
  slipDraftOf,
  splitFamily,
  splitRoot,
  stageLabel,
  UNIT_LABEL,
} from "@/lib/orders";
import { deletePhotos } from "@/lib/photos";
import { lineCostVnd, orderEconomics } from "@/lib/profit";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { orderPayable } from "@/lib/suppliers";
import { toast } from "@/lib/toast";
import type { Order, PartyKind, Stage } from "@/lib/types";
import { LabelChips } from "./labels";
import { OrderSlip, OrderSlipDialog, SlipActions, SlipThumb } from "./order-slip";
import { SplitDialog } from "./split-dialog";
import { SupplyDialog } from "./supply-dialog";

function time(iso: string) {
  const t = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(t.getDate())}/${p(t.getMonth() + 1)} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

const figures = "grid grid-cols-[1fr_auto] gap-y-1.5 [&_dd]:text-right [&_dt]:text-muted-foreground";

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
  const who = useOrderStaff()(o);
  const edit = can("orders");
  const [slipId, setSlipId] = useState<number | null>(null);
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
  const slips = data.slips.filter((s) => s.orderId === o.id);
  const shipped = slips.reduce((n, s) => n + s.total, 0);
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
  const customer = data.customers.find((c) => c.id === o.customerId);
  // Tỷ giá, chi phí khác và lãi tạm tính của đơn. Đơn chỉ có nhà cung cấp thì nằm trong ô nhà cung cấp như trước;
  // đơn có thêm đơn vị vận chuyển thì đứng riêng sau hai ô phải trả, vì lãi đã trừ cả tiền vải lẫn cước.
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
      {o.otherCost > 0 && (
        <>
          <dt>Chi phí khác</dt>
          <dd>{money(o.otherCost)}</dd>
        </>
      )}
      {eco.profit !== null && (
        <>
          <dt>Lãi tạm tính</dt>
          <dd className="font-semibold">
            {money(eco.profit)}
            {eco.margin !== null && (
              <span className="ml-1 font-normal text-muted-foreground">
                ({(eco.margin * 100).toFixed(1).replace(".", ",")}%)
              </span>
            )}
            {(eco.estimated || eco.provisional) && (
              <span className="block font-normal text-muted-foreground">
                {[eco.estimated && "số ký ước tính", eco.provisional && "tỷ giá chưa chốt"]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            )}
          </dd>
        </>
      )}
    </>
  );
  const hasProfitRows = o.fxRate > 0 || o.otherCost > 0 || eco.profit !== null;

  return (
    <>
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">{o.customer}</DialogTitle>
        <DialogDescription>
          {o.no}, đặt ngày {date(o.date)}
          {customer?.phone && (
            <>
              {", "}
              <a
                className="underline underline-offset-3"
                href={`tel:${customer.phone.replace(/\s/g, "")}`}
              >
                {customer.phone}
              </a>
            </>
          )}
          {customer?.address && `, ${customer.address}`}
        </DialogDescription>
      </DialogHeader>

      <div className="grid min-h-0 items-start gap-5 overflow-y-auto overscroll-contain p-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-8">
        <div className="flex min-w-0 flex-col gap-3 md:sticky md:top-0">
          {phone ? (
            <button
              type="button"
              aria-label={`Xem phiếu đặt hàng ${o.no} đầy đủ`}
              onClick={() => setSlipOpen(true)}
              className="relative block aspect-video w-full overflow-hidden rounded-xl border bg-white text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <SlipThumb order={o} className="w-full" />
              <span className="absolute inset-x-0 bottom-0 flex justify-center bg-linear-to-t from-white via-white/85 to-transparent pt-12 pb-2.5">
                <span className="flex items-center gap-1.5 rounded-full bg-foreground/85 px-3 py-1.5 text-xs font-medium text-background">
                  <Maximize2Icon className="size-3.5" />
                  Bấm để xem phiếu đầy đủ
                </span>
              </span>
            </button>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border">
                <OrderSlip order={o} />
              </div>
              <SlipActions order={o} />
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-3">
            <Field label="Trạng thái">
              {(id) => (
                <StagePicker id={id} value={o.stage} onChange={onMove} disabled={!edit} />
              )}
            </Field>
            {next && edit && (
              <Button className={cn("h-10", goldButton)} onClick={() => onMove(next.id)}>
                Chuyển sang {next.label}
                <ArrowRightIcon />
              </Button>
            )}
            <LabelChips ids={o.labels} />
            {orderBranchName(data, o) && (
              <p className="text-muted-foreground">Chi nhánh: {orderBranchName(data, o)}</p>
            )}
            {who && <p className="text-muted-foreground">Người phụ trách: {who}</p>}
            {family.length > 0 && (
              <p className="text-muted-foreground">
                {o.splitFrom === null ? "Đã tách ra: " : "Đơn tách, cùng nhóm với: "}
                {family.map((x, i) => (
                  <Fragment key={x.id}>
                    {i > 0 && ", "}
                    <button
                      type="button"
                      onClick={() => onOpen(x.id)}
                      className="rounded-sm font-medium text-foreground underline underline-offset-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {x.no}
                    </button>{" "}
                    ({x.id === splitRoot(o) ? "đơn gốc, " : ""}
                    {stageLabel(x.stage).toLowerCase()})
                  </Fragment>
                ))}
              </p>
            )}
            {open && !unpaid && paid.length > 0 && (
              <p className="text-muted-foreground">
                Đã có ảnh xác minh thanh toán, xem ở Nhật ký bên dưới.
              </p>
            )}
          </div>

          {wantsProof && (
            <section className="flex flex-col gap-3 rounded-xl border p-3">
              <div>
                <h3 className="font-semibold">Ảnh xác minh</h3>
                <p className="text-muted-foreground">
                  Cho bước “{stageLabel(o.stage)}”, không bắt buộc. Chụp xong ảnh nằm ở Nhật ký bên dưới.
                </p>
              </div>
              <PhotoGallery
                key={o.stage}
                title={`${o.no}, ${stageLabel(o.stage)}`}
                photos={[]}
                onAdd={(d, ids) => addProof(d, o.id, o.stage, ids)}
              />
            </section>
          )}

          {wantsPayment && (
            <section className="flex flex-col gap-3 rounded-xl border p-3">
              <div>
                <h3 className="font-semibold">Ảnh xác minh thanh toán</h3>
                <p className="text-muted-foreground">
                  Đơn hoàn thành từ trước khi có quy định này nên chưa có ảnh chuyển khoản hay biên nhận
                  của khách.
                </p>
              </div>
              {edit && (
                <PhotoGallery
                  title={`${o.no}, ảnh thanh toán`}
                  photos={[]}
                  onAdd={(d, ids) => addProof(d, o.id, "done", ids)}
                />
              )}
            </section>
          )}

          <section className="flex flex-col gap-3 rounded-xl border p-3">
            <div>
              <h3 className="font-semibold">Hàng trong kho</h3>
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
              <ul className="divide-y border-y">
                {slips.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setSlipId(s.id)}
                      className="flex w-full justify-between gap-3 py-2 text-left outline-none hover:underline focus-visible:underline"
                    >
                      <span>
                        Đã xuất phiếu {s.no}, {date(s.date)}
                      </span>
                      <span className="font-medium">{money(s.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {open && (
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
                {edit && (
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
          </section>

          <div>
            {o.lines.length > 0 && (
              <ul className="divide-y border-y">
                {o.lines.map((l, i) => {
                  const sum = orderLineTotal(l);
                  return (
                    <li key={i} className="flex justify-between gap-4 py-2.5">
                      <span className="min-w-0">
                        <span className="font-medium">
                          {[l.product, l.color].filter(Boolean).join(", ")}
                        </span>
                        <span className="block text-muted-foreground">
                          {[
                            l.qty > 0 && `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}`,
                            l.unit !== l.per &&
                              l.actual > 0 &&
                              `thực về ${qtyNum(l.actual)} ${l.per}`,
                            l.price > 0 && `bán ${num(l.price)} đ/${l.per}`,
                            l.costCny > 0 &&
                              `nhập ¥${qtyNum(l.costCny)}/${l.per} (${num(lineCostVnd(data, o, l))} đ)`,
                            l.costCny === 0 && l.cost > 0 && `nhập ${num(l.cost)} đ/${l.per}`,
                            l.shipCny > 0 &&
                              `cước ¥${qtyNum(l.shipCny)}/${l.per} (${num(lineShipVnd(data, o, l))} đ)`,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        {sum !== null ? (
                          money(sum)
                        ) : (
                          <span className="text-muted-foreground">
                            {l.price > 0
                              ? `chờ số ${l.per === "kg" ? "ký" : "mét"}`
                              : "chưa có giá"}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <dl className={cn(figures, "mt-3")}>
              <dt>{slips.length ? "Tổng tiền tạm tính" : "Tổng tiền"}</dt>
              <dd>{total === null ? "Chưa đủ số để tính" : money(total)}</dd>
              <dt>Đã cọc</dt>
              <dd>{o.deposit > 0 ? money(o.deposit) : "Không cọc"}</dd>
              {slips.length > 0 ? (
                <>
                  <dt>Đã xuất cho khách</dt>
                  <dd className="text-lg font-semibold">{money(shipped)}</dd>
                </>
              ) : (
                total !== null && (
                  <>
                    <dt>{total < o.deposit ? "Cọc dư" : "Còn phải thu"}</dt>
                    <dd className="text-lg font-semibold">{money(Math.abs(total - o.deposit))}</dd>
                  </>
                )
              )}
            </dl>
            <p className="mt-2 text-muted-foreground">
              {slips.length > 0
                ? "Tiền hàng tính theo phiếu xuất, đã trừ lõi. Số khách còn nợ xem ở Công nợ."
                : o.deposit > 0 && "Tiền cọc đã ghi vào công nợ của khách."}
            </p>
          </div>

          {!supplier && can("suppliers") && (
            <section className="flex flex-col gap-3 rounded-xl border p-3">
              <div>
                <h3 className="font-semibold">Nhà cung cấp</h3>
                <p className="text-muted-foreground">
                  Chưa chọn. Điền khi xác nhận đơn với nhà cung cấp: giá nhập và cước vận chuyển bằng
                  tệ, tỷ giá.
                </p>
              </div>
              <Button variant="outline" className="h-10 self-start" onClick={() => setSupplying(true)}>
                Chốt giá nhập, cước và tỷ giá
              </Button>
            </section>
          )}
          {supplier && (
            <section className="flex flex-col gap-3 rounded-xl border p-3">
              <div>
                <h3 className="font-semibold">{supplier.name}</h3>
                <p className="text-muted-foreground">
                  Nhà cung cấp, {PAYER_LABEL[o.payer].toLowerCase()}
                </p>
              </div>
              <dl className={figures}>
                <dt>Tiền vải nhập</dt>
                <dd>
                  {payable.cost === null
                    ? "Chờ số ký thực về"
                    : payable.cost
                      ? money(payable.cost)
                      : "Chưa ghi giá nhập"}
                </dd>
                <dt>Đã trả</dt>
                <dd>
                  {money(payable.paid)}
                  {payable.paid > 0 && (
                    <span className="block text-muted-foreground">
                      {[
                        payable.byShop > 0 && `xưởng ứng ${money(payable.byShop)}`,
                        payable.byCustomer > 0 && `khách trả ${money(payable.byCustomer)}`,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  )}
                </dd>
                {payable.left !== null && payable.cost !== 0 && (
                  <>
                    <dt>{payable.left < 0 ? "Trả dư" : "Còn phải trả"}</dt>
                    <dd className="font-semibold">{money(Math.abs(payable.left))}</dd>
                  </>
                )}
                {!carrier && profitRows}
              </dl>
              {can("suppliers") && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="h-10"
                    onClick={() => setPaying("fabric")}
                  >
                    Trả tiền nhà cung cấp
                  </Button>
                  <Button variant="ghost" className="h-10" onClick={() => setSupplying(true)}>
                    Sửa giá nhập, cước, tỷ giá
                  </Button>
                </div>
              )}
            </section>
          )}
          {carrier && (
            <section className="flex flex-col gap-3 rounded-xl border p-3">
              <div>
                <h3 className="font-semibold">{carrier.name}</h3>
                <p className="text-muted-foreground">Đơn vị vận chuyển</p>
              </div>
              <dl className={figures}>
                <dt>Cước vận chuyển</dt>
                <dd>
                  {freight.cost === null
                    ? "Chờ số ký thực về"
                    : freight.cost
                      ? money(freight.cost)
                      : "Chưa ghi cước"}
                </dd>
                <dt>Đã trả</dt>
                <dd>{money(freight.paid)}</dd>
                {freight.left !== null && freight.cost !== 0 && (
                  <>
                    <dt>{freight.left < 0 ? "Trả dư" : "Còn phải trả"}</dt>
                    <dd className="font-semibold">{money(Math.abs(freight.left))}</dd>
                  </>
                )}
              </dl>
              {can("suppliers") && (
                <Button
                  variant="outline"
                  className="h-10 self-start"
                  onClick={() => setPaying("shipping")}
                >
                  Trả cước vận chuyển
                </Button>
              )}
            </section>
          )}
          {carrier && hasProfitRows && (
            <section className="flex flex-col gap-3 rounded-xl border p-3">
              <div>
                <h3 className="font-semibold">Tỷ giá và lãi của đơn</h3>
                <p className="text-muted-foreground">
                  Lãi là doanh thu trừ tiền vải, cước vận chuyển và chi phí khác.
                </p>
              </div>
              <dl className={figures}>{profitRows}</dl>
            </section>
          )}

          {o.note && <p className="whitespace-pre-wrap">{o.note}</p>}

          <section>
            <h3 className="mb-2 font-semibold">Nhật ký</h3>
            {edit && (
              <form
                className="mb-3 flex gap-2"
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
              <div className="mb-3">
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
            <ol className="flex flex-col gap-2">
              {o.log.toReversed().map((x, i) => (
                <li key={o.log.length - i} className="flex gap-3">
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
          </section>

          {edit && (
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button variant="outline" className="h-10" onClick={onEdit}>
                <PencilIcon />
                Sửa đơn
              </Button>
              {open && o.lines.length > 0 && (
                <Button variant="outline" className="h-10" onClick={() => setSplitting(true)}>
                  <SplitIcon />
                  Tách đơn
                </Button>
              )}
              <Button variant="outline" className="h-10" onClick={onCopy}>
                <CopyIcon />
                Đặt lại như đơn này
              </Button>
              <Button variant="destructive" className="h-10" onClick={() => setAsking(true)}>
                Xoá đơn
              </Button>
            </div>
          )}
        </div>
      </div>

      <DocumentDialog
        doc={slipId === null ? null : { kind: "slip", id: slipId }}
        onClose={() => setSlipId(null)}
      />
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
