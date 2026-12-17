"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { PlusIcon, Trash2Icon } from "lucide-react";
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
import { CustomerFormDialog } from "@/components/app/customer-form";
import { DocumentDialog, type DocRef } from "@/components/app/documents";
import { KgEntry, type KgDraft } from "@/components/app/kg-entry";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildSlip, createSlip, type SlipInput } from "@/lib/actions";
import { kg, kgNum, matches, money, sumKg, today } from "@/lib/format";
import { balanceOf, lastPrice, lineKg, lineTotal, stockOf } from "@/lib/queries";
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
};
type DirectLine = {
  key: number;
  type: "direct";
  label: string;
  color: string;
  weights: KgDraft;
  price: number;
};
type Line = StockLine | DirectLine;

let lastKey = 0;

function toSlipLine(d: Data, line: Line): SlipLine {
  if (line.type === "direct")
    return {
      productId: null,
      label: line.label.trim(),
      color: line.color.trim(),
      price: line.price,
      rolls: line.weights.kgs.map((v) => ({ rollId: null, kg: v })),
    };
  const p = d.products.find((x) => x.id === line.productId);
  return {
    productId: line.productId,
    label: p ? `${p.code} ${p.fabric}` : "Mã hàng đã xoá",
    color: line.color,
    price: line.price,
    rolls: line.picked.flatMap((id) => {
      const roll = d.rolls.find((r) => r.id === id && r.slipId === null);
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
  const slipLines = lines.map((l) => toSlipLine(data, l));
  const total = slipLines.reduce((n, l) => n + lineTotal(l), 0);
  const rolls = slipLines.reduce((n, l) => n + l.rolls.length, 0);

  const patch = (key: number, next: Partial<StockLine> | Partial<DirectLine>) =>
    setLines((all) => all.map((l) => (l.key === key ? ({ ...l, ...next } as Line) : l)));

  const input = (): SlipInput => {
    if (lines.some((l) => l.type === "direct" && l.weights.pending.trim()))
      throw new Error("Còn số ký chưa đọc được, hãy sửa hoặc xoá đi.");
    return { customerId, date: day, lines: slipLines };
  };

  const preview = () => {
    const slip = attempt((d) => buildSlip(d, input()));
    if (slip) setDoc({ kind: "draft", slip });
  };

  const save = () => {
    const slip = attempt((d) => createSlip(d, input()));
    if (!slip) return;
    toast(`Đã tạo phiếu ${slip.no}.`);
    setLines([]);
    setCustomerId(null);
    setDay(today());
    setDoc({ kind: "slip", id: slip.id });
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
      },
    ]);
  };

  return (
    <>
      <PageTitle title="Xuất kho" />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <Field
              label="Khách hàng"
              hint={
                customer &&
                (balance < 0 ? `Trả trước ${money(-balance)}` : `Đang nợ ${money(balance)}`)
              }
            >
              {(id) => (
                <div className="flex gap-2">
                  <Picker
                    id={id}
                    value={customerId}
                    placeholder="Chọn khách"
                    onChange={setCustomerId}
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
              Phiếu chưa có hàng. Chọn cây trong kho, hoặc ghi hàng giao thẳng từ xưởng.
            </Empty>
          )}
          <div className="grid items-start gap-4 2xl:grid-cols-2">
            {lines.map((line, i) => (
              <LineCard
                key={line.key}
                line={line}
                slipLine={slipLines[i]}
                onChange={(next) => patch(line.key, next)}
                onRemove={() => setLines((all) => all.filter((l) => l.key !== line.key))}
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10 bg-card" onClick={() => setPicking(true)}>
              <PlusIcon />
              Hàng trong kho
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
              <dt>Mặt hàng</dt>
              <dd>{lines.length}</dd>
              <dt>Số cây</dt>
              <dd>{rolls}</dd>
              <dt>Tổng ký</dt>
              <dd>{kg(sumKg(slipLines.map(lineKg)))}</dd>
              <dt>Tiền hàng</dt>
              <dd className="text-xl font-semibold">{money(total)}</dd>
              {customer && (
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

      <StockPicker
        open={picking}
        onOpenChange={setPicking}
        taken={lines.flatMap((l) => (l.type === "stock" ? [`${l.productId}|${l.color}`] : []))}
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
  onChange,
  onRemove,
}: {
  line: Line;
  slipLine: SlipLine;
  onChange: (next: Partial<StockLine> | Partial<DirectLine>) => void;
  onRemove: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {line.type === "stock" ? slipLine.label : "Hàng giao thẳng"}
            </h2>
            <p className="text-muted-foreground">
              {line.type === "stock" ? line.color : "Vẫn tính công nợ, không trừ tồn kho"}
            </p>
          </div>
          <Button variant="ghost" size="icon-lg" aria-label="Bỏ dòng này" onClick={onRemove}>
            <Trash2Icon />
          </Button>
        </div>

        {line.type === "stock" ? (
          <RollPicker line={line} onChange={(picked) => onChange({ picked })} />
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

        <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
          <Field label="Đơn giá (đ/kg)" className="w-36">
            {(id) => (
              <MoneyInput id={id} value={line.price} onChange={(price) => onChange({ price })} />
            )}
          </Field>
          <p className="text-right">
            <span className="block text-muted-foreground">
              {slipLine.rolls.length} cây, {kg(lineKg(slipLine))}
            </span>
            <span className="text-base font-semibold">{money(lineTotal(slipLine))}</span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function RollPicker({ line, onChange }: { line: StockLine; onChange: (ids: number[]) => void }) {
  const rolls = useData().rolls.filter(
    (r) => r.productId === line.productId && r.color === line.color && r.slipId === null,
  );
  const picked = rolls.filter((r) => line.picked.includes(r.id)).map((r) => r.id);
  const all = picked.length === rolls.length;
  if (!rolls.length)
    return <p className="text-destructive">Màu này vừa hết trong kho. Hãy bỏ dòng này.</p>;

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
                on && "border-primary bg-primary text-primary-foreground",
              )}
            >
              <span className="block text-base font-semibold">{kgNum(r.kg)}</span>
              <span className={cn("block truncate text-xs", !on && "text-muted-foreground")}>
                {r.lot ? `Mẻ ${r.lot}` : "kg"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StockPicker({
  open,
  onOpenChange,
  taken,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taken: string[];
  onPick: (productId: number, color: string) => void;
}) {
  const data = useData();
  const [query, setQuery] = useState("");
  const options = data.products
    .flatMap((p) => stockOf(data, p).colors.map((c) => ({ ...c, product: p })))
    .filter(
      (o) =>
        o.rolls.length > 0 &&
        !taken.includes(`${o.product.id}|${o.name}`) &&
        matches(query, o.product.code, o.product.fabric, o.name),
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
          <DialogTitle>Chọn hàng trong kho</DialogTitle>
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
                  <span className="block truncate font-medium">{o.name}</span>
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
            <li className="px-2 py-8 text-center text-muted-foreground">Không còn màu nào khớp.</li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
