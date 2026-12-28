"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createReceipt } from "@/lib/actions";
import { money, today } from "@/lib/format";
import { balanceOf, METHOD_LABEL } from "@/lib/queries";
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
