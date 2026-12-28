"use client";

import { useState } from "react";
import { cn } from "cn";
import { Field, goldButton, MoneyInput, TextInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { orderLineColor } from "@/lib/fabrics";
import { kg, money, sumKg } from "@/lib/format";
import {
  orderTotal,
  parseQty,
  baseNo,
  isWaiting,
  qtyNum,
  splitNos,
  splitOrder,
  splitParts,
  splitPlan,
  stageLabel,
  UNIT_LABEL,
  type SplitParts,
} from "@/lib/orders";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Data, Order, Roll } from "@/lib/types";

/** Xem trước kết quả tách trên số đang gõ, chưa ghi gì vào sổ. Chưa tách được thì kèm lý do. */
function preview(
  data: Data,
  order: Order,
  moves: number[],
): { parts: SplitParts | null; along: (Roll[] | null)[]; problem: string } {
  const none = { parts: null, along: moves.map(() => null) };
  if (moves.some(Number.isNaN))
    return { ...none, problem: "Số lượng tách chưa đúng. Ví dụ 4, 110,5 hoặc 2.000." };
  try {
    const parts = splitParts(data, order, moves);
    // Cây đi theo của từng dòng: `madeRolls` chỉ có các dòng được tách, theo đúng thứ tự.
    let at = 0;
    return { parts, along: moves.map((m) => (m > 0 ? parts.madeRolls[at++] : null)), problem: "" };
  } catch (e) {
    return { ...none, problem: e instanceof Error ? e.message : "Chưa tách được đơn này." };
  }
}

const totalText = (total: number | null) => (total === null ? "Chưa đủ số để tính" : money(total));
const rollsText = (rolls: Roll[]) => `${rolls.length} cây, ${kg(sumKg(rolls.map((r) => r.kg)))}`;

/**
 * Tách một phần hàng của đơn thành đơn mới, thường là phần đã về trước, để khách thanh toán phần đó trước.
 * Tách xong thì `onDone` nhận mã của đơn mới.
 */
export function SplitDialog({
  order,
  onClose,
  onDone,
}: {
  order: Order | null;
  onClose: () => void;
  onDone: (id: number) => void;
}) {
  const shown = useLast(order);
  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && <SplitForm key={shown.id} order={shown} close={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function SplitForm({
  order,
  close,
  onDone,
}: {
  order: Order;
  close: () => void;
  onDone: (id: number) => void;
}) {
  const data = useData();
  const plan = splitPlan(data, order);
  // Điền sẵn đúng phần hàng đã về đang giữ cho đơn.
  const [qty, setQty] = useState(() => plan.map((p) => (p.suggest > 0 ? qtyNum(p.suggest) : "")));
  const [deposit, setDeposit] = useState(0);

  const moves = order.lines.map((_, i) => parseQty(qty[i] ?? ""));
  const { parts, along, problem } = preview(data, order, moves);
  const untouched = moves.every((m) => m === 0);
  // Hàng của phần tách đã nhập kho đủ thì đơn mới sang "Đã về"; chưa thì vẫn phải qua Kiểm hàng về như mọi đơn.
  const waiting = isWaiting(order);
  const stage = waiting && parts?.arrived ? "arrived" : order.stage;
  const [nos] = useState(() => {
    try {
      return splitNos(data, order);
    } catch {
      return null; // Hết chữ cái để đặt số: bấm Tách đơn sẽ báo lý do.
    }
  });
  const madeTotal = parts ? orderTotal({ lines: parts.made }) : null;
  const restTotal = parts ? orderTotal({ lines: parts.rest }) : null;
  // Chia tiền cọc theo tỷ lệ tiền hàng của hai đơn, khi cả hai đã tính được tiền.
  const share =
    madeTotal !== null && restTotal !== null && madeTotal + restTotal > 0
      ? Math.round((order.deposit * madeTotal) / (madeTotal + restTotal))
      : 0;
  const set = (i: number, text: string) =>
    setQty(order.lines.map((_, j) => (j === i ? text : (qty[j] ?? ""))));

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (problem) return toast(problem, "error");
        const done = attempt((d) => splitOrder(d, order.id, { moves, deposit }));
        if (!done) return;
        toast(`Đã tách thành ${done.order.no} và ${done.made.no}.`);
        onDone(done.made.id);
      }}
    >
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">Tách đơn {order.no}</DialogTitle>
        <DialogDescription>
          {nos
            ? `Phần tách ra là đơn ${nos.made}, phần còn lại là đơn ${nos.keep}. `
            : "Phần tách ra thành một đơn mới. "}
          Mỗi đơn có phiếu, mã QR và bước thanh toán riêng. Khi các đơn được chuyển về cùng một
          trạng thái thì tự gộp lại thành {baseNo(order.no)}.
        </DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Số lượng tách sang đơn mới</legend>
          <p className="text-sm text-muted-foreground">
            {plan.some((p) => p.suggest > 0)
              ? "Đã điền sẵn phần hàng đã về kho đang giữ cho đơn. Sửa lại nếu muốn tách khác đi."
              : "Đơn chưa có cây nào về kho đang giữ, gõ tay số lượng muốn tách."}{" "}
            Dòng nào để trống thì ở lại đơn gốc.
          </p>
          <div className="divide-y overflow-hidden rounded-lg border">
            {order.lines.map((l, i) => {
              const p = plan[i];
              const unit = UNIT_LABEL[l.unit];
              const label = [l.product, orderLineColor(data, l)].filter(Boolean).join(", ") || `Dòng ${i + 1}`;
              const move = Number.isNaN(moves[i]) ? 0 : moves[i];
              const left = Math.max(sumKg([l.qty, -move]), p.sent);
              const mine = along[i];
              return (
                <div key={i} className="flex flex-col gap-2 p-2.5">
                  <label className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{label}</span>
                      <span className="block text-muted-foreground">
                        {[
                          l.qty > 0 ? `Đặt ${qtyNum(l.qty)} ${unit}` : "Chưa ghi số lượng",
                          p.held.length > 0 && `đã về ${rollsText(p.held)}`,
                          p.sentRolls > 0 && `đã xuất cho khách ${p.sentRolls} cây`,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <TextInput
                        aria-label={`Tách ${label}`}
                        inputMode="decimal"
                        placeholder="0"
                        className="w-24 text-right"
                        disabled={p.max <= 0}
                        value={qty[i] ?? ""}
                        onChange={(e) => set(i, e.target.value)}
                      />
                      <span className="w-7 text-muted-foreground">{unit}</span>
                    </span>
                  </label>
                  {p.max > 0 ? (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      {p.suggest > 0 && p.suggest < p.max && (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8"
                          aria-label={`Tách phần đã về của ${label}`}
                          onClick={() => set(i, qtyNum(p.suggest))}
                        >
                          Phần đã về
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8"
                        aria-label={`Tách cả dòng ${label}`}
                        onClick={() => set(i, qtyNum(p.max))}
                      >
                        Cả dòng
                      </Button>
                      {move > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-8"
                          aria-label={`Không tách ${label}`}
                          onClick={() => set(i, "")}
                        >
                          Không tách
                        </Button>
                      )}
                      <span className="ml-auto text-right text-sm text-muted-foreground">
                        {move > 0 && l.qty > 0 && (
                          <span className="block">
                            {left > 0 ? `Ở lại đơn gốc ${qtyNum(left)} ${unit}` : "Rời hẳn đơn gốc"}
                          </span>
                        )}
                        {mine && (
                          <span className="block">
                            {mine.length
                              ? `Đi theo ${rollsText(mine)} đã về`
                              : "Chưa có cây nào về cho phần này"}
                          </span>
                        )}
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Dòng này đã xuất hết cho khách nên ở lại đơn gốc.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>

        {order.deposit > 0 && (
          <div className="flex flex-col gap-2">
            <Field
              label="Chuyển tiền cọc sang đơn mới (đ)"
              hint={`${order.no} đang cọc ${money(order.deposit)}. Để trống thì tiền cọc ở lại đơn gốc, trừ vào lần thanh toán sau.`}
            >
              {(id) => <MoneyInput id={id} value={deposit} onChange={setDeposit} />}
            </Field>
            {share > 0 && share !== deposit && (
              <Button
                type="button"
                variant="outline"
                className="h-8 self-start"
                onClick={() => setDeposit(share)}
              >
                Chia theo tỷ lệ tiền hàng: {money(share)}
              </Button>
            )}
          </div>
        )}

        {parts ? (
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xl bg-muted/60 p-3">
            <dt className="font-semibold">Đơn mới {nos?.made}</dt>
            <dd className="text-right font-semibold">{totalText(madeTotal)}</dd>
            <dt className="text-muted-foreground">Hàng</dt>
            <dd className="text-right">
              {parts.made.length} dòng
              {parts.rolls.length > 0 && `, ${rollsText(parts.rolls)} đã về`}
            </dd>
            <dt className="text-muted-foreground">Nằm ở cột</dt>
            <dd className="text-right">{stageLabel(stage)}</dd>
            {waiting && !parts.arrived && (
              <dd className="col-span-2 text-sm text-muted-foreground">
                Hàng của phần này chưa nhập kho đủ. Khi hàng về, chuyển đơn mới sang “
                {stageLabel("arrived")}” và kiểm hàng như đơn bình thường.
              </dd>
            )}
            {deposit > 0 && (
              <>
                <dt className="text-muted-foreground">Tiền cọc chuyển sang</dt>
                <dd className="text-right">{money(deposit)}</dd>
              </>
            )}
            <dt className="mt-2 font-semibold">Còn lại ở {nos?.keep ?? order.no}</dt>
            <dd className="mt-2 text-right font-semibold">{totalText(restTotal)}</dd>
            <dt className="text-muted-foreground">Hàng</dt>
            <dd className="text-right">{parts.rest.length} dòng</dd>
          </dl>
        ) : (
          <p
            className={cn(
              "rounded-lg px-3 py-2",
              untouched ? "bg-muted/60 text-muted-foreground" : "bg-warning-soft text-warning",
            )}
          >
            {untouched ? "Nhập số lượng tách cho ít nhất một dòng." : problem}
          </p>
        )}
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t bg-muted/50 p-4 sm:flex sm:justify-end">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
          Huỷ
        </Button>
        <Button type="submit" className={cn(goldButton, "h-11 sm:h-10")}>
          Tách đơn
        </Button>
      </div>
    </form>
  );
}
