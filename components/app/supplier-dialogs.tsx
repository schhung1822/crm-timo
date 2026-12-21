"use client";

import { useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { date, money, today } from "@/lib/format";
import { PAYER_LABEL } from "@/lib/orders";
import { METHOD_LABEL } from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import {
  createPayment,
  deleteSupplier,
  orderPayable,
  saveSupplier,
  supplierSummary,
} from "@/lib/suppliers";
import { toast } from "@/lib/toast";
import type { Payer, Receipt, Supplier } from "@/lib/types";
import {
  Confirm,
  DetailDialog,
  Empty,
  Field,
  Figures,
  goldButton,
  MoneyInput,
  Picker,
  TextInput,
  useLast,
} from "./bits";
import { useCanEdit } from "./access";

type FormProps = { supplier?: Supplier; onSaved?: (id: number) => void };

export function SupplierFormDialog({
  open,
  onOpenChange,
  ...props
}: FormProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <SupplierForm {...props} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SupplierForm({ supplier, onSaved, close }: FormProps & { close: () => void }) {
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    phone: supplier?.phone ?? "",
    note: supplier?.note ?? "",
  });
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const saved = attempt((d) => saveSupplier(d, supplier?.id ?? null, form));
        if (!saved) return;
        toast(supplier ? "Đã lưu thông tin nhà cung cấp." : `Đã thêm ${saved.name}.`);
        close();
        onSaved?.(saved.id);
      }}
    >
      <DialogHeader>
        <DialogTitle>{supplier ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}</DialogTitle>
      </DialogHeader>
      <Field label="Tên nhà cung cấp">
        {(id) => (
          <TextInput
            id={id}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Điện thoại, Zalo, WeChat">
        {(id) => (
          <TextInput
            id={id}
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        )}
      </Field>
      <Field label="Ghi chú">
        {(id) => (
          <TextInput
            id={id}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        )}
      </Field>
      <DialogFooter>
        <Button type="submit" size="lg">
          {supplier ? "Lưu thay đổi" : "Thêm nhà cung cấp"}
        </Button>
      </DialogFooter>
    </form>
  );
}

type PaymentProps = {
  supplier: Supplier;
  /** Mở từ một đơn thì chọn sẵn đơn đó */
  orderId?: number;
};

export function PaymentDialog({
  open,
  onOpenChange,
  ...props
}: PaymentProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <PaymentForm {...props} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({ supplier, orderId, close }: PaymentProps & { close: () => void }) {
  const data = useData();
  const orders = data.orders.filter((o) => o.supplierId === supplier.id).toReversed();
  const { balance } = supplierSummary(data, supplier);
  const first = orders.find((o) => o.id === orderId);
  const [order, setOrder] = useState(first?.id ?? 0);
  const [amount, setAmount] = useState(0);
  const [day, setDay] = useState(today);
  const [source, setSource] = useState<Payer>(first?.payer ?? "shop");
  const [method, setMethod] = useState<Receipt["method"]>("bank");
  const [note, setNote] = useState("");
  const picked = orders.find((o) => o.id === order);
  // Trả cho một đơn thì gợi ý phần còn thiếu của đơn đó, không thì gợi ý cả số nợ.
  const due = picked ? (orderPayable(data, picked).left ?? 0) : balance;

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const paid = attempt((d) =>
          createPayment(d, {
            supplierId: supplier.id,
            orderId: order || null,
            date: day,
            amount,
            source,
            method,
            note,
          }),
        );
        if (!paid) return;
        toast(`Đã ghi trả ${money(paid.amount)} cho ${supplier.name} (${paid.no}).`);
        close();
      }}
    >
      <DialogHeader>
        <DialogTitle>Trả tiền {supplier.name}</DialogTitle>
        <DialogDescription>
          {balance < 0 ? `Đang trả trước ${money(-balance)}` : `Đang nợ ${money(balance)}`}
        </DialogDescription>
      </DialogHeader>
      {orders.length > 0 && (
        <Field label="Trả cho đơn">
          {(id) => (
            <Picker
              id={id}
              value={order}
              onChange={(next) => {
                setOrder(next);
                const o = orders.find((x) => x.id === next);
                if (o) setSource(o.payer);
              }}
              options={[
                { value: 0, label: "Không theo đơn nào" },
                ...orders.map((o) => ({ value: o.id, label: `${o.no}, ${o.customer}` })),
              ]}
            />
          )}
        </Field>
      )}
      <Field
        label="Số tiền trả (đ)"
        hint={
          picked && orderPayable(data, picked).cost === null
            ? "Đơn này chưa đủ số ký thực về để tính tiền vải."
            : amount > 0 && `Sau khi trả còn nợ ${money(balance - amount)}`
        }
      >
        {(id) => (
          <div className="flex gap-2">
            <MoneyInput id={id} value={amount} onChange={setAmount} />
            {due > 0 && (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={() => setAmount(due)}
              >
                Trả hết
              </Button>
            )}
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tiền do">
          {(id) => (
            <Picker
              id={id}
              value={source}
              onChange={setSource}
              options={(["shop", "customer"] as const).map((p) => ({
                value: p,
                label: PAYER_LABEL[p],
              }))}
            />
          )}
        </Field>
        <Field label="Hình thức">
          {(id) => (
            <Picker
              id={id}
              value={method}
              onChange={setMethod}
              options={(["bank", "cash"] as const).map((m) => ({
                value: m,
                label: METHOD_LABEL[m],
              }))}
            />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngày trả">
          {(id) => (
            <TextInput id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          )}
        </Field>
        <Field label="Ghi chú">
          {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
      <DialogFooter>
        <Button type="submit" size="lg">
          Lưu lần trả
        </Button>
      </DialogFooter>
    </form>
  );
}

export function SupplierDialog({ id, onClose }: { id: number | null; onClose: () => void }) {
  const supplier = useData().suppliers.find((s) => s.id === id);
  const shown = useLast(supplier);
  return (
    <DetailDialog open={!!supplier} onClose={onClose} className="sm:max-w-3xl">
      {shown && <Body key={shown.id} supplier={shown} onClose={onClose} />}
    </DetailDialog>
  );
}

type Modal = "pay" | "edit" | "delete";

function Body({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const data = useData();
  const [modal, setModal] = useState<Modal | null>(null);
  const can = useCanEdit();
  const { entries, orders, bought, paid, advanced, balance, pending } = supplierSummary(
    data,
    supplier,
  );
  const drafts = data.orders.filter((o) => o.supplierId === supplier.id && o.stage === "new");
  const bind = (name: Modal) => ({
    open: modal === name,
    onOpenChange: (open: boolean) => setModal(open ? name : null),
  });

  return (
    <>
      <DialogHeader className="p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">{supplier.name}</DialogTitle>
        <DialogDescription>
          {[supplier.phone, supplier.note].filter(Boolean).join(", ") || "Chưa có liên hệ"}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-end justify-between gap-4 border-y bg-muted/50 px-4 py-4">
        <div>
          <p className="text-muted-foreground">{balance < 0 ? "Đang trả trước" : "Còn phải trả"}</p>
          <p className="text-2xl font-semibold">{money(Math.abs(balance))}</p>
        </div>
        {can("suppliers") && (
          <Button size="lg" className={goldButton} onClick={() => setModal("pay")}>
            Trả tiền
          </Button>
        )}
      </div>

      <div className="min-h-0 overflow-y-auto">
        <Figures
          className="mx-4 mt-4"
          items={[
            { label: "Tiền vải đã đặt", value: money(bought), note: `${orders} đơn` },
            { label: "Đã trả", value: money(paid) },
            { label: "Xưởng ứng trước", value: money(advanced) },
            { label: "Khách thanh toán", value: money(paid - advanced) },
          ]}
        />
        {(pending > 0 || drafts.length > 0) && (
          <p className="px-4 pt-3 text-muted-foreground">
            {[
              pending > 0 && `${pending} đơn chờ số ký thực về nên chưa tính được tiền vải`,
              drafts.length > 0 &&
                `${drafts.length} đơn còn ở cột Lên đơn, chưa báo nhà cung cấp nên chưa tính nợ`,
            ]
              .filter(Boolean)
              .join("; ")}
            .
          </p>
        )}

        <Tabs defaultValue="ledger" className="p-4">
          <TabsList className="group-data-horizontal/tabs:h-9">
            <TabsTrigger value="ledger" className="px-3">
              Sổ nợ
            </TabsTrigger>
            <TabsTrigger value="info" className="px-3">
              Thông tin
            </TabsTrigger>
          </TabsList>
          <TabsContent value="ledger">
            {entries.length === 0 ? (
              <Empty>Chưa có đơn nào đặt ở nhà cung cấp này.</Empty>
            ) : (
              <ul className="divide-y">
                {entries.toReversed().map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-4 px-2 py-3">
                    <span className="min-w-0">
                      <span className="font-medium">
                        {e.kind === "order" ? "Đặt hàng" : "Trả tiền"}
                      </span>
                      <span className="block text-muted-foreground">
                        {e.no}, {date(e.date)}
                      </span>
                      <span className="block text-muted-foreground">{e.detail}</span>
                    </span>
                    <span className="shrink-0 text-right whitespace-nowrap">
                      {e.pending ? (
                        <span className="text-muted-foreground">chờ số ký</span>
                      ) : (
                        <span className={cn("font-medium", e.delta < 0 && "text-primary")}>
                          {e.delta >= 0 ? "+" : "−"}
                          {money(Math.abs(e.delta))}
                        </span>
                      )}
                      <span className="block text-muted-foreground">
                        {e.balance < 0
                          ? `trả trước ${money(-e.balance)}`
                          : `còn nợ ${money(e.balance)}`}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="info" className="flex flex-col gap-4 pt-2">
            <dl className="grid grid-cols-[7rem_1fr] gap-y-2 [&_dt]:text-muted-foreground">
              <dt>Liên hệ</dt>
              <dd>{supplier.phone || "Chưa có"}</dd>
              <dt>Ghi chú</dt>
              <dd>{supplier.note || "Không có"}</dd>
            </dl>
            <div className="flex gap-2">
              {can("suppliers") && (
                <Button variant="outline" size="lg" onClick={() => setModal("edit")}>
                  Sửa thông tin
                </Button>
              )}
              {can("suppliers") && entries.length === 0 && drafts.length === 0 && (
                <Button variant="destructive" size="lg" onClick={() => setModal("delete")}>
                  Xoá nhà cung cấp
                </Button>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <PaymentDialog {...bind("pay")} supplier={supplier} />
      <SupplierFormDialog {...bind("edit")} supplier={supplier} />
      <Confirm
        {...bind("delete")}
        title={`Xoá ${supplier.name}?`}
        body="Thông tin liên hệ của nhà cung cấp sẽ mất và không lấy lại được."
        action="Xoá"
        onConfirm={() => {
          const ok = attempt((d) => {
            deleteSupplier(d, supplier.id);
            return true;
          });
          if (!ok) return;
          toast("Đã xoá nhà cung cấp.");
          onClose();
        }}
      />
    </>
  );
}
