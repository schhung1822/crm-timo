"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "cn";
import { PlusIcon, TrashIcon } from "lucide-react";
import { Confirm, Field, MoneyInput, Picker, TextInput, useLast } from "@/components/app/bits";
import {
  findDuplicate,
  looksLikePhone,
  PartyCombobox,
  type PartyOption,
} from "@/components/app/party-combobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { date, digits, kg, money, num, today } from "@/lib/format";
import {
  createOrder,
  lastSale,
  lineStock,
  orderCost,
  orderProfit,
  orderTotal,
  parseQty,
  PAYER_LABEL,
  PHONE_DIGITS,
  qtyNum,
  STAGES,
  UNIT_LABEL,
  updateOrder,
} from "@/lib/orders";
import { balanceOf, METHOD_LABEL } from "@/lib/queries";
import { deletePhotos, savePhotos } from "@/lib/photos";
import { staffOptions, useStaff } from "@/lib/staff";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Order, OrderLine, Payer, Receipt, Stage } from "@/lib/types";
import { LabelPicker } from "./labels";
import { PhotoPicker, type DraftPhoto } from "./photos";

/**
 * Đơn đang mở trong form: đơn mới ở một trạng thái (có thể chọn sẵn khách), đơn có sẵn để sửa,
 * hoặc đơn mới chép hàng từ một đơn cũ.
 */
export type FormTarget = { stage: Stage; customerId?: number } | { order: Order } | { copy: Order };

type NewCustomer = { name: string; phone: string; address: string };
type NewSupplier = { name: string; phone: string };

/** Khung nhập khách hay nhà cung cấp mới, thay cho ô chọn trong danh sách. */
function NewPartyBox({
  title,
  backLabel,
  onBack,
  children,
}: {
  title: string;
  backLabel: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className="flex min-w-0 flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium whitespace-nowrap">{title}</span>
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium whitespace-nowrap text-primary outline-none hover:underline focus-visible:underline"
        >
          {backLabel}
        </button>
      </div>
      {children}
    </div>
  );
}

type Line = Omit<OrderLine, "qty" | "actual"> & {
  key: number;
  qty: string;
  actual: string;
  /** Giá chưa do người dùng gõ tay, nên được thay bằng giá lần trước của khách */
  auto: boolean;
  /** Mã đơn hoặc phiếu mà giá đang điền được lấy từ đó; null khi không phải giá tự điền */
  from: string | null;
};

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
  auto: true,
  from: like?.from ?? null,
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
  const me = useSessionUser();
  const staff = useStaff();
  // Nhân viên chỉ xem đơn của mình thì đơn nào cũng đứng tên chính họ, không có ô chọn.
  const ownOnly = !!me?.ownOrdersOnly;
  const order = "order" in target ? target.order : null;
  // Đặt lại như đơn cũ: chép khách, hàng, nhà cung cấp; cọc, ảnh, nhãn, ghi chú để trống.
  const copy = "copy" in target ? target.copy : null;
  const base = order ?? copy;
  const listId = useId();
  const [initial] = useState(() => ({
    staffId: order ? order.staffId : (me?.id ?? null),
    customerId: base?.customerId ?? ("stage" in target ? (target.customerId ?? null) : null),
    newCustomer: null as NewCustomer | null,
    date: order?.date ?? today(),
    stage: order ? order.stage : "stage" in target ? target.stage : ("new" as Stage),
    deposit: order?.deposit ?? 0,
    depositMethod: (data.receipts.find((r) => order && r.orderId === order.id)?.method ??
      "bank") as Receipt["method"],
    supplierId: base?.supplierId ?? null,
    newSupplier: null as NewSupplier | null,
    payer: (base?.payer ?? "shop") as Payer,
    note: order?.note ?? "",
    labels: order?.labels ?? [],
    lines: base?.lines.length
      ? base.lines.map((l, key): Line => ({
          ...l,
          key,
          qty: numberText(l.qty),
          actual: order ? numberText(l.actual) : "",
          auto: false,
          from: null,
        }))
      : [blankLine(0)],
    photos: (order?.photos ?? []).map((id): DraftPhoto => ({ key: id, id })),
  }));
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (key: number, patch: Partial<Line>) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));

  /** Điền giá lần trước của khách cho một dòng, trừ khi người dùng đã tự gõ giá. */
  const fill = (l: Line, customerId: number | undefined): Line => {
    if (l.price && !l.auto) return l;
    const sale = customerId === undefined ? null : lastSale(data, customerId, l, order?.id ?? null);
    if (sale) return { ...l, price: sale.price, per: sale.per, auto: true, from: sale.no };
    return l.from ? { ...l, price: 0, from: null } : l;
  };
  const refill = (key: number, patch: Partial<Line>) =>
    setForm((f) => {
      const id = f.customerId ?? undefined;
      return {
        ...f,
        lines: f.lines.map((l) => (l.key === key ? fill({ ...l, ...patch }, id) : l)),
      };
    });
  const setCustomer = (id: number | null) =>
    setForm((f) => ({
      ...f,
      customerId: id,
      newCustomer: null,
      lines: f.lines.map((l) => fill(l, id ?? undefined)),
    }));
  /** Chữ đang gõ trong ô tìm: giống số điện thoại thì điền vào ô số, không thì vào ô tên. */
  const startCustomer = (typed: string) =>
    setForm((f) => ({
      ...f,
      customerId: null,
      newCustomer: looksLikePhone(typed)
        ? { name: "", phone: typed, address: "" }
        : { name: typed, phone: "", address: "" },
      lines: f.lines.map((l) => fill(l, undefined)),
    }));
  const setNewCustomer = (patch: Partial<NewCustomer>) =>
    setForm((f) => (f.newCustomer ? { ...f, newCustomer: { ...f.newCustomer, ...patch } } : f));
  const setNewSupplier = (patch: Partial<NewSupplier>) =>
    setForm((f) => (f.newSupplier ? { ...f, newSupplier: { ...f.newSupplier, ...patch } } : f));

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
  const customer = data.customers.find((c) => c.id === form.customerId);
  const owed = customer ? balanceOf(data, customer) : 0;
  const supplier = data.suppliers.find((s) => s.id === form.supplierId);
  const customers: PartyOption[] = data.customers.map((c) => ({ ...c, detail: c.address }));
  const suppliers: PartyOption[] = data.suppliers.map((s) => ({ ...s, detail: s.note }));
  const nc = form.newCustomer;
  const ns = form.newSupplier;
  // Khách "mới" thật ra đã có: báo ngay để chọn lại, khỏi tạo hai hồ sơ cho một người.
  const sameCustomer = nc && findDuplicate(data.customers, nc.name, nc.phone, PHONE_DIGITS);
  const sameSupplier = ns && findDuplicate(data.suppliers, ns.name, "", PHONE_DIGITS);

  const submit = async () => {
    if (saving) return;
    const party = form.newCustomer ?? (form.customerId !== null ? { id: form.customerId } : null);
    if (!party)
      return toast(
        "Chưa chọn khách hàng. Gõ tên hoặc số điện thoại để tìm, hoặc thêm khách mới.",
        "error",
      );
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
      customer: party,
      date: form.date,
      stage: form.stage,
      deposit: form.deposit,
      depositMethod: form.depositMethod,
      supplier: form.newSupplier ?? (form.supplierId !== null ? { id: form.supplierId } : null),
      payer: form.payer,
      note: form.note,
      labels: form.labels,
      lines,
      photos,
      staffId: ownOnly && me ? me.id : form.staffId,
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
          {order ? `Sửa ${order.no}` : copy ? `Đơn mới, chép từ ${copy.no}` : "Đơn đặt hàng mới"}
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
            {nc ? (
              <NewPartyBox
                title="Khách mới"
                backLabel="Chọn khách có sẵn"
                onBack={() => setCustomer(null)}
              >
                <TextInput
                  aria-label="Tên khách mới"
                  placeholder="Tên khách"
                  autoFocus={!nc.name}
                  value={nc.name}
                  onChange={(e) => setNewCustomer({ name: e.target.value })}
                />
                <TextInput
                  aria-label="Số điện thoại khách mới"
                  placeholder="Số điện thoại"
                  type="tel"
                  inputMode="tel"
                  autoFocus={!!nc.name}
                  value={nc.phone}
                  onChange={(e) => setNewCustomer({ phone: e.target.value })}
                />
                <TextInput
                  aria-label="Địa chỉ khách mới"
                  placeholder="Địa chỉ (không bắt buộc)"
                  value={nc.address}
                  onChange={(e) => setNewCustomer({ address: e.target.value })}
                />
                {sameCustomer ? (
                  <p className="text-sm">
                    {digits(sameCustomer.phone) === digits(nc.phone)
                      ? `Số này đã là của khách ${sameCustomer.name}.`
                      : `Đã có khách tên ${sameCustomer.name}.`}{" "}
                    <button
                      type="button"
                      onClick={() => setCustomer(sameCustomer.id)}
                      className="font-medium text-primary outline-none hover:underline focus-visible:underline"
                    >
                      Chọn khách này
                    </button>
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Khách được thêm vào danh sách khi lưu đơn. Cần tên và số điện thoại.
                  </p>
                )}
              </NewPartyBox>
            ) : (
              <Field
                label="Khách hàng"
                hint={
                  customer && (
                    <>
                      <span className="block">
                        {[customer.phone, customer.address].filter(Boolean).join(", ") ||
                          "Chưa có số điện thoại và địa chỉ"}
                      </span>
                      <span className="block">
                        {owed < 0 ? `Trả trước ${money(-owed)}` : `Đang nợ ${money(owed)}`}
                      </span>
                    </>
                  )
                }
              >
                {(id) => (
                  <PartyCombobox
                    id={id}
                    items={customers}
                    value={form.customerId}
                    onChange={setCustomer}
                    onCreate={startCustomer}
                    createLabel="Thêm khách mới"
                    placeholder="Gõ tên hoặc số điện thoại"
                  />
                )}
              </Field>
            )}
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
              const sale =
                customer && l.product.trim()
                  ? lastSale(data, customer.id, l, order?.id ?? null)
                  : null;
              const same = sale && sale.price === l.price && sale.per === l.per;
              return (
                <div key={l.key} className="flex flex-col gap-2 rounded-xl border p-3">
                  <div className="flex gap-2">
                    <TextInput
                      aria-label={`Sản phẩm, ${name}`}
                      placeholder="Sản phẩm"
                      list={`${listId}-hang`}
                      value={l.product}
                      onChange={(e) => refill(l.key, { product: e.target.value })}
                    />
                    <TextInput
                      aria-label={`Màu sắc, ${name}`}
                      placeholder="Màu sắc"
                      value={l.color}
                      onChange={(e) => refill(l.key, { color: e.target.value })}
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
                        refill(l.key, { unit, per: unit === "roll" ? l.per : unit })
                      }
                    />
                    <MoneyInput
                      aria-label={`Đơn giá, ${name}`}
                      placeholder="Giá bán"
                      value={l.price}
                      onChange={(price) => setLine(l.key, { price, auto: false, from: null })}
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
                  {sale && (
                    <p className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                      <span>
                        {same
                          ? "Giá lần trước của khách này"
                          : `Lần trước khách này mua ${num(sale.price)} đ/${sale.per}`}
                        , {sale.no} ngày {date(sale.date)}
                      </span>
                      {!same && (
                        <button
                          type="button"
                          className="font-medium text-primary underline-offset-3 outline-none hover:underline focus-visible:underline"
                          onClick={() =>
                            setLine(l.key, {
                              price: sale.price,
                              per: sale.per,
                              auto: true,
                              from: sale.no,
                            })
                          }
                        >
                          Dùng giá này
                        </button>
                      )}
                    </p>
                  )}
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
            {ns ? (
              <NewPartyBox
                title="Nhà cung cấp mới"
                backLabel="Chọn có sẵn"
                onBack={() => set({ newSupplier: null })}
              >
                <TextInput
                  aria-label="Tên nhà cung cấp mới"
                  placeholder="Tên nhà cung cấp"
                  autoFocus={!ns.name}
                  value={ns.name}
                  onChange={(e) => setNewSupplier({ name: e.target.value })}
                />
                <TextInput
                  aria-label="Số điện thoại nhà cung cấp mới"
                  placeholder="Số điện thoại (không bắt buộc)"
                  type="tel"
                  inputMode="tel"
                  autoFocus={!!ns.name}
                  value={ns.phone}
                  onChange={(e) => setNewSupplier({ phone: e.target.value })}
                />
                {sameSupplier && (
                  <p className="text-sm">
                    Đã có nhà cung cấp {sameSupplier.name}.{" "}
                    <button
                      type="button"
                      onClick={() => set({ supplierId: sameSupplier.id, newSupplier: null })}
                      className="font-medium text-primary outline-none hover:underline focus-visible:underline"
                    >
                      Chọn nhà cung cấp này
                    </button>
                  </p>
                )}
              </NewPartyBox>
            ) : (
              <Field
                label="Nhà cung cấp"
                hint={
                  supplier
                    ? [supplier.phone, supplier.note].filter(Boolean).join(" · ")
                    : "Để trống nếu lấy hàng có sẵn trong kho"
                }
              >
                {(id) => (
                  <PartyCombobox
                    id={id}
                    items={suppliers}
                    value={form.supplierId}
                    onChange={(supplierId) => set({ supplierId })}
                    onCreate={(typed) =>
                      set({
                        supplierId: null,
                        newSupplier: looksLikePhone(typed)
                          ? { name: "", phone: typed }
                          : { name: typed, phone: "" },
                      })
                    }
                    createLabel="Thêm nhà cung cấp mới"
                    placeholder="Gõ tên để tìm"
                  />
                )}
              </Field>
            )}
            {(supplier || ns) && (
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
            {!ownOnly && (
              <Field label="Người phụ trách">
                {(id) => (
                  <Picker
                    id={id}
                    value={form.staffId ?? 0}
                    options={staffOptions(staff, form.staffId)}
                    onChange={(v) => set({ staffId: v || null })}
                  />
                )}
              </Field>
            )}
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
