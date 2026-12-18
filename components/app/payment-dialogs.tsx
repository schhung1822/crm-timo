"use client";

import { useState } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createReceipt, createReturn } from "@/lib/actions";
import { date, kg, kgNum, money, sumKg, today } from "@/lib/format";
import { balanceOf, lineNet, METHOD_LABEL, netKg, returnedKeys, returnedKg } from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Customer, Receipt } from "@/lib/types";
import { Field, MoneyInput, Picker, TextInput } from "./bits";
import type { DocRef } from "./documents";

type Props = { customer: Customer; onDone: (doc: DocRef) => void };
type DialogProps = Props & { open: boolean; onOpenChange: (open: boolean) => void };

export function ReceiptDialog({ open, onOpenChange, ...props }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <ReceiptForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function ReceiptForm({ customer, onDone }: Props) {
  const balance = balanceOf(useData(), customer);
  const [amount, setAmount] = useState(0);
  const [day, setDay] = useState(today);
  const [method, setMethod] = useState<Receipt["method"]>("cash");
  const [note, setNote] = useState("");

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const r = attempt((d) =>
          createReceipt(d, { customerId: customer.id, date: day, amount, method, note }),
        );
        if (!r) return;
        toast(`Đã thu ${money(r.amount)}.`);
        onDone({ kind: "receipt", id: r.id });
      }}
    >
      <DialogHeader>
        <DialogTitle>Thu tiền của {customer.name}</DialogTitle>
        <DialogDescription>Đang nợ {money(balance)}</DialogDescription>
      </DialogHeader>
      <Field
        label="Số tiền thu (đ)"
        hint={amount > 0 && `Sau khi thu còn nợ ${money(balance - amount)}`}
      >
        {(id) => (
          <div className="flex gap-2">
            <MoneyInput id={id} value={amount} onChange={setAmount} />
            {balance > 0 && (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={() => setAmount(balance)}
              >
                Thu hết nợ
              </Button>
            )}
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngày thu">
          {(id) => (
            <TextInput id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          )}
        </Field>
        <Field label="Hình thức">
          {(id) => (
            <Picker
              id={id}
              value={method}
              onChange={setMethod}
              options={(["cash", "bank"] as const).map((m) => ({
                value: m,
                label: METHOD_LABEL[m],
              }))}
            />
          )}
        </Field>
      </div>
      <Field label="Ghi chú">
        {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <DialogFooter>
        <Button type="submit" size="lg">
          Lưu phiếu thu
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ReturnDialog({ open, onOpenChange, ...props }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <ReturnForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function ReturnForm({ customer, onDone }: Props) {
  const data = useData();
  const slips = data.slips.filter((s) => s.customerId === customer.id).reverse();
  const [mode, setMode] = useState<"slip" | "part" | "amount">(slips.length ? "slip" : "amount");
  const [slipId, setSlipId] = useState<number | null>(slips[0]?.id ?? null);
  const [keys, setKeys] = useState<string[]>([]);
  const [restock, setRestock] = useState(true);
  const [line, setLine] = useState(0);
  const [weight, setWeight] = useState("");
  const [amount, setAmount] = useState(0);
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");

  const slip = slips.find((s) => s.id === slipId);
  const done = slip ? returnedKeys(data, slip.id) : new Set<string>();
  const value = (slip?.lines ?? []).reduce((sum, l, i) => {
    const picked = l.rolls
      .filter((_, j) => keys.includes(`${i}-${j}`))
      .map((r) => netKg(r.kg, l.core));
    return sum + Math.round(sumKg(picked) * l.price);
  }, 0);
  const cut = Number(weight.replace(",", ".")) || 0;
  const part = slip?.lines[line];
  const total =
    mode === "slip" ? value : mode === "part" ? Math.round(cut * (part?.price ?? 0)) : amount;

  const slipPicker =
    slips.length === 0 ? (
      <p className="text-muted-foreground">Khách này chưa có phiếu xuất nào.</p>
    ) : (
      <Field label="Trả từ phiếu">
        {(id) => (
          <Picker
            id={id}
            value={slipId}
            onChange={(v) => {
              setSlipId(v);
              setKeys([]);
              setLine(0);
            }}
            options={slips.map((s) => ({
              value: s.id,
              label: `${s.no}, ${date(s.date)}, ${money(s.total)}`,
            }))}
          />
        )}
      </Field>
    );

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const base = { customerId: customer.id, date: day, note };
        const r = attempt((d) => {
          if (mode === "amount") return createReturn(d, { ...base, slipId: null, amount });
          if (slipId === null) throw new Error("Chưa chọn phiếu xuất.");
          if (mode === "part") return createReturn(d, { ...base, slipId, line, kg: cut });
          return createReturn(d, { ...base, slipId, keys, restock });
        });
        if (!r) return;
        toast(`Đã giảm trừ ${money(r.amount)}.`);
        onDone({ kind: "return", id: r.id });
      }}
    >
      <DialogHeader>
        <DialogTitle>{customer.name} trả hàng</DialogTitle>
      </DialogHeader>
      <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
        <TabsList className="w-full group-data-horizontal/tabs:h-10">
          <TabsTrigger value="slip">Nguyên cây</TabsTrigger>
          <TabsTrigger value="part">Ký lẻ</TabsTrigger>
          <TabsTrigger value="amount">Chỉ giảm tiền</TabsTrigger>
        </TabsList>
        <TabsContent value="slip" className="flex flex-col gap-4 pt-2">
          {slipPicker}
          {slip?.lines.map((l, i) => (
            <fieldset key={i}>
              <legend className="mb-1 font-medium">
                {[l.label, l.color].filter(Boolean).join(", ")}
              </legend>
              <div className="grid grid-cols-2 gap-x-4">
                {l.rolls.map((r, j) => {
                  const key = `${i}-${j}`;
                  return (
                    <label
                      key={key}
                      className="flex min-h-9 items-center gap-2 has-data-disabled:text-muted-foreground"
                    >
                      <Checkbox
                        disabled={done.has(key)}
                        checked={keys.includes(key)}
                        onCheckedChange={(on) =>
                          setKeys((k) => (on ? [...k, key] : k.filter((x) => x !== key)))
                        }
                      />
                      {kgNum(r.kg)} kg{done.has(key) && " (đã trả)"}
                      {l.core > 0 && !done.has(key) && (
                        <span className="text-muted-foreground">
                          tính {kgNum(netKg(r.kg, l.core))}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {slip && (
            <label className="flex items-start gap-2 border-t pt-3">
              <Checkbox className="mt-0.5" checked={restock} onCheckedChange={setRestock} />
              <span>
                Nhập lại kho để bán tiếp
                <span className="block text-muted-foreground">
                  Bỏ chọn nếu hàng lỗi. Hàng giao thẳng không nhập lại kho.
                </span>
              </span>
            </label>
          )}
        </TabsContent>
        <TabsContent value="part" className="flex flex-col gap-4 pt-2">
          {slipPicker}
          {slip && part && (
            <>
              <Field label="Mặt hàng bị lỗi">
                {(id) => (
                  <Picker
                    id={id}
                    value={line}
                    onChange={setLine}
                    options={slip.lines.map((l, i) => ({
                      value: i,
                      label: [l.label, l.color].filter(Boolean).join(", "),
                    }))}
                  />
                )}
              </Field>
              <Field
                label="Số ký cắt trả"
                hint={`Còn ${kg(sumKg([lineNet(part), -returnedKg(data, slip.id, line)]))} chưa trả, giá ${money(part.price)}/kg. Phần cắt lỗi không nhập lại kho.`}
              >
                {(id) => (
                  <TextInput
                    id={id}
                    inputMode="decimal"
                    placeholder="2,5"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                  />
                )}
              </Field>
            </>
          )}
        </TabsContent>
        <TabsContent value="amount" className="pt-2">
          <Field label="Số tiền giảm trừ (đ)">
            {(id) => <MoneyInput id={id} value={amount} onChange={setAmount} />}
          </Field>
        </TabsContent>
      </Tabs>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngày trả">
          {(id) => (
            <TextInput id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          )}
        </Field>
        <Field label="Lý do">
          {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
      <DialogFooter className="sm:items-center sm:justify-between">
        <p>
          Giảm nợ <b>{money(total)}</b>
        </p>
        <Button type="submit" size="lg">
          Lưu phiếu trả
        </Button>
      </DialogFooter>
    </form>
  );
}
