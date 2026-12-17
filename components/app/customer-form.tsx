"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveCustomer } from "@/lib/actions";
import { attempt } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Customer } from "@/lib/types";
import { Field, MoneyInput, TextInput } from "./bits";

type Props = {
  customer?: Customer;
  onSaved?: (id: number) => void;
};

export function CustomerFormDialog({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <Form {...props} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Form({ customer, onSaved, close }: Props & { close: () => void }) {
  const [form, setForm] = useState({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    address: customer?.address ?? "",
    note: customer?.note ?? "",
    opening: customer?.opening ?? 0,
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const saved = attempt((d) => saveCustomer(d, customer?.id ?? null, form));
        if (!saved) return;
        toast(customer ? "Đã lưu thông tin khách." : `Đã thêm ${saved.name}.`);
        close();
        onSaved?.(saved.id);
      }}
    >
      <DialogHeader>
        <DialogTitle>{customer ? "Sửa thông tin khách" : "Thêm khách hàng"}</DialogTitle>
      </DialogHeader>
      <Field label="Tên khách hàng">
        {(id) => (
          <TextInput id={id} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Điện thoại">
          {(id) => (
            <TextInput
              id={id}
              type="tel"
              value={form.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          )}
        </Field>
        <Field label="Nợ đầu kỳ (đ)">
          {(id) => (
            <MoneyInput id={id} value={form.opening} onChange={(opening) => set({ opening })} />
          )}
        </Field>
      </div>
      <Field label="Địa chỉ">
        {(id) => (
          <TextInput
            id={id}
            value={form.address}
            onChange={(e) => set({ address: e.target.value })}
          />
        )}
      </Field>
      <Field label="Ghi chú">
        {(id) => (
          <TextInput id={id} value={form.note} onChange={(e) => set({ note: e.target.value })} />
        )}
      </Field>
      <DialogFooter>
        <Button type="submit" size="lg">
          {customer ? "Lưu thay đổi" : "Thêm khách"}
        </Button>
      </DialogFooter>
    </form>
  );
}
