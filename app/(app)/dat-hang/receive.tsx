"use client";

import { useState } from "react";
import { cn } from "cn";
import { Field, goldButton, TextInput, useLast } from "@/components/app/bits";
import { KgEntry, type KgDraft } from "@/components/app/kg-entry";
import { addPhotos, PhotoDrafts } from "@/components/app/photo-gallery";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fold, kg, sumKg, today } from "@/lib/format";
import { addProof, findProduct, moveOrder, qtyNum, receiveOrder, stageLabel, UNIT_LABEL } from "@/lib/orders";
import { knownColors } from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Order } from "@/lib/types";

/** `move`: nhập kho xong thì chuyển đơn sang "Đã về". */
export type ReceiveTarget = { order: Order; move: boolean };

type Line = {
  line: number;
  fabric: string;
  width: string;
  color: string;
  hex: string;
  lot: string;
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

function ReceiveForm({ target: { order, move }, close }: { target: ReceiveTarget; close: () => void }) {
  const data = useData();
  const known = knownColors(data);
  const hexOf = (name: string) => [...known].find(([n]) => fold(n) === fold(name.trim()))?.[1];
  const [day, setDay] = useState(today);
  const [proof, setProof] = useState<File[]>([]);
  const [lines, setLines] = useState<Line[]>(() =>
    order.lines.map((l, i) => ({
      line: i,
      fabric: "",
      width: "",
      color: l.color,
      hex: hexOf(l.color) ?? "#8c9490",
      lot: "",
      weights: { kgs: [], pending: "" },
    })),
  );
  const patch = (i: number, next: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.line === i ? { ...l, ...next } : l)));
  const kgs = lines.flatMap((l) => l.weights.kgs);
  // Mã chưa có trong kho thì hỏi tên vải một lần, ở dòng đầu tiên của mã đó.
  const isNew = (i: number) =>
    !findProduct(data, order.lines[i].product) &&
    order.lines.findIndex((l) => fold(l.product) === fold(order.lines[i].product)) === i;

  const save = (stock: boolean) => {
    const done = attempt((d) => {
      if (!stock) {
        moveOrder(d, order.id, "arrived");
        return { rolls: 0, kg: 0 };
      }
      if (lines.some((l) => l.weights.pending.trim()))
        throw new Error("Còn số ký chưa đọc được, hãy sửa hoặc xoá đi.");
      return receiveOrder(d, order.id, {
        date: day,
        move,
        lines: lines.map(({ weights, ...l }) => ({ ...l, kgs: weights.kgs })),
      });
    });
    if (!done) return;
    if (move && proof.length)
      void addPhotos(proof, (d, ids) => addProof(d, order.id, "arrived", ids));
    const moved = move ? ` Đơn chuyển sang ${stageLabel("arrived")}.` : "";
    toast(
      stock
        ? `Đã nhập kho ${done.rolls} cây, ${kg(done.kg)} cho ${order.no}.${moved}`
        : `${order.customer}: đã chuyển sang ${stageLabel("arrived")}, chưa nhập kho.`,
    );
    close();
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save(true);
      }}
    >
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">Kiểm hàng về, {order.no}</DialogTitle>
        <DialogDescription>
          {order.customer}. Cân lại từng cây rồi nhập số ký. Hàng vào tồn kho và được giữ riêng cho
          đơn này.
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
        {lines.map((l) => {
          const ordered = order.lines[l.line];
          return (
            <section key={l.line} className="flex flex-col gap-3 rounded-xl border p-3">
              <header className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">
                  {[ordered.product, ordered.color].filter(Boolean).join(", ")}
                </h3>
                {ordered.qty > 0 && (
                  <span className="shrink-0 text-muted-foreground">
                    đặt {qtyNum(ordered.qty)} {UNIT_LABEL[ordered.unit]}
                  </span>
                )}
              </header>
              {isNew(l.line) && (
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
                  <Field label="Tên vải" hint="Mã này chưa có trong kho nên cần tên vải">
                    {(id) => (
                      <TextInput
                        id={id}
                        placeholder="Cotton 4 chiều"
                        value={l.fabric}
                        onChange={(e) => patch(l.line, { fabric: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Khổ vải">
                    {(id) => (
                      <TextInput
                        id={id}
                        placeholder="1m70"
                        value={l.width}
                        onChange={(e) => patch(l.line, { width: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
              )}
              <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1fr)] items-end gap-3">
                <input
                  type="color"
                  aria-label="Chọn màu hiển thị"
                  value={l.hex}
                  onChange={(e) => patch(l.line, { hex: e.target.value })}
                  className="h-10 w-10 cursor-pointer rounded-lg border border-input bg-card p-1"
                />
                <Field label="Tên màu">
                  {(id) => (
                    <TextInput
                      id={id}
                      value={l.color}
                      onChange={(e) =>
                        patch(l.line, { color: e.target.value, hex: hexOf(e.target.value) ?? l.hex })
                      }
                    />
                  )}
                </Field>
                <Field label="Mẻ nhuộm">
                  {(id) => (
                    <TextInput
                      id={id}
                      value={l.lot}
                      onChange={(e) => patch(l.line, { lot: e.target.value })}
                    />
                  )}
                </Field>
              </div>
              <KgEntry value={l.weights} onChange={(weights) => patch(l.line, { weights })} />
            </section>
          );
        })}
        {move && (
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
        <Field label="Ngày về" className="w-40">
          {(id) => (
            <TextInput id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          )}
        </Field>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="mr-1 text-muted-foreground">
            {kgs.length} cây, {kg(sumKg(kgs))}
          </p>
          {move && (
            <Button type="button" variant="outline" className="h-10" onClick={() => save(false)}>
              Chuyển, nhập kho sau
            </Button>
          )}
          <Button type="submit" className={cn(goldButton, "h-10")}>
            {move ? "Nhập kho và chuyển" : "Nhập kho"}
          </Button>
        </div>
      </div>
    </form>
  );
}
