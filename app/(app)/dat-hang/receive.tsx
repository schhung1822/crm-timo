"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "cn";
import { ArrowRightIcon, CircleCheckIcon } from "lucide-react";
import { useHasEdit } from "@/components/app/access";
import { Field, goldButton, Swatch, TextInput, useLast } from "@/components/app/bits";
import { ColorLabel, ColorPicker } from "@/components/app/color-picker";
import { KgEntry, type KgDraft } from "@/components/app/kg-entry";
import { addPhotos, PhotoDrafts } from "@/components/app/photo-gallery";
import { WarehousePicker } from "@/components/app/places";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { colorCodeOn, orderLineColor } from "@/lib/fabrics";
import { fold, kg, kgNum, sumKg, today } from "@/lib/format";
import {
  addProof,
  arrivalGap,
  findProduct,
  gapText,
  orderWarehouse,
  qtyNum,
  receivedByLine,
  receiveOrder,
  stageLabel,
  UNIT_LABEL,
} from "@/lib/orders";
import { findColor } from "@/lib/colors";
import { manyWarehouses, warehouseName } from "@/lib/places";
import { knownColors } from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Order, OrderLine } from "@/lib/types";

/** `move`: nhập kho xong thì chuyển đơn sang "Đã về". */
export type ReceiveTarget = { order: Order; move: boolean };

type Line = {
  line: number;
  color: string;
  hex: string;
  weights: KgDraft;
};

export function ReceiveDialog({
  target,
  onClose,
}: {
  target: ReceiveTarget | null;
  onClose: () => void;
}) {
  const shown = useLast(target);
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && <ReceiveForm target={shown} close={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ReceiveForm({
  target: { order, move },
  close,
}: {
  target: ReceiveTarget;
  close: () => void;
}) {
  const data = useData();
  const router = useRouter();
  const canBill = useHasEdit()("export");
  const known = knownColors(data);
  const hexOf = (name: string) => [...known].find(([n]) => fold(n) === fold(name.trim()))?.[1];
  const [day, setDay] = useState(today);
  // Kho nhận: kho đang giữ hàng của đơn từ lần về trước, chưa có thì kho của chi nhánh nhận đơn.
  const [warehouseId, setWarehouseId] = useState(() => orderWarehouse(data, order));
  const byWarehouse = manyWarehouses(data);
  const [proof, setProof] = useState<File[]>([]);
  // Nhập kho xong thì ở lại hộp này để lên bill; null = còn đang nhập.
  const [stocked, setStocked] = useState<{ rolls: number; kg: number; order: Order } | null>(null);
  // Chụp một lần lúc mở: nhập xong thì sổ có thêm chính các cây vừa nhập, đếm lại sẽ thành hai lần.
  const [before] = useState(() => receivedByLine(data, order));
  const [lines, setLines] = useState<Line[]>(() =>
    order.lines.map((l, i) => ({
      line: i,
      color: l.color,
      hex: hexOf(l.color) ?? "#8c9490",
      weights: { kgs: [], pending: "" },
    })),
  );
  const patch = (i: number, next: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.line === i ? { ...l, ...next } : l)));
  const kgs = lines.flatMap((l) => l.weights.kgs);
  // Tên vải lấy theo Bảng thông tin vải, không hỏi ở đây. Mã chưa có trong bảng thì báo một lần,
  // ở dòng đầu tiên của mã đó: nhập kho xong mã được thêm vào bảng, tên vải bổ sung sau.
  const isNew = (i: number) =>
    !findProduct(data, order.lines[i].product) &&
    order.lines.findIndex((l) => fold(l.product) === fold(order.lines[i].product)) === i;
  // Đơn đặt toàn theo cây và chưa về lần nào thì đếm được "về mấy trên mấy cây".
  const wanted =
    order.lines.every((l) => l.unit === "roll" && l.qty > 0) && before.every((x) => !x.length)
      ? order.lines.reduce((n, l) => n + l.qty, 0)
      : null;

  const save = () => {
    const done = attempt((d) => {
      if (lines.some((l) => l.weights.pending.trim()))
        throw new Error("Còn số ký chưa đọc được, hãy sửa hoặc xoá đi.");
      return receiveOrder(d, order.id, {
        date: day,
        warehouseId,
        move,
        lines: lines.map(({ weights, ...l }) => ({
          ...l,
          lot: "",
          kgs: weights.kgs,
        })),
      });
    });
    if (!done) return;
    if (move && proof.length)
      void addPhotos(proof, (d, ids) => addProof(d, done.order.id, "arrived", ids));
    if (canBill) return setStocked(done);
    const moved =
      (move ? ` Đơn chuyển sang ${stageLabel("arrived")}.` : "") +
      (done.order.no !== order.no ? ` Các đơn tách đã gộp lại thành ${done.order.no}.` : "");
    const into = byWarehouse ? ` vào ${warehouseName(data, warehouseId)}` : "";
    toast(`Đã nhập kho ${done.rolls} cây, ${kg(done.kg)}${into} cho ${order.no}.${moved}`);
    close();
  };

  const bill = () => {
    close();
    router.push(`/xuat-kho?don=${(stocked?.order ?? order).id}`);
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (!stocked) save();
      }}
    >
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">Kiểm hàng về, {order.no}</DialogTitle>
        <DialogDescription>
          {order.customer}. Hàng và số lượng lấy sẵn từ đơn, chỉ cần cân rồi gõ số ký từng cây, phần
          đối chiếu tự tính.
          {canBill && " Nhập kho xong là lên bill được ngay."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
        {stocked && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-lg bg-secondary px-3 py-2 text-secondary-foreground"
          >
            <CircleCheckIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              Đã nhập kho {stocked.rolls} cây, {kg(stocked.kg)}
              {byWarehouse && ` vào ${warehouseName(data, warehouseId)}`}
              {move && `, đơn chuyển sang ${stageLabel("arrived")}`}. Hàng đang giữ riêng cho đơn
              này.
              {stocked.order.no !== order.no &&
                ` Các đơn tách đã về cùng trạng thái nên gộp lại thành ${stocked.order.no}.`}
            </span>
          </p>
        )}
        {lines.map((l) => {
          const ordered = order.lines[l.line];
          const all = [...before[l.line], ...l.weights.kgs];
          const unlisted = !!ordered.color.trim() && !findColor(data, ordered.color);
          const fabric = findProduct(data, ordered.product);
          const detail = [fabric?.fabric, fabric?.width && `khổ ${fabric.width}`]
            .filter(Boolean)
            .join(", ");
          return (
            <section key={l.line} className="flex flex-col gap-3 rounded-xl border p-3">
              <header className="flex items-center gap-2">
                {ordered.color.trim() && <Swatch hex={l.hex} className="size-5" />}
                <div className="min-w-0">
                  <h3 className="font-semibold wrap-anywhere">
                    {[ordered.product, orderLineColor(data, ordered)].filter(Boolean).join(", ")}
                  </h3>
                  {detail && <p className="text-muted-foreground wrap-anywhere">{detail}</p>}
                </div>
              </header>
              {unlisted && !stocked && (
                <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">
                  Màu “{ordered.color}” chưa có trong Danh sách màu nên chưa nhập kho được. Nhờ quản
                  lý thêm màu này ở Bảng thông tin vải, hoặc sửa lại màu của đơn.
                </p>
              )}
              {!stocked && isNew(l.line) && (
                <p className="text-muted-foreground">
                  Mã này chưa có trong Bảng thông tin vải. Cứ nhập kho bình thường, mã sẽ được thêm
                  vào bảng; tên vải, khổ và giá bán bổ sung sau ở đó.
                </p>
              )}
              {!stocked && !ordered.color.trim() && (
                <Field
                  label="Màu của cây này"
                  hint="Đơn chưa ghi màu, chọn màu trong Danh sách màu"
                >
                  {(id) => {
                    const chosen = findColor(data, l.color);
                    return chosen ? (
                      <div className="flex h-10 items-center justify-between gap-2 rounded-lg border bg-card px-2.5">
                        <ColorLabel color={chosen} code={colorCodeOn(data, fabric, chosen.name)} />
                        <button
                          type="button"
                          className="shrink-0 text-sm font-medium text-primary"
                          onClick={() => patch(l.line, { color: "" })}
                        >
                          Đổi màu
                        </button>
                      </div>
                    ) : (
                      <ColorPicker
                        id={id}
                        product={fabric}
                        onPick={(c) => patch(l.line, { color: c.name, hex: c.hex })}
                      />
                    );
                  }}
                </Field>
              )}
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-start">
                <Compare
                  ordered={ordered}
                  kgs={all}
                  earlier={before[l.line].length}
                  settled={!!stocked}
                  className="sm:order-last"
                />
                {stocked ? (
                  <p className="text-muted-foreground">
                    {l.weights.kgs.length
                      ? `Vừa nhập ${l.weights.kgs.map(kgNum).join(" · ")} kg`
                      : "Lần này chưa nhập cây nào."}
                  </p>
                ) : (
                  <KgEntry
                    value={l.weights}
                    onChange={(weights) => patch(l.line, { weights })}
                    total={false}
                  />
                )}
              </div>
            </section>
          );
        })}
        {move && !stocked && (
          <section className="rounded-xl border p-3">
            <h3 className="mb-2 font-semibold">
              Ảnh xác minh{" "}
              <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
            </h3>
            <PhotoDrafts files={proof} onChange={setProof} />
          </section>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-t bg-muted/50 p-4">
        {!stocked && (
          <>
            {byWarehouse && (
              <Field label="Nhập vào kho" className="w-full sm:w-52">
                {(id) => (
                  <WarehousePicker
                    id={id}
                    value={warehouseId}
                    onChange={(next) => next !== null && setWarehouseId(next)}
                  />
                )}
              </Field>
            )}
            <Field label="Ngày về" className="w-40">
              {(id) => (
                <TextInput
                  id={id}
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              )}
            </Field>
            <p className="ml-auto self-center text-right text-muted-foreground" aria-live="polite">
              {wanted === null ? kgs.length : `${kgs.length}/${qtyNum(wanted)}`} cây,{" "}
              {kg(sumKg(kgs))}
            </p>
          </>
        )}
        {/* Hai bước theo thứ tự: nhập kho trước, xong mới lên bill. */}
        <div
          className={cn(
            "grid w-full gap-2 sm:ml-auto sm:flex sm:w-auto",
            (canBill || stocked) && "grid-cols-2",
          )}
        >
          {stocked ? (
            <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
              Xong
            </Button>
          ) : (
            <Button type="submit" className={cn(goldButton, "h-11 sm:h-10")}>
              Nhập kho
            </Button>
          )}
          {canBill && (
            <Button
              type="button"
              variant={stocked ? "default" : "outline"}
              className={cn("h-11 sm:h-10", stocked && goldButton)}
              disabled={!stocked}
              title={stocked ? undefined : "Nhập kho xong mới lên bill được"}
              onClick={bill}
            >
              Lên bill luôn
              <ArrowRightIcon />
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}

/** Đặt bao nhiêu, thực về bao nhiêu, lệch bao nhiêu. Điện thoại: ba ô ngang; máy tính: cột bên phải ô nhập. */
function Compare({
  ordered,
  kgs,
  earlier,
  settled,
  className,
}: {
  ordered: OrderLine;
  /** Số ký mọi cây đã về của dòng này, gồm cả các lần trước */
  kgs: number[];
  /** Trong đó bao nhiêu cây về từ các lần trước */
  earlier: number;
  /** Đã nhập kho xong: dòng chưa về cây nào cũng tính là thiếu */
  settled: boolean;
  className?: string;
}) {
  const weight = sumKg(kgs);
  const gap = arrivalGap(ordered, kgs.length, weight);
  const byKg = ordered.unit === "kg";
  const waiting = !kgs.length && !settled;
  return (
    <dl
      className={cn(
        "grid grid-cols-3 divide-x rounded-lg border bg-muted/50 text-center sm:grid-cols-1 sm:divide-x-0 sm:divide-y sm:text-left",
        className,
      )}
    >
      <Cell label="Đặt">
        {ordered.qty > 0 ? `${qtyNum(ordered.qty)} ${UNIT_LABEL[ordered.unit]}` : "Không ghi"}
      </Cell>
      <Cell
        label="Thực về"
        note={[
          kgs.length > 0 && (byKg ? `${kgs.length} cây` : kg(weight)),
          earlier > 0 && `có ${earlier} cây về trước`,
        ]
          .filter(Boolean)
          .join(", ")}
        className={cn(waiting && "font-normal text-muted-foreground")}
      >
        {waiting ? "Chưa nhập" : byKg ? kg(weight) : `${kgs.length} cây`}
      </Cell>
      <Cell
        label="Chênh lệch"
        className={cn(
          "first-letter:uppercase",
          gap === null || waiting
            ? "font-normal text-muted-foreground"
            : gap < 0
              ? "text-destructive"
              : gap > 0
                ? "text-warning"
                : "text-primary",
        )}
      >
        {waiting
          ? "—"
          : gap === null
            ? ordered.qty > 0
              ? "Không so được"
              : "—"
            : gapText(gap, ordered.unit)}
      </Cell>
    </dl>
  );
}

function Cell({
  label,
  note,
  className,
  children,
}: {
  label: string;
  note?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 px-2 py-1.5 sm:flex sm:items-baseline sm:justify-between sm:gap-3 sm:px-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="sm:text-right">
        <span className={cn("block font-semibold", className)}>{children}</span>
        {note && <span className="block text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}
