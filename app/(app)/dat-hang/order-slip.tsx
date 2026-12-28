"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { DownloadIcon, PrinterIcon } from "lucide-react";
import { BrandIcon } from "@/components/app/brand-icon";
import { DocHeader, PayQr } from "@/components/app/doc-header";
import {
  CustomerLines,
  ProductCell,
  Signatures,
  slipCell,
  SlipColor,
  slipFootLabel,
  slipHead,
  slipLabel,
} from "@/components/app/slip-paper";
import { useLast } from "@/components/app/bits";
import { useImageFile } from "@/components/app/use-image-file";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { orderLineColorCode } from "@/lib/fabrics";
import { money, num, sameRuns } from "@/lib/format";
import {
  orderLineTotal,
  orderQr,
  orderTotal,
  qtyNum,
  SLIP_ROWS,
  splitFamily,
  splitNote,
  UNIT_LABEL,
} from "@/lib/orders";
import { orderBranchName } from "@/lib/places";
import { downloadFile, shareFile, ZALO } from "@/lib/share";
import { orderSlipImage } from "@/lib/slip-image";
import { useOrderStaff } from "@/lib/staff";
import { useData } from "@/lib/store";
import type { Order } from "@/lib/types";

/** Bề rộng gốc của phiếu khi thu nhỏ làm ảnh đại diện. */
const THUMB_WIDTH = 560;

const cell = slipCell;
const head = slipHead;
const label = slipLabel;

/** Phiếu đặt hàng điện tử theo mẫu phiếu giấy của xưởng: dùng để xem, in và thu nhỏ làm ảnh đại diện của đơn. */
export function OrderSlip({ order, className }: { order: Order; className?: string }) {
  const data = useData();
  const seller = useOrderStaff()(order);
  const customer = data.customers.find((c) => c.id === order.customerId);
  const total = orderTotal(order);
  const qr = orderQr(order);
  // Hàng của cùng đơn ban đầu đang nằm ở đơn tách khác: vẫn in cho đủ, kèm ghi chú, không tính tiền ở phiếu này.
  const elsewhere = splitFamily(data, order).flatMap((x) => {
    const runs = sameRuns(x.lines.map((l) => l.product));
    return x.lines.map((l, i) => ({ l, rows: runs[i], note: splitNote(x), key: `${x.id}-${i}` }));
  });
  const blanks = Math.max(0, SLIP_ROWS - order.lines.length - elsewhere.length);
  const branch = orderBranchName(data, order);
  // Một sản phẩm đặt nhiều màu: các dòng liền nhau gộp chung một ô tên sản phẩm.
  const spans = sameRuns(order.lines.map((l) => l.product));

  return (
    <article
      className={cn(
        "@container flex flex-col gap-3 bg-white p-5 text-[13px] leading-snug text-black",
        className,
      )}
    >
      <DocHeader
        title="PHIẾU ĐẶT HÀNG"
        lines={[`Số ${order.no}`, ...(branch ? [`Chi nhánh ${branch}`] : [])]}
      />

      <CustomerLines
        name={order.customer}
        phone={customer?.phone}
        address={customer?.address}
        iso={order.date}
      />

      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-[#fff6f6]">
            <th className={head}>Sản phẩm</th>
            <th className={head}>Mầu sắc</th>
            <th className={head}>Số lượng</th>
            <th className={head}>Đơn giá</th>
            <th className={head}>Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {order.lines.map((l, i) => {
            const amount = orderLineTotal(l);
            return (
              <tr key={i}>
                <ProductCell rows={spans[i]} name={l.product} />
                <td className={cell}>
                  <SlipColor code={orderLineColorCode(data, l)} name={l.color} />
                </td>
                <td className={cn(cell, "text-right whitespace-nowrap")}>
                  {l.qty > 0 ? `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}` : "—"}
                  {l.unit !== l.per && l.actual > 0 && (
                    <span className="block text-neutral-600">
                      thực về {qtyNum(l.actual)} {l.per}
                    </span>
                  )}
                </td>
                <td className={cn(cell, "text-right whitespace-nowrap")}>
                  {l.price > 0 ? `${num(l.price)} đ/${l.per}` : "—"}
                </td>
                <td className={cn(cell, "text-right whitespace-nowrap")}>
                  {amount === null ? "—" : money(amount)}
                </td>
              </tr>
            );
          })}
          {elsewhere.map(({ l, rows, note, key }) => (
            <tr key={key} className="text-neutral-500">
              <ProductCell rows={rows} name={l.product} note={note} />
              <td className={cell}>
                <SlipColor code={orderLineColorCode(data, l)} name={l.color} />
              </td>
              <td className={cn(cell, "text-right whitespace-nowrap")}>
                {l.qty > 0 ? `${qtyNum(l.qty)} ${UNIT_LABEL[l.unit]}` : "—"}
              </td>
              <td className={cn(cell, "text-right whitespace-nowrap")}>
                {l.price > 0 ? `${num(l.price)} đ/${l.per}` : "—"}
              </td>
              <td className={cn(cell, "text-right")}>—</td>
            </tr>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <tr key={`blank-${i}`} aria-hidden>
              {Array.from({ length: 5 }, (_, c) => (
                <td key={c} className={cn(cell, "h-7")} />
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={4} className={slipFootLabel}>
              Tổng cộng:
            </th>
            <td className={cn(cell, "text-right font-bold whitespace-nowrap")}>
              {total === null ? (
                <span className="font-normal text-neutral-600">Tính khi hàng về</span>
              ) : (
                money(total)
              )}
            </td>
          </tr>
          <tr>
            <th scope="row" colSpan={4} className={slipFootLabel}>
              Cọc:
            </th>
            <td className={cn(cell, "text-right whitespace-nowrap")}>
              {order.deposit > 0 ? money(order.deposit) : "Không cọc"}
            </td>
          </tr>
          {total !== null && order.deposit > 0 && (
            <tr>
              <th scope="row" colSpan={4} className={slipFootLabel}>
                {total < order.deposit ? "Cọc dư:" : "Còn lại:"}
              </th>
              <td className={cn(cell, "text-right font-bold whitespace-nowrap")}>
                {money(Math.abs(total - order.deposit))}
              </td>
            </tr>
          )}
        </tfoot>
      </table>

      {order.note && (
        <p className="whitespace-pre-wrap">
          <span className={label}>Ghi chú:</span> {order.note}
        </p>
      )}

      {/* Số tiền trên mã QR: đã có thành tiền thì là số còn lại sau khi trừ cọc, chưa có thì là tiền cọc. */}
      {qr && <PayQr amount={qr.amount} label={qr.label} note={`${order.no} ${order.customer}`} />}

      <Signatures who={["Người nhận hàng", "Người bán hàng"]} hint={seller} />
    </article>
  );
}

/**
 * Phiếu thu nhỏ vừa bề ngang khung chứa, dùng làm ảnh đại diện. Bỏ phần logo và địa chỉ, chỉ hiện từ tên
 * phiếu trở xuống. Khung cao tối đa theo `className` (vd. `max-h-56`), phần dư của phiếu bị cắt.
 */
export function SlipThumb({ order, className }: { order: Order; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 0.5, height: 0, skip: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !paper.current) return;
      const scale = box.current.clientWidth / THUMB_WIDTH;
      const skip = paper.current.querySelector<HTMLElement>("[data-slip-title]")?.offsetTop ?? 0;
      setSize({ scale, skip, height: (paper.current.offsetHeight - skip) * scale });
    };
    measure();
    const watch = new ResizeObserver(measure);
    if (box.current) watch.observe(box.current);
    if (paper.current) watch.observe(paper.current);
    return () => watch.disconnect();
  }, []);

  return (
    <div
      ref={box}
      aria-hidden
      className={cn("pointer-events-none relative overflow-hidden bg-white", className)}
      style={{ height: size.height || undefined }}
    >
      <div
        ref={paper}
        className="absolute top-0 left-0 origin-top-left"
        style={{
          width: THUMB_WIDTH,
          transform: `scale(${size.scale}) translateY(${-size.skip}px)`,
        }}
      >
        <OrderSlip order={order} />
      </div>
    </div>
  );
}

/** Tải ảnh, in và gửi Zalo phiếu của một đơn. */
export function SlipActions({ order, className }: { order: Order; className?: string }) {
  const data = useData();
  const seller = useOrderStaff()(order);
  const customer = data.customers.find((c) => c.id === order.customerId);
  const key = JSON.stringify([
    order.no,
    order.customer,
    order.date,
    order.lines,
    // Mã màu in trên phiếu lấy từ Bảng thông tin vải: mã đổi thì vẽ lại ảnh.
    order.lines.map((l) => orderLineColorCode(data, l)),
    // Phần hàng ở đơn tách khác cũng in trên phiếu.
    splitFamily(data, order).map((x) => [
      splitNote(x),
      x.lines.map((l) => [l.product, l.color, l.qty, l.unit, l.price, l.per, orderLineColorCode(data, l)]),
    ]),
    order.deposit,
    order.note,
    orderBranchName(data, order),
    seller,
    customer?.phone,
    customer?.address,
    data.settings,
  ]);
  const image = useImageFile(`${order.no}.png`, key, () => orderSlipImage(data, order, seller));

  return (
    <div className={cn("flex flex-wrap justify-end gap-2", className)}>
      <Button
        variant="ghost"
        size="lg"
        disabled={!image}
        aria-label="Tải ảnh phiếu"
        onClick={() => image && downloadFile(image, image.name)}
      >
        <DownloadIcon />
        <span className="max-sm:sr-only">Tải ảnh</span>
      </Button>
      <Button variant="outline" size="lg" onClick={() => window.print()}>
        <PrinterIcon />
        In phiếu
      </Button>
      <Button size="lg" disabled={!image} onClick={() => image && void shareFile(image, ZALO)}>
        <BrandIcon app={ZALO} className="size-5 rounded-md" />
        Gửi Zalo
      </Button>
      {createPortal(
        <div className="print-root">
          <OrderSlip order={order} />
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Xem phiếu to, rõ chữ; mở ngay sau khi lên đơn để gửi khách. */
export function OrderSlipDialog({
  order,
  fresh,
  onClose,
}: {
  order: Order | null;
  /** Vừa lên đơn xong */
  fresh?: boolean;
  onClose: () => void;
}) {
  const shown = useLast(order);
  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl" bodyClassName="grid-rows-[auto_minmax(0,1fr)_auto]">
        {shown && (
          <>
            <DialogHeader>
              <DialogTitle>
                {fresh ? `Đã lên đơn ${shown.no}` : `Phiếu đặt hàng ${shown.no}`}
              </DialogTitle>
              <DialogDescription>
                {fresh
                  ? "Phiếu điện tử đã tạo xong, gửi cho khách hoặc in ngay. Phiếu cũng là ảnh đại diện của đơn trên bảng."
                  : `${shown.customer}. Tải ảnh, in hoặc gửi cho khách.`}
              </DialogDescription>
            </DialogHeader>
            <div className="overflow-auto rounded-lg border bg-white">
              <OrderSlip order={shown} />
            </div>
            <SlipActions order={shown} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
