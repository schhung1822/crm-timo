"use client";

import { useState } from "react";
import { cn } from "cn";
import { ArrowRightIcon, PencilIcon } from "lucide-react";
import { Confirm, Field, goldButton, Picker, TextInput } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { date, money, num } from "@/lib/format";
import {
  commentOrder,
  deleteOrder,
  nextStage,
  orderLineTotal,
  orderTotal,
  qtyNum,
  STAGES,
  stageLabel,
  UNIT_LABEL,
} from "@/lib/orders";
import { deletePhotos } from "@/lib/photos";
import { attempt } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Order, Stage } from "@/lib/types";
import { LabelChips } from "./labels";
import { Photo, PhotoViewer } from "./photos";

function time(iso: string) {
  const t = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(t.getDate())}/${p(t.getMonth() + 1)} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

export function OrderDetail({
  order: o,
  onMove,
  onEdit,
  onClose,
}: {
  order: Order;
  onMove: (stage: Stage) => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  const next = nextStage(o.stage);
  const total = orderTotal(o);

  return (
    <>
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">{o.customer}</DialogTitle>
        <DialogDescription>
          {o.no}, đặt ngày {date(o.date)}
        </DialogDescription>
      </DialogHeader>

      <div className="grid min-h-0 items-start gap-5 overflow-y-auto overscroll-contain p-4 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3 md:sticky md:top-0">
          {o.photos.map((id) => (
            <button
              key={id}
              type="button"
              aria-label="Xem ảnh lớn"
              onClick={() => setPhoto(id)}
              className="cursor-zoom-in overflow-hidden rounded-xl border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Photo
                id={id}
                size="full"
                alt={`Ảnh phiếu của ${o.customer}`}
                className="max-h-[60dvh] min-h-24 w-full object-contain"
              />
            </button>
          ))}
          {o.photos.length === 0 && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
              Đơn này chưa có ảnh phiếu
              <Button variant="outline" size="lg" onClick={onEdit}>
                Thêm ảnh
              </Button>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-3">
            <Field label="Trạng thái">
              {(id) => (
                <Picker
                  id={id}
                  value={o.stage}
                  options={STAGES.map((s) => ({ value: s.id, label: s.label }))}
                  onChange={onMove}
                />
              )}
            </Field>
            {next && (
              <Button className={cn("h-10", goldButton)} onClick={() => onMove(next.id)}>
                Chuyển sang {next.label}
                <ArrowRightIcon />
              </Button>
            )}
            <LabelChips ids={o.labels} />
          </div>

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
                            l.price > 0 && `${num(l.price)} đ/${l.per}`,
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
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 [&_dd]:text-right [&_dt]:text-muted-foreground">
              <dt>Tổng tiền</dt>
              <dd>{total === null ? "Chưa đủ số để tính" : money(total)}</dd>
              <dt>Đã cọc</dt>
              <dd>{o.deposit > 0 ? money(o.deposit) : "Không cọc"}</dd>
              {total !== null && (
                <>
                  <dt>{total < o.deposit ? "Cọc dư" : "Còn phải thu"}</dt>
                  <dd className="text-lg font-semibold">{money(Math.abs(total - o.deposit))}</dd>
                </>
              )}
            </dl>
          </div>

          {o.note && <p className="whitespace-pre-wrap">{o.note}</p>}

          <section>
            <h3 className="mb-2 font-semibold">Nhật ký</h3>
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const ok = attempt((d) => {
                  commentOrder(d, o.id, text);
                  return true;
                });
                if (ok) setText("");
              }}
            >
              <TextInput
                aria-label="Thêm ghi chú"
                placeholder="Thêm ghi chú"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Button type="submit" variant="outline" className="h-10">
                Ghi
              </Button>
            </form>
            <ol className="flex flex-col gap-2">
              {o.log.toReversed().map((x, i) => (
                <li key={o.log.length - i} className="flex gap-3">
                  <time dateTime={x.at} className="w-24 shrink-0 text-muted-foreground">
                    {time(x.at)}
                  </time>
                  <span className="min-w-0 wrap-break-word">
                    {!x.stage
                      ? x.text
                      : i === o.log.length - 1
                        ? `Tạo đơn ở cột ${stageLabel(x.stage)}`
                        : `Chuyển sang ${stageLabel(x.stage)}`}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <div className="flex gap-2 border-t pt-4">
            <Button variant="outline" className="h-10" onClick={onEdit}>
              <PencilIcon />
              Sửa đơn
            </Button>
            <Button variant="destructive" className="h-10" onClick={() => setAsking(true)}>
              Xoá đơn
            </Button>
          </div>
        </div>
      </div>

      <PhotoViewer id={photo} onClose={() => setPhoto(null)} />
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Xoá đơn ${o.no}?`}
        body={`Đơn của ${o.customer} và ảnh phiếu sẽ mất, không lấy lại được.`}
        action="Xoá đơn"
        onConfirm={() => {
          const gone = attempt((d) => deleteOrder(d, o.id));
          if (!gone) return;
          void deletePhotos(gone.photos).catch(() => {});
          toast(`Đã xoá ${gone.no}.`);
          onClose();
        }}
      />
    </>
  );
}
