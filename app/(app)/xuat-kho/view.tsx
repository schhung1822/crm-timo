"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import {
  Empty,
  Field,
  goldButton,
  MoneyInput,
  PageTitle,
  Picker,
  SearchInput,
  Swatch,
  TextInput,
} from "@/components/app/bits";
import { useOwnDebts, useReadOnly } from "@/components/app/access";
import { CustomerFormDialog } from "@/components/app/customer-form";
import { DocumentDialog, type DocRef } from "@/components/app/documents";
import { KgEntry, type KgDraft } from "@/components/app/kg-entry";
import { useWarehouseChoice, WarehousePicker } from "@/components/app/places";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildSlip, createSlip, type SlipInput } from "@/lib/actions";
import { colorText, slipLineColor } from "@/lib/fabrics";
import { kg, kgNum, matches, money, sumKg, today } from "@/lib/format";
import { createOrderSlip, heldRolls, orderWarehouse, slipDraftOf } from "@/lib/orders";
import { inWarehouse, manyWarehouses, warehouseName, warehouseSpread } from "@/lib/places";
import {
  balanceOf,
  canTake,
  lastPrice,
  lineKg,
  lineNet,
  lineTotal,
  returnedRolls,
  returnTag,
  stockOf,
} from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Data, SlipLine } from "@/lib/types";

type StockLine = {
  key: number;
  type: "stock";
  productId: number;
  color: string;
  picked: number[];
  price: number;
  core: number;
};
type DirectLine = {
  key: number;
  type: "direct";
  label: string;
  color: string;
  weights: KgDraft;
  price: number;
  core: number;
};
type Line = StockLine | DirectLine;

let lastKey = 0;

function toSlipLine(
  d: Data,
  line: Line,
  orderId: number | null,
  warehouseId: number | null,
): SlipLine {
  if (line.type === "direct")
    return {
      productId: null,
      label: line.label.trim(),
      color: line.color.trim(),
      price: line.price,
      core: line.core,
      rolls: line.weights.kgs.map((v) => ({ rollId: null, kg: v })),
    };
  const p = d.products.find((x) => x.id === line.productId);
  return {
    productId: line.productId,
    // Mã chưa có tên vải trong Bảng thông tin vải thì phiếu chỉ ghi mã.
    label: p ? [p.code, p.fabric].filter(Boolean).join(" ") : "Mã hàng đã xoá",
    color: line.color,
    price: line.price,
    core: line.core,
    rolls: line.picked.flatMap((id) => {
      const roll = d.rolls.find(
        (r) => r.id === id && canTake(r, orderId) && inWarehouse(d, r, warehouseId),
      );
      return roll ? [{ rollId: id, kg: roll.kg }] : [];
    }),
  };
}

export function SlipView() {
  const data = useData();
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [day, setDay] = useState(today);
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [doc, setDoc] = useState<DocRef | null>(null);
  const [linked, setLinked] = useState<number | null>(null);
  const router = useRouter();
  // Kho xuất: mỗi phiếu chỉ lấy cây của một kho. Điền sẵn kho dùng lần trước trên máy này.
  const [warehouseId, chooseWarehouse] = useWarehouseChoice();
  const byWarehouse = manyWarehouses(data);
  /** Đổi kho thì các cây đã chọn ở kho cũ không còn hợp lệ: giữ các dòng, bỏ phần cây đã chọn. */
  const setWarehouse = (id: number) => {
    if (id === warehouseId) return;
    chooseWarehouse(id);
    setLines((all) => all.map((l) => (l.type === "stock" ? { ...l, picked: [] } : l)));
  };

  // Mở từ nút "Xuất cho khách" của một đơn đặt hàng: điền sẵn khách và hàng của đơn.
  const asked = useSearchParams().get("don");
  const [applied, setApplied] = useState<string | null>(null);
  if (asked !== applied) {
    setApplied(asked);
    const from = data.orders.find((o) => o.id === Number(asked));
    if (from) {
      // Xuất từ kho đang giữ hàng của đơn; đơn chưa giữ cây nào thì kho của chi nhánh nhận đơn.
      const source = orderWarehouse(data, from);
      if (source !== null) chooseWarehouse(source);
      setLinked(from.id);
      setCustomerId(from.customerId);
      setLines(
        slipDraftOf(data, from, source).map((x, i) => ({
          ...x,
          key: -1 - i,
          type: "stock",
          core: data.settings.core,
        })),
      );
    }
  }
  const order = data.orders.find((o) => o.id === linked);
  const orderId = order?.id ?? null;
  // Phiếu đang soạn được giữ khi chuyển trang, còn các hộp thoại thì đóng lại.
  useLayoutEffect(
    () => () => {
      setPicking(false);
      setAdding(false);
      setDoc(null);
    },
    [],
  );

  const customer = data.customers.find((c) => c.id === customerId);
  const balance = customer ? balanceOf(data, customer) : 0;
  const own = useOwnDebts();
  const seesOwed = !!customer && (!own || own.has(customer.id));
  const slipLines = lines.map((l) => toSlipLine(data, l, orderId, warehouseId));
  // Cây đang giữ cho đơn mà nằm ở kho khác: phải lập phiếu riêng cho kho đó.
  const heldElsewhere = order
    ? heldRolls(data, order.id).filter((r) => !inWarehouse(data, r, warehouseId))
    : [];
  const total = slipLines.reduce((n, l) => n + lineTotal(l), 0);
  const rolls = slipLines.reduce((n, l) => n + l.rolls.length, 0);
  const gross = sumKg(slipLines.map(lineKg));
  const net = sumKg(slipLines.map(lineNet));

  const patch = (key: number, next: Partial<StockLine> | Partial<DirectLine>) =>
    setLines((all) => all.map((l) => (l.key === key ? ({ ...l, ...next } as Line) : l)));

  const input = (): SlipInput => {
    if (lines.some((l) => l.type === "direct" && l.weights.pending.trim()))
      throw new Error("Còn số ký chưa đọc được, hãy sửa hoặc xoá đi.");
    return { customerId, date: day, lines: slipLines, orderId, warehouseId };
  };

  const preview = () => {
    const slip = attempt((d) => buildSlip(d, input()));
    if (slip) setDoc({ kind: "draft", slip });
  };

  const save = () => {
    const made = attempt((d) =>
      orderId === null
        ? { slip: createSlip(d, input()), done: false, awaiting: false, order: undefined }
        : createOrderSlip(d, orderId, input()),
    );
    if (!made) return;
    const { slip } = made;
    // Đơn tách có thể vừa gộp lại, nên lấy số của đơn sau khi lưu.
    const no = made.order?.no;
    toast(
      made.done
        ? `Đã tạo phiếu ${slip.no}. Đơn ${no} chuyển sang Hoàn thành.`
        : made.awaiting
          ? `Đã tạo phiếu ${slip.no}. Đơn ${no} chờ khách thanh toán: khách trả tiền thì chuyển đơn sang Hoàn thành kèm ảnh xác minh thanh toán.`
          : `Đã tạo phiếu ${slip.no}.`,
    );
    setLines([]);
    setCustomerId(null);
    setLinked(null);
    setDay(today());
    setDoc({ kind: "slip", id: slip.id });
    // Bỏ mã đơn khỏi địa chỉ để lần sau bấm lại nút của đơn vẫn điền sẵn.
    if (asked) router.replace("/xuat-kho");
  };

  const addDirect = () =>
    setLines((all) => [
      ...all,
      {
        key: ++lastKey,
        type: "direct",
        label: "",
        color: "",
        weights: { kgs: [], pending: "" },
        price: 0,
        core: data.settings.core,
      },
    ]);

  const addStock = (productId: number, color: string) => {
    setPicking(false);
    setLines((all) => [
      ...all,
      {
        key: ++lastKey,
        type: "stock",
        productId,
        color,
        picked: [],
        price: lastPrice(data, productId, customerId),
        core: data.settings.core,
      },
    ]);
  };

  // Chỉ được xem: khoá cả form, khung ứng dụng đã báo lý do.
  const readOnly = useReadOnly();
  return (
    <>
      <PageTitle title="Xuất kho" />
      <fieldset disabled={readOnly} className="contents">
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="flex min-w-0 flex-col gap-4">
            {order && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-gold bg-gold/15 py-2 pr-2 pl-4">
                <p>
                  Xuất cho đơn <b>{order.no}</b> của {order.customer}.
                  {order.deposit > 0 &&
                    ` Tiền cọc ${money(order.deposit)} đã nằm trong công nợ của khách.`}
                </p>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label="Bỏ gắn với đơn đặt hàng"
                  onClick={() => setLinked(null)}
                >
                  <XIcon />
                </Button>
              </div>
            )}
            {heldElsewhere.length > 0 && (
              <p role="note" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
                Đơn {order?.no} còn hàng đang giữ ở kho khác: {warehouseSpread(data, heldElsewhere)}.
                Mỗi phiếu chỉ xuất từ một kho, nên xuất xong phiếu này hãy lập thêm phiếu cho kho
                đó.
              </p>
            )}
            <div
              className={cn(
                "grid gap-4",
                byWarehouse
                  ? "sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_14rem_11rem]"
                  : "sm:grid-cols-[minmax(0,1fr)_11rem]",
              )}
            >
              <Field
                className={cn(byWarehouse && "sm:col-span-2 xl:col-span-1")}
                label="Khách hàng"
                hint={
                  seesOwed &&
                  (balance < 0 ? `Trả trước ${money(-balance)}` : `Đang nợ ${money(balance)}`)
                }
              >
                {(id) => (
                  <div className="flex gap-2">
                    <Picker
                      id={id}
                      value={customerId}
                      placeholder="Chọn khách"
                      onChange={(id) => {
                        setCustomerId(id);
                        // Đổi sang khách khác thì phiếu không còn là của đơn đó nữa.
                        if (order && id !== order.customerId) setLinked(null);
                      }}
                      className="min-w-0 flex-1"
                      options={[...data.customers]
                        .sort((a, b) => a.name.localeCompare(b.name, "vi"))
                        .map((c) => ({ value: c.id, label: c.name }))}
                    />
                    <Button
                      variant="outline"
                      className="h-10 bg-card"
                      onClick={() => setAdding(true)}
                    >
                      Khách mới
                    </Button>
                  </div>
                )}
              </Field>
              {byWarehouse && (
                <Field label="Xuất từ kho">
                  {(id) => (
                    <WarehousePicker
                      id={id}
                      value={warehouseId}
                      onChange={(next) => next !== null && setWarehouse(next)}
                    />
                  )}
                </Field>
              )}
              <Field label="Ngày xuất">
                {(id) => (
                  <TextInput
                    id={id}
                    type="date"
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  />
                )}
              </Field>
            </div>

            {lines.length === 0 && (
              <Empty>
                Phiếu chưa có hàng. Chọn cây trong {byWarehouse ? warehouseName(data, warehouseId) : "kho"},
                hoặc ghi hàng giao thẳng từ xưởng.
              </Empty>
            )}
            <div className="grid items-start gap-4 2xl:grid-cols-2">
              {lines.map((line, i) => (
                <LineCard
                  key={line.key}
                  line={line}
                  slipLine={slipLines[i]}
                  orderId={orderId}
                  warehouseId={warehouseId}
                  onChange={(next) => patch(line.key, next)}
                  onRemove={() => setLines((all) => all.filter((l) => l.key !== line.key))}
                />
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-10 bg-card" onClick={() => setPicking(true)}>
                <PlusIcon />
                {byWarehouse ? `Hàng trong ${warehouseName(data, warehouseId)}` : "Hàng trong kho"}
              </Button>
              <Button variant="ghost" className="h-10" onClick={addDirect}>
                <PlusIcon />
                Hàng giao thẳng
              </Button>
            </div>
          </div>

          <Card className="lg:sticky lg:top-8">
            <CardContent className="flex flex-col gap-4">
              <dl className="grid grid-cols-[1fr_auto] items-baseline gap-y-1.5 [&_dd]:text-right [&_dt]:text-muted-foreground">
                {byWarehouse && lines.some((l) => l.type === "stock") && (
                  <>
                    <dt>Kho xuất</dt>
                    <dd>{warehouseName(data, warehouseId)}</dd>
                  </>
                )}
                <dt>Mặt hàng</dt>
                <dd>{lines.length}</dd>
                <dt>Số cây</dt>
                <dd>{rolls}</dd>
                <dt>Tổng ký cân</dt>
                <dd>{kg(gross)}</dd>
                {net !== gross && (
                  <>
                    <dt>Trừ lõi</dt>
                    <dd>{kg(sumKg([gross, -net]))}</dd>
                    <dt>Ký tính tiền</dt>
                    <dd>{kg(net)}</dd>
                  </>
                )}
                <dt>Tiền hàng</dt>
                <dd className="text-xl font-semibold">{money(total)}</dd>
                {seesOwed && (
                  <>
                    <dt>Nợ sau phiếu này</dt>
                    <dd>{money(balance + total)}</dd>
                  </>
                )}
              </dl>
              <div className="flex flex-col gap-2">
                <Button className={cn(goldButton, "h-11")} onClick={save}>
                  Tạo phiếu xuất
                </Button>
                <Button variant="outline" className="h-10" onClick={preview}>
                  Xem bản in
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </fieldset>

      <StockPicker
        open={picking}
        onOpenChange={setPicking}
        taken={lines.flatMap((l) => (l.type === "stock" ? [`${l.productId}|${l.color}`] : []))}
        orderId={orderId}
        warehouseId={warehouseId}
        onPick={addStock}
      />
      <CustomerFormDialog open={adding} onOpenChange={setAdding} onSaved={setCustomerId} />
      <DocumentDialog doc={doc} onClose={() => setDoc(null)} />
    </>
  );
}

function LineCard({
  line,
  slipLine,
  orderId,
  warehouseId,
  onChange,
  onRemove,
}: {
  line: Line;
  slipLine: SlipLine;
  orderId: number | null;
  warehouseId: number | null;
  onChange: (next: Partial<StockLine> | Partial<DirectLine>) => void;
  onRemove: () => void;
}) {
  const data = useData();
  const gross = lineKg(slipLine);
  const net = lineNet(slipLine);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {line.type === "stock" ? slipLine.label : "Hàng giao thẳng"}
            </h2>
            <p className="text-muted-foreground">
              {line.type === "stock" ? slipLineColor(data, slipLine) : "Vẫn tính công nợ, không trừ tồn kho"}
            </p>
          </div>
          <Button variant="ghost" size="icon-lg" aria-label="Bỏ dòng này" onClick={onRemove}>
            <Trash2Icon />
          </Button>
        </div>

        {line.type === "stock" ? (
          <RollPicker
            line={line}
            orderId={orderId}
            warehouseId={warehouseId}
            onChange={(picked) => onChange({ picked })}
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tên hàng">
                {(id) => (
                  <TextInput
                    id={id}
                    value={line.label}
                    onChange={(e) => onChange({ label: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Màu">
                {(id) => (
                  <TextInput
                    id={id}
                    value={line.color}
                    onChange={(e) => onChange({ color: e.target.value })}
                  />
                )}
              </Field>
            </div>
            <KgEntry value={line.weights} onChange={(weights) => onChange({ weights })} />
          </>
        )}

        <CoreChoice value={line.core} onChange={(core) => onChange({ core })} />

        <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
          <Field label="Đơn giá (đ/kg)" className="w-36">
            {(id) => (
              <MoneyInput id={id} value={line.price} onChange={(price) => onChange({ price })} />
            )}
          </Field>
          <p className="text-right">
            <span className="block text-muted-foreground">
              {slipLine.rolls.length} cây, cân {kg(gross)}
            </span>
            {net !== gross && (
              <span className="block text-muted-foreground">
                trừ lõi {kg(sumKg([gross, -net]))}, tính tiền {kg(net)}
              </span>
            )}
            <span className="text-base font-semibold">{money(lineTotal(slipLine))}</span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

const CORES = [
  { value: 0, label: "Không trừ" },
  { value: 0.5, label: "0,5 kg" },
  { value: 1, label: "1 kg" },
];

/** Số ký lõi trừ ở mỗi cây: bấm mức có sẵn hoặc gõ số khác. */
function CoreChoice({ value, onChange }: { value: number; onChange: (core: number) => void }) {
  const [other, setOther] = useState(() => !CORES.some((c) => c.value === value));
  const [text, setText] = useState(() => (other ? String(value).replace(".", ",") : ""));
  const pill =
    "h-9 rounded-md border px-3 font-medium outline-none transition-colors hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
  const on = "border-primary bg-primary text-primary-foreground";
  return (
    <div role="group" aria-label="Trừ lõi mỗi cây" className="flex flex-col gap-2">
      <p className="font-medium">Trừ lõi mỗi cây</p>
      <div className="flex flex-wrap items-center gap-2">
        {CORES.map((c) => {
          const active = !other && value === c.value;
          return (
            <button
              key={c.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setOther(false);
                onChange(c.value);
              }}
              className={cn(pill, active && on)}
            >
              {c.label}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={other}
          onClick={() => {
            setOther(true);
            setText(value ? String(value).replace(".", ",") : "");
          }}
          className={cn(pill, other && on)}
        >
          Số khác
        </button>
        {other && (
          <label className="flex items-center gap-2">
            <TextInput
              aria-label="Số ký lõi khác"
              inputMode="decimal"
              placeholder="0,7"
              className="h-9 w-20 text-right"
              value={text}
              onChange={(e) => {
                const typed = e.target.value.replace(/[^\d.,]/g, "");
                const n = Number(typed.replace(",", "."));
                setText(typed);
                onChange(Number.isFinite(n) ? n : 0);
              }}
            />
            kg
          </label>
        )}
      </div>
    </div>
  );
}

function RollPicker({
  line,
  orderId,
  warehouseId,
  onChange,
}: {
  line: StockLine;
  orderId: number | null;
  warehouseId: number | null;
  onChange: (ids: number[]) => void;
}) {
  const data = useData();
  const everywhere = data.rolls.filter(
    (r) => r.productId === line.productId && r.color === line.color && r.slipId === null,
  );
  // Chỉ cây của kho xuất mới lấy được vào phiếu.
  const inStock = everywhere.filter((r) => inWarehouse(data, r, warehouseId));
  const rolls = inStock.filter((r) => canTake(r, orderId));
  const held = inStock.length - rolls.length;
  // Hàng khách trả vẫn xuất được, nhưng phải thấy để khỏi giao nhầm cây lỗi cho khách khác.
  const returned = returnedRolls(data);
  const picked = rolls.filter((r) => line.picked.includes(r.id)).map((r) => r.id);
  const all = picked.length === rolls.length;
  // Kho khác còn màu này: nhắc để đổi kho xuất hoặc chuyển kho, thay vì tưởng đã hết hàng.
  const elsewhere = warehouseSpread(
    data,
    everywhere.filter((r) => !inWarehouse(data, r, warehouseId) && canTake(r, orderId)),
  );
  if (!rolls.length)
    return (
      <p className="text-destructive">
        {held
          ? `${held} cây còn lại đang giữ cho đơn đặt hàng khác. Hãy bỏ dòng này.`
          : elsewhere
            ? `${warehouseName(data, warehouseId)} không còn màu này. Kho khác còn: ${elsewhere}. Hãy bỏ dòng này, hoặc đổi kho xuất của phiếu.`
            : "Màu này vừa hết trong kho. Hãy bỏ dòng này."}
      </p>
    );

  return (
    <div role="group" aria-label="Chọn cây giao cho khách">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-medium">
          Chọn cây{" "}
          <span className="font-normal text-muted-foreground">
            ({picked.length}/{rolls.length})
          </span>
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange(all ? [] : rolls.map((r) => r.id))}
        >
          {all ? "Bỏ chọn" : "Chọn hết"}
        </Button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
        {rolls.map((r) => {
          const on = picked.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])}
              className={cn(
                "rounded-md border px-2.5 py-1.5 text-left outline-none transition-colors hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                returned.has(r.id) && "border-warning/40 bg-warning-soft",
                on && "border-primary bg-primary text-primary-foreground",
              )}
            >
              <span className="block text-base font-semibold">{kgNum(r.kg)}</span>
              <span className={cn("block truncate text-xs", !on && "text-muted-foreground")}>
                {r.orderId !== null
                  ? "Giữ cho đơn"
                  : returned.has(r.id)
                    ? returnTag(returned.get(r.id)!)
                    : r.lot
                      ? `Mẻ ${r.lot}`
                      : "kg"}
              </span>
            </button>
          );
        })}
      </div>
      {held > 0 && (
        <p className="mt-2 text-muted-foreground">
          Không tính {held} cây đang giữ cho đơn đặt hàng khác.
        </p>
      )}
      {elsewhere && <p className="mt-2 text-muted-foreground">Kho khác còn: {elsewhere}.</p>}
    </div>
  );
}

function StockPicker({
  open,
  onOpenChange,
  taken,
  orderId,
  warehouseId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taken: string[];
  orderId: number | null;
  /** Kho xuất của phiếu: chỉ hiện hàng đang có ở kho này */
  warehouseId: number | null;
  onPick: (productId: number, color: string) => void;
}) {
  const data = useData();
  const [query, setQuery] = useState("");
  const options = data.products
    .flatMap((p) =>
      stockOf(data, p, warehouseId).colors.map((c) => {
        const rolls = c.rolls.filter((r) => canTake(r, orderId));
        return {
          ...c,
          rolls,
          kg: sumKg(rolls.map((r) => r.kg)),
          product: p,
          text: colorText(data, p, c.name),
        };
      }),
    )
    .filter(
      (o) =>
        o.rolls.length > 0 &&
        !taken.includes(`${o.product.id}|${o.name}`) &&
        matches(query, o.product.code, o.product.fabric, o.text),
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        setQuery("");
      }}
    >
      <DialogContent
        className="h-[min(40rem,calc(100dvh-2rem))] sm:max-w-md"
        bodyClassName="flex-1 grid-rows-[auto_auto_minmax(0,1fr)]"
      >
        <DialogHeader>
          <DialogTitle>
            {manyWarehouses(data)
              ? `Chọn hàng trong ${warehouseName(data, warehouseId)}`
              : "Chọn hàng trong kho"}
          </DialogTitle>
        </DialogHeader>
        <SearchInput label="Tìm mã, tên vải, màu" value={query} onChange={setQuery} />
        <ul className="-mx-2 overflow-y-auto">
          {options.map((o) => (
            <li key={`${o.product.id}|${o.name}`}>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  onPick(o.product.id, o.name);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left outline-none hover:bg-muted focus-visible:bg-muted"
              >
                <Swatch hex={o.hex} className="size-8 rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.text}</span>
                  <span className="block truncate text-muted-foreground">
                    {o.product.code} {o.product.fabric}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block">{o.rolls.length} cây</span>
                  <span className="block text-muted-foreground">{kg(o.kg)}</span>
                </span>
              </button>
            </li>
          ))}
          {options.length === 0 && (
            <li className="px-2 py-8 text-center text-muted-foreground">
              {manyWarehouses(data)
                ? `${warehouseName(data, warehouseId)} không còn màu nào khớp. Hàng ở kho khác thì đổi kho xuất của phiếu.`
                : "Không còn màu nào khớp."}
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
