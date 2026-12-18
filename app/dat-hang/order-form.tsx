"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "cn";
import { PlusIcon, TrashIcon } from "lucide-react";
import { Confirm, Field, MoneyInput, Picker, TextInput, useLast } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fold, kg, money, today } from "@/lib/format";
import {
  createOrder,
  lineStock,
  orderCost,
  orderProfit,
  orderTotal,
  parseQty,
  PAYER_LABEL,
  qtyNum,
  STAGES,
  UNIT_LABEL,
  updateOrder,
} from "@/lib/orders";
import { balanceOf, METHOD_LABEL } from "@/lib/queries";
import { deletePhotos, savePhotos } from "@/lib/photos";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Order, OrderLine, Payer, Receipt, Stage } from "@/lib/types";
import { LabelPicker } from "./labels";
import { PhotoPicker, type DraftPhoto } from "./photos";

/** Đơn đang mở trong form: đơn mới ở một trạng thái, hoặc đơn có sẵn để sửa. */
export type FormTarget = { stage: Stage } | { order: Order };

type Line = Omit<OrderLine, "qty" | "actual"> & { key: number; qty: string; actual: string };

const blankLine = (key: number, like?: Line): Line => ({
  key,
  product: like?.product ?? "",
  color: "",
  qty: "",
  unit: like?.unit ?? "roll",
  price: like?.price ?? 0,
  cost: like?.cost ?? 0,
  per: like?.per ?? "kg",
  actual: "",
});

const UNITS = (["roll", "kg", "m"] as const).map((value) => ({ value, label: UNIT_LABEL[value] }));
const PERS = (["kg", "m"] as const).map((value) => ({ value, label: `/${value}` }));
const PAYERS = (["shop", "customer"] as const).map((value) => ({ value, label: PAYER_LABEL[value] }));
const METHODS = (["bank", "cash"] as const).map((value) => ({ value, label: METHOD_LABEL[value] }));
const numberText = (n: number) => (n ? qtyNum(n) : "");

/** Cho biết kho còn bao nhiêu cây của mã và màu đang gõ, để quyết định lấy sẵn hay đặt nhà cung cấp. */
function StockHint({
  line,
  orderId,
}: {
  line: Pick<OrderLine, "product" | "color">;
  orderId: number | null;
}) {
  const data = useData();
  if (!line.product.trim()) return <span />;
  const { product, color, rolls, kg: weight } = lineStock(data, line, orderId);
  const text = !product
    ? "Kho chưa có mã này"
    : rolls.length
      ? `Kho còn ${rolls.length} cây, ${kg(weight)}${line.color.trim() ? "" : " (mọi màu)"}`
      : line.color.trim() && !color
        ? "Kho chưa có màu này"
        : "Kho đã hết";
  return (
    <span className={cn(rolls.length ? "font-medium text-primary" : "text-muted-foreground")}>
      {text}
    </span>
  );
}

export function OrderFormDialog({
  target,
  onClose,
}: {
  target: FormTarget | null;
  onClose: () => void;
}) {
  const shown = useLast(target);
  const dirty = useRef(false);
  const [asking, setAsking] = useState(false);
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open, details) => {
        if (open) return;
        if (dirty.current) {
          // Lỡ tay vuốt hoặc bấm ra ngoài thì hỏi lại, tránh mất ảnh vừa chụp.
          details.cancel();
          setAsking(true);
        } else onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-5xl"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && (
          <OrderForm target={shown} close={onClose} onDirty={(on) => (dirty.current = on)} />
        )}
        <Confirm
          open={asking}
          onOpenChange={setAsking}
          title="Bỏ phần đang nhập?"
          body="Ảnh và thông tin vừa nhập chưa được lưu."
          action="Bỏ, không lưu"
          onConfirm={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

function OrderForm({
  target,
  close,
  onDirty,
}: {
  target: FormTarget;
  close: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const data = useData();
  const order = "order" in target ? target.order : null;
  const listId = useId();
  const [initial] = useState(() => ({
    customer: order?.customer ?? "",
    date: order?.date ?? today(),
    stage: "stage" in target ? target.stage : target.order.stage,
    deposit: order?.deposit ?? 0,
    depositMethod: (data.receipts.find((r) => r.orderId === order?.id)?.method ??
      "bank") as Receipt["method"],
    supplier: data.suppliers.find((s) => s.id === order?.supplierId)?.name ?? "",
    payer: (order?.payer ?? "shop") as Payer,
    note: order?.note ?? "",
    labels: order?.labels ?? [],
    lines: order?.lines.length
      ? order.lines.map((l, key): Line => ({
          ...l,
          key,
          qty: numberText(l.qty),
          actual: numberText(l.actual),
        }))
      : [blankLine(0)],
    photos: (order?.photos ?? []).map((id): DraftPhoto => ({ key: id, id })),
  }));
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (key: number, patch: Partial<Line>) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));

  useEffect(() => {
    onDirty(form !== initial);
    return () => onDirty(false);
  }, [form, initial, onDirty]);

  const lines = form.lines.map(
    ({ product, color, unit, price, cost, per, qty, actual }): OrderLine => ({
    product,
    color,
    unit,
    price,
    cost,
    per,
    qty: parseQty(qty),
    actual: unit === per ? 0 : parseQty(actual),
    }),
  );
  const filled = { lines: lines.filter((l) => l.product || l.qty || l.price) };
  const total = orderTotal(filled);
  const cost = orderCost(filled);
  const profit = orderProfit(filled);
  const customer = data.customers.find((c) => fold(c.name) === fold(form.customer.trim()));
  const owed = customer ? balanceOf(data, customer) : 0;

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const fresh = form.photos.flatMap((p) => (p.picture ? [p.picture] : []));
    let ids: string[];
    try {
      ids = await savePhotos(fresh);
    } catch {
      setSaving(false);
      return toast("Không lưu được ảnh, có thể máy đã hết chỗ trống.", "error");
    }
    let next = 0;
    const photos = form.photos.map((p) => p.id ?? ids[next++]);
    const input = {
      customer: form.customer,
      date: form.date,
      stage: form.stage,
      deposit: form.deposit,
      depositMethod: form.depositMethod,
      supplier: form.supplier,
      payer: form.payer,
      note: form.note,
      labels: form.labels,
      lines,
      photos,
    };
    const saved = attempt((d) => (order ? updateOrder(d, order.id, input) : createOrder(d, input)));
    setSaving(false);
    if (!saved) return void deletePhotos(ids).catch(() => {});
    if (order) void deletePhotos(order.photos.filter((id) => !photos.includes(id))).catch(() => {});
    for (const p of form.photos) if (p.url) URL.revokeObjectURL(p.url);
    toast(order ? `Đã lưu ${saved.no}.` : `Đã lên đơn ${saved.no} cho ${saved.customer}.`);
    close();
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">
          {order ? `Sửa ${order.no}` : "Đơn đặt hàng mới"}
        </DialogTitle>
      </DialogHeader>
      <div className="grid min-h-0 items-start gap-5 overflow-y-auto overscroll-contain p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="md:sticky md:top-0">
          <PhotoPicker
            photos={form.photos}
            onAdd={(added) => setForm((f) => ({ ...f, photos: [...f.photos, ...added] }))}
            onRemove={(key) =>
              setForm((f) => ({ ...f, photos: f.photos.filter((p) => p.key !== key) }))
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field
              label="Khách hàng"
              hint={
                form.customer.trim() &&
                (!customer
                  ? "Khách mới, sẽ thêm vào danh sách khi lưu đơn"
                  : owed < 0
                    ? `Trả trước ${money(-owed)}`
                    : `Đang nợ ${money(owed)}`)
              }
            >
              {(id) => (
                <TextInput
                  id={id}
                  list={`${listId}-khach`}
                  value={form.customer}
                  onChange={(e) => set({ customer: e.target.value })}
                />
              )}
            </Field>
            <Field label="Ngày đặt">
              {(id) => (
                <TextInput
                  id={id}
                  type="date"
                  value={form.date}
                  onChange={(e) => set({ date: e.target.value })}
                />
              )}
            </Field>
          </div>

          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-1.5 text-sm font-medium">Hàng đặt</legend>
            {form.lines.map((l, i) => {
              const name = `dòng ${i + 1}`;
              return (
                <div key={l.key} className="flex flex-col gap-2 rounded-xl border p-3">
                  <div className="flex gap-2">
                    <TextInput
                      aria-label={`Sản phẩm, ${name}`}
                      placeholder="Sản phẩm"
                      list={`${listId}-hang`}
                      value={l.product}
                      onChange={(e) => setLine(l.key, { product: e.target.value })}
                    />
                    <TextInput
                      aria-label={`Màu sắc, ${name}`}
                      placeholder="Màu sắc"
                      value={l.color}
                      onChange={(e) => setLine(l.key, { color: e.target.value })}
                    />
                    {form.lines.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="size-10"
                        aria-label={`Bỏ ${name}`}
                        onClick={() => set({ lines: form.lines.filter((x) => x.key !== l.key) })}
                      >
                        <TrashIcon />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_minmax(0,1.4fr)_4.25rem] gap-2">
                    <TextInput
                      aria-label={`Số lượng, ${name}`}
                      placeholder="SL"
                      inputMode="decimal"
                      className="text-right"
                      value={l.qty}
                      onChange={(e) => setLine(l.key, { qty: e.target.value })}
                    />
                    <Picker
                      label={`Đơn vị, ${name}`}
                      value={l.unit}
                      options={UNITS}
                      onChange={(unit) =>
                        // Đặt theo ký hay mét thì thường tính tiền theo chính đơn vị đó.
                        setLine(l.key, { unit, per: unit === "roll" ? l.per : unit })
                      }
                    />
                    <MoneyInput
                      aria-label={`Đơn giá, ${name}`}
                      placeholder="Giá bán"
                      value={l.price}
                      onChange={(price) => setLine(l.key, { price })}
                    />
                    <Picker
                      label={`Giá tính theo, ${name}`}
                      value={l.per}
                      options={PERS}
                      onChange={(per) => setLine(l.key, { per })}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <StockHint line={l} orderId={order?.id ?? null} />
                    <label className="flex shrink-0 items-center gap-2 text-muted-foreground">
                      Giá nhập
                      <MoneyInput
                        className="w-28 text-foreground"
                        value={l.cost}
                        onChange={(cost) => setLine(l.key, { cost })}
                      />
                    </label>
                  </div>
                  {l.unit !== l.per && (
                    <label className="flex items-center justify-between gap-3 text-muted-foreground">
                      <span>Số {l.per === "kg" ? "ký" : "mét"} thực về, điền khi hàng tới</span>
                      <TextInput
                        inputMode="decimal"
                        className="w-28 shrink-0 text-right text-foreground"
                        value={l.actual}
                        onChange={(e) => setLine(l.key, { actual: e.target.value })}
                      />
                    </label>
                  )}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              className="h-10 self-start"
              onClick={() =>
                set({
                  lines: [
                    ...form.lines,
                    blankLine(Math.max(...form.lines.map((l) => l.key)) + 1, form.lines.at(-1)),
                  ],
                })
              }
            >
              <PlusIcon />
              Thêm dòng
            </Button>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Nhà cung cấp"
              hint={!form.supplier.trim() && "Để trống nếu lấy hàng có sẵn trong kho"}
            >
              {(id) => (
                <TextInput
                  id={id}
                  list={`${listId}-ncc`}
                  value={form.supplier}
                  onChange={(e) => set({ supplier: e.target.value })}
                />
              )}
            </Field>
            {form.supplier.trim() && (
              <Field label="Tiền vải trả nhà cung cấp">
                {(id) => (
                  <Picker
                    id={id}
                    value={form.payer}
                    options={PAYERS}
                    onChange={(payer) => set({ payer })}
                  />
                )}
              </Field>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field
              label="Tiền cọc (đ)"
              hint={form.deposit === 0 ? "Để trống nếu không cọc" : "Ghi vào công nợ của khách"}
            >
              {(id) => (
                <MoneyInput id={id} value={form.deposit} onChange={(deposit) => set({ deposit })} />
              )}
            </Field>
            {form.deposit > 0 && (
              <Field label="Khách cọc bằng">
                {(id) => (
                  <Picker
                    id={id}
                    value={form.depositMethod}
                    options={METHODS}
                    onChange={(depositMethod) => set({ depositMethod })}
                  />
                )}
              </Field>
            )}
            <Field label="Trạng thái">
              {(id) => (
                <Picker
                  id={id}
                  value={form.stage}
                  options={STAGES.map((s) => ({ value: s.id, label: s.label }))}
                  onChange={(stage) => set({ stage })}
                />
              )}
            </Field>
          </div>
          <LabelPicker value={form.labels} onChange={(labels) => set({ labels })} />
          <Field label="Mô tả">
            {(id) => (
              <textarea
                id={id}
                rows={2}
                value={form.note}
                onChange={(e) => set({ note: e.target.value })}
                className="w-full rounded-lg border border-input bg-card px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
              />
            )}
          </Field>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-muted/50 p-4">
        <p>
          {total !== null && (
            <>
              Tổng <b>{money(total)}</b>
            </>
          )}
          {!!cost && (
            <span className="block text-muted-foreground">
              Tiền vải nhập {money(cost)}
              {profit !== null && `, lãi tạm tính ${money(profit)}`}
            </span>
          )}
        </p>
        <Button type="submit" className="h-10 px-4" disabled={saving}>
          {order ? "Lưu thay đổi" : "Lưu đơn"}
        </Button>
      </div>
      <datalist id={`${listId}-khach`}>
        {data.customers.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>
      <datalist id={`${listId}-ncc`}>
        {data.suppliers.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
      <datalist id={`${listId}-hang`}>
        {[
          ...new Set([
            ...data.products.map((p) => p.code),
            ...data.orders.flatMap((o) => o.lines.map((l) => l.product)),
          ]),
        ].map((code) => (
          <option key={code} value={code} />
        ))}
      </datalist>
    </form>
  );
}
