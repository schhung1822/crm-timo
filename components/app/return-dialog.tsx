"use client";

import { useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createReturn } from "@/lib/actions";
import { slipLineColor } from "@/lib/fabrics";
import { date, kg, kgNum, money, sumKg, today } from "@/lib/format";
import { manyWarehouses, warehouseIdOf, warehouseName } from "@/lib/places";
import {
  lineNet,
  netKg,
  OTHER_REASON,
  RETURN_REASONS,
  returnedKeys,
  returnedKg,
  returnTarget,
} from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Customer } from "@/lib/types";
import { Field, MoneyInput, Picker, TextInput } from "./bits";
import type { DocRef } from "./documents";
import { WarehousePicker } from "./places";

type Props = {
  customer: Customer;
  /** Mở từ một đơn: chỉ trả hàng của các phiếu xuất thuộc đơn đó */
  order?: { id: number; no: string };
  onDone: (doc: DocRef) => void;
};

export function ReturnDialog({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <ReturnForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

const parse = (s: string | undefined) => Number((s ?? "").trim().replace(",", ".")) || 0;

function ReturnForm({ customer, order, onDone }: Props) {
  const data = useData();
  const slips = data.slips
    .filter((s) => s.customerId === customer.id && (!order || s.orderId === order.id))
    .reverse();
  const [mode, setMode] = useState<"goods" | "amount">(slips.length ? "goods" : "amount");
  const [slipId, setSlipId] = useState<number | null>(slips[0]?.id ?? null);
  const [keys, setKeys] = useState<string[]>([]);
  // Số ký cắt trả lẻ đang gõ, theo vị trí dòng trên phiếu xuất.
  const [cuts, setCuts] = useState<Record<number, string>>({});
  const [restock, setRestock] = useState(true);
  const [warehouse, setWarehouse] = useState<number | null>(null);
  const [amount, setAmount] = useState(0);
  const [day, setDay] = useState(today);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const goods = mode === "goods";
  const slip = slips.find((s) => s.id === slipId);
  const done = slip ? returnedKeys(data, slip.id) : new Set<string>();
  const lines = (slip?.lines ?? []).map((line, at) => {
    const free = line.rolls.flatMap((_, j) => (done.has(`${at}-${j}`) ? [] : [`${at}-${j}`]));
    const whole = line.rolls.filter((_, j) => keys.includes(`${at}-${j}`));
    const cut = parse(cuts[at]);
    const back = sumKg([...whole.map((r) => netKg(r.kg, line.core)), cut]);
    return {
      line,
      name: [line.label, slipLineColor(data, line)].filter(Boolean).join(", "),
      free,
      whole: whole.length,
      cut,
      back,
      left: sumKg([lineNet(line), -returnedKg(data, slip!.id, at)]),
      total: Math.round(back * line.price),
      stockable: returnTarget(data, line) !== null,
    };
  });
  const picked = lines.filter((l) => l.back > 0);
  const total = goods ? picked.reduce((n, l) => n + l.total, 0) : amount;
  const count = picked.reduce((n, l) => n + l.whole, 0);
  // Hàng giao thẳng không trùng mã nào trong bảng vải thì kho không có chỗ ghi.
  const stuck = picked.filter((l) => !l.stockable).map((l) => l.name);
  const place = warehouseIdOf(data, warehouse ?? slip?.warehouseId);

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const base = { customerId: customer.id, date: day, reason: reason ?? "", note };
        const r = attempt((d) => {
          if (!goods) return createReturn(d, { ...base, slipId: null, amount });
          if (slipId === null) throw new Error("Chưa chọn phiếu xuất.");
          return createReturn(d, {
            ...base,
            slipId,
            keys,
            cuts: Object.entries(cuts).flatMap(([at, text]) =>
              text.trim() ? [{ line: Number(at), kg: parse(text) }] : [],
            ),
            restock,
            warehouseId: place,
          });
        });
        if (!r) return;
        toast(
          `Đã giảm nợ ${money(r.amount)}${r.restocked ? ", hàng đã về tồn kho" : ""}.`,
        );
        onDone({ kind: "return", id: r.id });
      }}
    >
      <DialogHeader>
        <DialogTitle>{customer.name} trả hàng</DialogTitle>
        <DialogDescription>
          {order
            ? `Đơn ${order.no}, chọn trong hàng đã xuất cho khách.`
            : "Chọn trong hàng đã xuất cho khách, hoặc chỉ giảm tiền."}
        </DialogDescription>
      </DialogHeader>
      {!order && (
        <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
          <TabsList className="w-full group-data-horizontal/tabs:h-10">
            <TabsTrigger value="goods">Trả hàng</TabsTrigger>
            <TabsTrigger value="amount">Chỉ giảm tiền</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {goods && !slips.length && (
        <p className="text-muted-foreground">Khách này chưa có phiếu xuất nào.</p>
      )}
      {goods && slip && (
        <>
          <Field label="Trả từ phiếu">
            {(id) => (
              <Picker
                id={id}
                value={slipId}
                onChange={(v) => {
                  setSlipId(v);
                  setKeys([]);
                  setCuts({});
                  setWarehouse(null);
                }}
                options={slips.map((s) => ({
                  value: s.id,
                  label: `${s.no}, ${date(s.date)}, ${money(s.total)}`,
                }))}
              />
            )}
          </Field>
          <div className="divide-y rounded-xl border">
            {lines.map(({ line: l, name, free, left, cut }, i) => {
              const all = free.length > 0 && free.every((k) => keys.includes(k));
              const over = lines[i].back > left;
              return (
                <fieldset key={i} aria-label={name} className="flex flex-col gap-2 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{name}</p>
                      <p className="text-sm text-muted-foreground">
                        {left > 0 ? `Khách còn giữ ${kg(left)}, ` : "Đã trả hết, "}
                        {money(l.price)}/kg
                      </p>
                    </div>
                    {free.length > 1 && left > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`${all ? "Bỏ chọn" : "Chọn hết"} ${name}`}
                        onClick={() =>
                          setKeys((k) => [
                            ...k.filter((x) => !free.includes(x)),
                            ...(all ? [] : free),
                          ])
                        }
                      >
                        {all ? "Bỏ chọn" : "Chọn hết"}
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                    {l.rolls.map((r, j) => {
                      const key = `${i}-${j}`;
                      const gone = done.has(key);
                      const on = keys.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={gone || left <= 0}
                          aria-pressed={on}
                          aria-label={`Cây ${kgNum(r.kg)} kg, ${name}`}
                          onClick={() =>
                            setKeys((k) => (on ? k.filter((x) => x !== key) : [...k, key]))
                          }
                          className={cn(
                            "rounded-md border px-2.5 py-1.5 text-left outline-none transition-colors enabled:hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:bg-muted disabled:text-muted-foreground",
                            on && "border-primary bg-primary text-primary-foreground",
                          )}
                        >
                          <span className="block font-semibold">{kgNum(r.kg)}</span>
                          <span
                            className={cn("block truncate text-xs", !on && "text-muted-foreground")}
                          >
                            {gone
                              ? "Đã trả"
                              : l.core > 0
                                ? `tính ${kgNum(netKg(r.kg, l.core))}`
                                : "kg"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {left > 0 && (
                    <label className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">Cắt trả lẻ</span>
                      <TextInput
                        className="w-24"
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={`Số ký cắt trả lẻ, ${name}`}
                        aria-invalid={cut < 0 || over || undefined}
                        value={cuts[i] ?? ""}
                        onChange={(e) => setCuts({ ...cuts, [i]: e.target.value })}
                      />
                      <span className="text-muted-foreground">kg</span>
                    </label>
                  )}
                  {over && (
                    <p className="text-sm text-destructive">
                      Đang trả {kg(lines[i].back)}, nhiều hơn số khách còn giữ.
                    </p>
                  )}
                </fieldset>
              );
            })}
          </div>
          <div className="flex flex-col gap-2 rounded-xl border p-3">
            <label className="flex items-start gap-2">
              <Checkbox className="mt-0.5" checked={restock} onCheckedChange={setRestock} />
              <span>
                <span className="font-medium">Đưa về tồn kho</span>
                <span className="block text-sm text-muted-foreground">
                  {restock
                    ? "Cây về lại kho, bán tiếp được và có dấu khách trả. Phần cắt lẻ thành một cây mới."
                    : "Hàng bỏ, không về kho: xưởng chịu tiền vải của phần này."}
                </span>
              </span>
            </label>
            {restock && manyWarehouses(data) && (
              <WarehousePicker label="Kho nhận lại hàng" value={place} onChange={setWarehouse} />
            )}
            {restock && stuck.length > 0 && (
              <p className="text-sm text-warning">
                {stuck.join("; ")}: hàng giao thẳng, mã hoặc màu chưa có trong Bảng thông tin vải nên
                không về kho được, chỉ giảm nợ.
              </p>
            )}
          </div>
        </>
      )}
      {!goods && (
        <Field label="Số tiền giảm trừ (đ)">
          {(id) => <MoneyInput id={id} value={amount} onChange={setAmount} />}
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Lý do">
          {(id) => (
            <Picker
              id={id}
              value={reason}
              placeholder="Chọn lý do"
              onChange={setReason}
              options={RETURN_REASONS.map((r) => ({ value: r, label: r }))}
            />
          )}
        </Field>
        <Field label="Ngày trả">
          {(id) => (
            <TextInput id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          )}
        </Field>
      </div>
      <Field label={reason === OTHER_REASON ? "Ghi rõ lý do" : "Ghi chú"}>
        {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <DialogFooter className="sm:items-center sm:justify-between">
        <p>
          Giảm nợ <b>{money(total)}</b>
          {goods && picked.length > 0 && (
            <span className="block text-sm text-muted-foreground">
              {[count > 0 && `${count} cây`, kg(sumKg(picked.map((l) => l.back)))]
                .filter(Boolean)
                .join(", ")}
              {restock && stuck.length < picked.length && manyWarehouses(data)
                ? `, về ${warehouseName(data, place)}`
                : ""}
            </span>
          )}
        </p>
        <Button type="submit" size="lg">
          Lưu phiếu trả
        </Button>
      </DialogFooter>
    </form>
  );
}
