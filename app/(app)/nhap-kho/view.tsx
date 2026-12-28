"use client";

import { useReadOnly } from "@/components/app/access";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Field, goldButton, MoneyInput, PageTitle, Picker, TextInput } from "@/components/app/bits";
import { useCanEdit, useSeesCost } from "@/components/app/access";
import { ColorEditDialog, type ColorEditTarget } from "@/components/app/color-edit";
import { ColorLabel, ColorPicker } from "@/components/app/color-picker";
import { KgEntry, type KgDraft } from "@/components/app/kg-entry";
import { useWarehouseChoice, WarehousePicker } from "@/components/app/places";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { importRolls } from "@/lib/actions";
import { date, kg, sumKg, today } from "@/lib/format";
import { findColor } from "@/lib/colors";
import { colorCodeOn } from "@/lib/fabrics";
import { manyWarehouses, warehouseName } from "@/lib/places";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";

type Line = {
  key: number;
  color: string;
  hex: string;
  lot: string;
  cost: number;
  weights: KgDraft;
};

let lastKey = 0;
let editKey = 0;
const newLine = (): Line => ({
  key: ++lastKey,
  color: "",
  hex: "#8c9490",
  lot: "",
  cost: 0,
  weights: { kgs: [], pending: "" },
});

/** Mã kèm tên vải trong Bảng thông tin vải; mã chưa có tên thì chỉ hiện mã. */
const fabricLabel = (p: { code: string; fabric: string }) =>
  [p.code, p.fabric].filter(Boolean).join(" ");

export function ImportView() {
  const data = useData();
  const [mode, setMode] = useState<"old" | "new">(data.products.length ? "old" : "new");
  const [productId, setProductId] = useState<number | null>(null);
  // Mã chưa có trong Bảng thông tin vải: chỉ cần mã, tên vải và khổ bổ sung sau ở bảng.
  const [code, setCode] = useState("");
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>(() => [newLine()]);
  // Kho nhận hàng: nhớ theo máy, vì máy đặt ở kho nào thì hầu như chỉ nhập kho đó.
  const [warehouseId, setWarehouseId] = useWarehouseChoice();
  const byWarehouse = manyWarehouses(data);
  const canEditColors = useCanEdit()("colors");
  const seesCost = useSeesCost();
  const [editing, setEditing] = useState<(ColorEditTarget & { line: number }) | null>(null);

  // Mở từ nút "Nhập thêm mã này": chọn sẵn mã, kể cả khi trang đang được giữ lại.
  const asked = useSearchParams().get("ma");
  const [applied, setApplied] = useState<string | null>(null);
  if (asked !== applied) {
    setApplied(asked);
    if (data.products.some((p) => p.id === Number(asked))) {
      setMode("old");
      setProductId(Number(asked));
    }
  }

  const productName = (id: number) => {
    const p = data.products.find((x) => x.id === id);
    return p && fabricLabel(p);
  };
  /** Mã vải đang nhập, để màu hiện và tìm theo mã trên thẻ của vải đó. */
  const product = mode === "old" ? data.products.find((p) => p.id === productId) : undefined;
  const kgs = lines.flatMap((l) => l.weights.kgs);

  const patch = (key: number, next: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...next } : l)));

  const save = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const doc = attempt((d) => {
      if (lines.some((l) => l.weights.pending.trim()))
        throw new Error("Còn số ký chưa đọc được, hãy sửa hoặc xoá đi.");
      return importRolls(d, {
        product: mode === "old" ? { id: productId ?? -1 } : { code },
        date: day,
        note,
        warehouseId,
        lines: lines.map((l) => ({
          color: l.color,
          hex: l.hex,
          lot: l.lot,
          cost: l.cost,
          kgs: l.weights.kgs,
        })),
      });
    });
    if (!doc) return;
    const into = byWarehouse ? ` vào ${warehouseName(data, doc.warehouseId)}` : "";
    toast(`Đã nhập ${doc.rolls} cây, ${kg(doc.kg)}${into} (${doc.no}).`);
    setLines([newLine()]);
    setNote("");
    setCode("");
    setMode("old");
    setProductId(doc.productId);
  };

  // Chỉ được xem: khoá cả form, khung ứng dụng đã báo lý do.
  const readOnly = useReadOnly();
  return (
    <>
      <PageTitle title="Nhập kho" />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <form className="flex min-w-0 flex-col gap-4" onSubmit={save}>
          <fieldset disabled={readOnly} className="contents">
            <Card>
              <CardContent className="flex flex-col gap-4">
                {byWarehouse && (
                  <Field
                    label="Nhập vào kho"
                    hint="Các cây của lần nhập này nằm ở kho đã chọn. Máy này nhớ kho chọn lần trước."
                  >
                    {(id) => (
                      <WarehousePicker
                        id={id}
                        value={warehouseId}
                        onChange={(next) => next !== null && setWarehouseId(next)}
                        className="sm:max-w-xs"
                      />
                    )}
                  </Field>
                )}
                <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
                  <TabsList className="mb-2 group-data-horizontal/tabs:h-10">
                    <TabsTrigger value="old" className="px-4">
                      Mã có sẵn
                    </TabsTrigger>
                    <TabsTrigger value="new" className="px-4">
                      Mã mới
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="old">
                    <Field label="Mã hàng">
                      {(id) => (
                        <Picker
                          id={id}
                          value={productId}
                          placeholder={data.products.length ? "Chọn mã hàng" : "Chưa có mã nào"}
                          onChange={setProductId}
                          options={data.products.map((p) => ({
                            value: p.id,
                            label: fabricLabel(p),
                          }))}
                        />
                      )}
                    </Field>
                  </TabsContent>
                  <TabsContent value="new">
                    <Field
                      label="Mã hàng"
                      hint="Chỉ cần mã. Nhập xong mã được thêm vào Bảng thông tin vải; tên vải, khổ và giá bán bổ sung sau ở đó."
                    >
                      {(id) => (
                        <TextInput
                          id={id}
                          className="sm:max-w-xs"
                          placeholder="CT-210"
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                        />
                      )}
                    </Field>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>

            <div className="grid items-start gap-4 2xl:grid-cols-2">
              {lines.map((l) => (
                <Card key={l.key}>
                  <CardContent className="flex flex-col gap-4">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_17rem_auto]">
                      <Field label="Màu">
                        {(id) => {
                          const chosen = findColor(data, l.color);
                          return chosen ? (
                            <div className="flex h-10 items-center justify-between gap-2 rounded-lg border bg-card px-2.5">
                              <ColorLabel color={chosen} code={colorCodeOn(data, product, chosen.name)} />
                              <button
                                type="button"
                                className="shrink-0 text-sm font-medium text-primary"
                                onClick={() => patch(l.key, { color: "" })}
                              >
                                Đổi màu
                              </button>
                            </div>
                          ) : (
                            <ColorPicker
                              id={id}
                              product={product}
                              skip={lines.map((x) => x.color)}
                              onPick={(c) => patch(l.key, { color: c.name, hex: c.hex })}
                              onCreate={
                                canEditColors
                                  ? (name) =>
                                      setEditing({
                                        key: ++editKey,
                                        id: null,
                                        name,
                                        line: l.key,
                                      })
                                  : undefined
                              }
                            />
                          );
                        }}
                      </Field>
                      <div className={cn("grid gap-3 max-sm:order-last max-sm:col-span-2", seesCost && "grid-cols-2")}>
                        <Field label="Mẻ nhuộm">
                          {(id) => (
                            <TextInput
                              id={id}
                              value={l.lot}
                              onChange={(e) => patch(l.key, { lot: e.target.value })}
                            />
                          )}
                        </Field>
                        {seesCost && (
                          <Field label="Giá nhập (đ/kg)">
                            {(id) => (
                              <MoneyInput
                                id={id}
                                value={l.cost}
                                onChange={(cost) => patch(l.key, { cost })}
                              />
                            )}
                          </Field>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-lg"
                        aria-label="Bỏ màu này"
                        disabled={lines.length === 1}
                        onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                    <KgEntry value={l.weights} onChange={(weights) => patch(l.key, { weights })} />
                  </CardContent>
                </Card>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-10 self-start bg-card"
              onClick={() => setLines((all) => [...all, newLine()])}
            >
              <PlusIcon />
              Thêm màu
            </Button>

            <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
              <Field label="Ngày nhập">
                {(id) => (
                  <TextInput
                    id={id}
                    type="date"
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Ghi chú">
                {(id) => (
                  <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />
                )}
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Button type="submit" className={cn(goldButton, "h-11 px-5")}>
                Lưu nhập kho
              </Button>
              <p className="text-sm text-muted-foreground">
                {kgs.length} cây, {kg(sumKg(kgs))}
                {byWarehouse && `, vào ${warehouseName(data, warehouseId)}`}
              </p>
            </div>
          </fieldset>
        </form>

        <Card>
          <CardHeader>
            <CardTitle>Nhập gần đây</CardTitle>
          </CardHeader>
          <CardContent>
            {data.imports.length === 0 ? (
              <p className="text-muted-foreground">Chưa có lần nhập nào.</p>
            ) : (
              <ul className="divide-y">
                {data.imports
                  .slice(-10)
                  .reverse()
                  .map((i) => (
                    <li key={i.id} className="flex justify-between gap-3 py-2.5">
                      <span>
                        <span className="font-medium">{productName(i.productId)}</span>
                        <span className="block text-muted-foreground">
                          {i.no}, {date(i.date)}
                          {byWarehouse && `, ${warehouseName(data, i.warehouseId)}`}
                        </span>
                        {i.note && <span className="block text-muted-foreground">{i.note}</span>}
                      </span>
                      <span className="text-right">
                        {i.rolls} cây
                        <span className="block text-muted-foreground">{kg(i.kg)}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <ColorEditDialog
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={(c) => editing && patch(editing.line, { color: c.name, hex: c.hex })}
      />
    </>
  );
}
