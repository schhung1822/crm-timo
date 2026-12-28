"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { ClipboardListIcon, PackageIcon, PlusIcon, UserRoundIcon } from "lucide-react";
import { useOwnDebts } from "@/components/app/access";
import { Confirm, Field, MoneyInput, Picker, TextInput, useLast } from "@/components/app/bits";
import {
  findDuplicate,
  looksLikePhone,
  PartyCombobox,
  type PartyOption,
} from "@/components/app/party-combobox";
import { canvas, Chip, Panel } from "@/components/app/panel";
import { BranchPicker, lastBranch, rememberBranch } from "@/components/app/places";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { digits, money, today } from "@/lib/format";
import {
  canOrder,
  createOrder,
  findProduct,
  lastSale,
  orderSummary,
  orderTotal,
  PHONE_DIGITS,
  updateOrder,
  paymentProofs,
} from "@/lib/orders";
import { manyBranches, orderBranch } from "@/lib/places";
import { balanceOf, METHOD_LABEL, stockOf } from "@/lib/queries";
import { staffOptions, useStaff } from "@/lib/staff";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Order, Receipt, Stage } from "@/lib/types";
import { StagePicker } from "@/components/app/stage";
import { LabelPicker } from "./labels";
import { blankGroup, FABRIC_PRICE, type Group, groupsOf, linesOf } from "./lines";
import { ProductGroupCard } from "./product-group";
import type { ProductOption } from "./product-input";

/**
 * Đơn đang mở trong form: đơn mới ở một trạng thái (có thể chọn sẵn khách), đơn có sẵn để sửa,
 * hoặc đơn mới chép hàng từ một đơn cũ.
 */
export type FormTarget = { stage: Stage; customerId?: number } | { order: Order } | { copy: Order };

type NewCustomer = { name: string; phone: string; address: string };

/** Khung nhập khách mới, thay cho ô chọn trong danh sách. */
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

const METHODS = (["bank", "cash"] as const).map((value) => ({ value, label: METHOD_LABEL[value] }));

export function OrderFormDialog({
  target,
  onClose,
  onSaved,
}: {
  target: FormTarget | null;
  onClose: () => void;
  /** Vừa lên một đơn mới xong (không gọi khi chỉ sửa đơn) */
  onSaved?: (order: Order) => void;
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
        className="sm:max-w-2xl lg:max-w-[min(68rem,calc(100vw-4rem))]"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && (
          <OrderForm
            target={shown}
            close={onClose}
            onSaved={onSaved}
            onDirty={(on) => (dirty.current = on)}
          />
        )}
        <Confirm
          open={asking}
          onOpenChange={setAsking}
          title="Bỏ phần đang nhập?"
          body="Thông tin vừa nhập chưa được lưu."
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
  onSaved,
  onDirty,
}: {
  target: FormTarget;
  close: () => void;
  onSaved?: (order: Order) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const data = useData();
  const me = useSessionUser();
  const staff = useStaff();
  // Nhân viên chỉ xem đơn của mình thì đơn nào cũng đứng tên chính họ, không có ô chọn.
  const ownOnly = !!me?.ownOrdersOnly;
  const order = "order" in target ? target.order : null;
  // Đặt lại như đơn cũ: chép khách, hàng, nhà cung cấp (ngầm); cọc, ảnh, nhãn, ghi chú để trống.
  const copy = "copy" in target ? target.copy : null;
  const base = order ?? copy;
  const [initial] = useState(() => ({
    staffId: order ? order.staffId : (me?.id ?? null),
    // Đơn đang sửa hay chép lại giữ chi nhánh của đơn gốc; đơn mới điền chi nhánh lên đơn lần trước trên máy này.
    branchId: base ? orderBranch(data, base) : lastBranch(data),
    customerId: base?.customerId ?? ("stage" in target ? (target.customerId ?? null) : null),
    newCustomer: null as NewCustomer | null,
    date: order?.date ?? today(),
    stage: order ? order.stage : "stage" in target ? target.stage : ("new" as Stage),
    deposit: order?.deposit ?? 0,
    depositMethod: (data.receipts.find((r) => order && r.orderId === order.id)?.method ??
      "bank") as Receipt["method"],
    note: order?.note ?? "",
    labels: order?.labels ?? [],
    groups: base?.lines.length ? groupsOf(base.lines, !!order) : [blankGroup()],
  }));
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const setGroup = (key: number, patch: Partial<Group>) =>
    setForm((f) => ({ ...f, groups: f.groups.map((g) => (g.key === key ? { ...g, ...patch } : g)) }));

  /**
   * Điền giá bán cho một mã theo Bảng thông tin vải, trừ khi người dùng đã tự chỉnh giá (bán giá riêng
   * cho khách quen). Bảng chưa có giá cho mã đó thì lấy giá lần trước của chính khách này.
   */
  const fill = (g: Group, customerId: number | undefined): Group => {
    if (g.price && !g.auto) return g;
    // Giá bảng chỉ dùng được khi cùng cách tính tiền: đặt theo ký thì giá đ/kg, theo mét thì giá đ/m.
    const listed = findProduct(data, g.product);
    if (listed?.price && (g.unit === "roll" || g.unit === listed.per))
      return { ...g, price: listed.price, per: listed.per, auto: true, from: FABRIC_PRICE };
    const sale =
      customerId === undefined
        ? null
        : lastSale(
            data,
            customerId,
            { product: g.product, color: g.colors[0]?.name ?? "", unit: g.unit },
            order?.id ?? null,
          );
    if (sale) return { ...g, price: sale.price, per: sale.per, auto: true, from: sale.no };
    return g.from ? { ...g, price: 0, from: null } : g;
  };
  const refill = (key: number, patch: Partial<Group>) =>
    setForm((f) => {
      const id = f.customerId ?? undefined;
      return {
        ...f,
        groups: f.groups.map((g) => (g.key === key ? fill({ ...g, ...patch }, id) : g)),
      };
    });
  const setCustomer = (id: number | null) =>
    setForm((f) => ({
      ...f,
      customerId: id,
      newCustomer: null,
      groups: f.groups.map((g) => fill(g, id ?? undefined)),
    }));
  /** Chữ đang gõ trong ô tìm: giống số điện thoại thì điền vào ô số, không thì vào ô tên. */
  const startCustomer = (typed: string) =>
    setForm((f) => ({
      ...f,
      customerId: null,
      newCustomer: looksLikePhone(typed)
        ? { name: "", phone: typed, address: "" }
        : { name: typed, phone: "", address: "" },
      groups: f.groups.map((g) => fill(g, undefined)),
    }));
  const setNewCustomer = (patch: Partial<NewCustomer>) =>
    setForm((f) => (f.newCustomer ? { ...f, newCustomer: { ...f.newCustomer, ...patch } } : f));
  useEffect(() => {
    onDirty(form !== initial);
    return () => onDirty(false);
  }, [form, initial, onDirty]);

  const lines = useMemo(() => linesOf(form.groups), [form.groups]);
  const filled = { lines: lines.filter((l) => l.product || l.qty || l.price) };
  const total = orderTotal(filled);
  // Chỉ đặt được mã có trong Bảng thông tin vải (`canOrder`), nên cũng chỉ gợi ý các mã đó.
  const options = useMemo<ProductOption[]>(() => {
    return data.products.map((p) => {
      const s = stockOf(data, p);
      return {
        code: p.code,
        detail: [p.fabric, p.width && `khổ ${p.width}`].filter(Boolean).join(", "),
        // Kho gần như luôn hết hàng, nên chỉ ghi chú khi thật sự còn cây để bán ngay.
        note: s.rolls ? `kho còn ${s.rolls} cây` : "",
      };
    });
  }, [data]);
  const customer = data.customers.find((c) => c.id === form.customerId);
  const owed = customer ? balanceOf(data, customer) : 0;
  const own = useOwnDebts();
  const seesOwed = !!customer && (!own || own.has(customer.id));
  const customers: PartyOption[] = data.customers.map((c) => ({ ...c, detail: c.address }));
  const nc = form.newCustomer;
  // Khách "mới" thật ra đã có: báo ngay để chọn lại, khỏi tạo hai hồ sơ cho một người.
  const sameCustomer = nc && findDuplicate(data.customers, nc.name, nc.phone, PHONE_DIGITS);
  // Đơn đang sửa đã hoàn thành hoặc đã có ảnh thanh toán thì mới chọn được Hoàn thành ngay trong form.
  const canFinish = !!order && (order.stage === "done" || paymentProofs(order).length > 0);

  const submit = () => {
    const party = form.newCustomer ?? (form.customerId !== null ? { id: form.customerId } : null);
    const bare = form.groups.find(
      (g) => canOrder(data, g.product, order) && g.product.trim() && g.colors.length === 0,
    );
    const unknown = form.groups.find((g) => g.product.trim() && !canOrder(data, g.product, order));
    if (!party)
      return toast(
        "Chưa chọn khách hàng. Gõ tên hoặc số điện thoại để tìm, hoặc thêm khách mới.",
        "error",
      );
    if (unknown)
      return toast(
        `Mã ${unknown.product.trim()} chưa có trong Bảng thông tin vải. Hãy chọn mã trong danh sách.`,
        "error",
      );
    if (bare)
      return toast(`Chưa chọn màu và số lượng cho mã ${bare.product.trim()}.`, "error");
    const input = {
      customer: party,
      date: form.date,
      stage: form.stage,
      deposit: form.deposit,
      depositMethod: form.depositMethod,
      // Nhân viên bán hàng không điền nhà cung cấp; đơn sửa hay đặt lại giữ nguyên của đơn gốc.
      supplier: base?.supplierId != null ? { id: base.supplierId } : null,
      carrierId: base?.carrierId ?? null,
      payer: base?.payer ?? ("shop" as const),
      note: form.note,
      labels: form.labels,
      lines,
      // Ảnh phiếu giấy không còn nhập ở đây (đính vào nhật ký đơn); đơn cũ có ảnh thì giữ nguyên.
      photos: order?.photos ?? [],
      staffId: ownOnly && me ? me.id : form.staffId,
      branchId: form.branchId,
    };
    const saved = attempt((d) => (order ? updateOrder(d, order.id, input) : createOrder(d, input)));
    if (!saved) return;
    if (!order) rememberBranch(saved.branchId);
    toast(order
        ? `Đã lưu ${saved.no}.${saved.no !== order.no ? " Các đơn tách đã gộp lại." : ""}`
        : `Đã lên đơn ${saved.no} cho ${saved.customer}.`);
    close();
    if (!order) onSaved?.(saved);
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">
          {order ? `Sửa ${order.no}` : copy ? `Đơn mới, chép từ ${copy.no}` : "Đơn đặt hàng mới"}
        </DialogTitle>
      </DialogHeader>
      <div
        className={cn(
          canvas,
          "grid min-h-0 items-start gap-4 overflow-y-auto overscroll-contain p-4 max-md:gap-2.5 max-md:p-2.5 lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]",
        )}
      >
        <Panel title="Khách hàng" icon={UserRoundIcon}>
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
              <Field label="Tên hoặc số điện thoại">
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
            {customer && !nc && (
              <div className="flex flex-col gap-1.5 rounded-lg bg-sky-50 px-3 py-2.5 ring-1 ring-sky-200 ring-inset">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sky-900">
                    {customer.phone || "Chưa có số điện thoại"}
                  </span>
                  {seesOwed && (
                    <Chip tone={owed > 0 ? "due" : "good"}>
                      {owed > 0
                        ? `Đang nợ ${money(owed)}`
                        : owed < 0
                          ? `Trả trước ${money(-owed)}`
                          : "Không nợ"}
                    </Chip>
                  )}
                </p>
                <p>{customer.address || "Chưa có địa chỉ"}</p>
              </div>
            )}
        </Panel>

        <fieldset className="flex min-w-0 flex-col gap-3 lg:row-span-2">
          <legend className="sr-only">Hàng đặt</legend>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
            <h3 className="flex items-center gap-2 text-[0.9375rem] font-semibold">
              <PackageIcon aria-hidden className="size-4.5 text-primary" />
              Hàng đặt
            </h3>
            <span className="font-medium text-muted-foreground">{orderSummary(filled.lines)}</span>
          </div>
          {form.groups.map((g, i) => (
            <ProductGroupCard
              key={g.key}
              group={g}
              index={i}
              customerId={form.customerId}
              orderId={order?.id ?? null}
              options={options}
              removable={form.groups.length > 1}
              onPatch={(patch) => setGroup(g.key, patch)}
              onRefill={(patch) => refill(g.key, patch)}
              onRemove={() => set({ groups: form.groups.filter((x) => x.key !== g.key) })}
            />
          ))}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full border-dashed border-primary/40 bg-card/60 font-medium text-primary"
            onClick={() => set({ groups: [...form.groups, blankGroup(form.groups.at(-1))] })}
          >
            <PlusIcon />
            Thêm mã hàng
          </Button>
        </fieldset>

        <Panel title="Thông tin đơn" icon={ClipboardListIcon}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ngày đặt" className={cn(!manyBranches(data) && "col-span-2")}>
              {(id) => (
                <TextInput
                  id={id}
                  type="date"
                  value={form.date}
                  onChange={(e) => set({ date: e.target.value })}
                />
              )}
            </Field>
            {manyBranches(data) && (
              <Field label="Chi nhánh">
                {(id) => (
                  <BranchPicker
                    id={id}
                    value={form.branchId}
                    onChange={(branchId) => branchId !== null && set({ branchId })}
                  />
                )}
              </Field>
            )}
            <Field
              label="Trạng thái"
              className="col-span-2"
              hint={
                canFinish
                  ? undefined
                  : "Hoàn thành thì đổi ở chi tiết đơn, để đính ảnh thanh toán."
              }
            >
              {(id) => (
                <StagePicker
                  id={id}
                  value={form.stage}
                  onChange={(stage) => set({ stage })}
                  hideDone={!canFinish}
                />
              )}
            </Field>
            {!ownOnly && (
              <Field label="Người phụ trách" className="col-span-2">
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
        </Panel>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 py-3">
        <p>
          {total !== null ? (
            <>
              <span className="block">
                Tổng tiền <b className="text-base text-primary">{money(total)}</b>
              </span>
              {form.deposit > 0 && (
                <span className="block">
                  {total < form.deposit ? "Cọc dư" : "Còn phải thu"}{" "}
                  <b className={total <= form.deposit ? "text-success" : "text-destructive"}>
                    {money(Math.abs(total - form.deposit))}
                  </b>
                </span>
              )}
            </>
          ) : (
            filled.lines.length > 0 && (
              <span className="text-muted-foreground">Tổng tiền tính khi hàng về</span>
            )
          )}
        </p>
        <Button type="submit" className="h-11 px-4 sm:h-10">
          {order ? "Lưu thay đổi" : "Lưu đơn"}
        </Button>
      </div>
    </form>
  );
}
