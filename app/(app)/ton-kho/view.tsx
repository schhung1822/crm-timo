"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { PackagePlusIcon } from "lucide-react";
import {
  Confirm,
  DetailDialog,
  useLast,
  Empty,
  Field,
  Figures,
  goldButton,
  LevelBadge,
  PageTitle,
  SearchInput,
  Swatch,
  TextInput,
} from "@/components/app/bits";
import { useCanEdit, useHasEdit } from "@/components/app/access";
import { PhotoGallery } from "@/components/app/photo-gallery";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addProductPhotos, deleteRoll, removeProductPhoto, updateRoll } from "@/lib/actions";
import { date, kg, kgNum, matches, num, sumKg } from "@/lib/format";
import { levelOf, stockOf, type Level, type ProductStock } from "@/lib/queries";
import { attempt, useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Roll } from "@/lib/types";
import { ColorFilter, colorMatches, pickLabel, type ColorPick } from "./color-filter";

const FILTERS: { value: Level | "all"; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "ok", label: "Còn hàng" },
  { value: "low", label: "Sắp hết" },
  { value: "out", label: "Hết hàng" },
];

export function StockView() {
  const data = useData();
  const hasEdit = useHasEdit();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Level | "all">("all");
  const [color, setColor] = useState<ColorPick | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const shownId = useLast(openId);
  useLayoutEffect(() => () => setOpenId(null), []);

  const stocks = data.products.map((p) => stockOf(data, p));
  // Đang lọc màu: mỗi mã chỉ còn các màu khớp, số cây, số ký và mức còn hàng tính lại theo các màu đó.
  const views = color
    ? stocks.flatMap((s): ProductStock[] => {
        const colors = s.colors.filter((c) => colorMatches(color, c.name));
        if (!colors.length) return [];
        const rolls = colors.reduce((n, c) => n + c.rolls.length, 0);
        return [
          {
            ...s,
            colors,
            rolls,
            kg: sumKg(colors.map((c) => c.kg)),
            sold: colors.reduce((n, c) => n + c.sold, 0),
            level: levelOf(data, rolls),
          },
        ];
      })
    : stocks;
  const shown = views.filter(
    (s) =>
      (filter === "all" || s.level === filter) &&
      matches(
        query,
        s.product.code,
        s.product.fabric,
        ...s.product.colors.map((c) => c.name),
        ...s.colors.flatMap((c) => c.rolls.map((r) => r.lot)),
      ),
  );
  const detail = stocks.find((s) => s.product.id === shownId);

  return (
    <>
      <PageTitle title="Tồn kho">
        {hasEdit("import") && (
          <Link href="/nhap-kho" className={cn(buttonVariants(), goldButton, "h-10")}>
            <PackagePlusIcon />
            Nhập hàng
          </Link>
        )}
      </PageTitle>

      <Figures
        className="mb-5"
        items={[
          { label: "Cây trong kho", value: num(stocks.reduce((n, s) => n + s.rolls, 0)) },
          { label: "Tổng ký", value: kg(sumKg(stocks.map((s) => s.kg))) },
          { label: "Cây đã xuất", value: num(stocks.reduce((n, s) => n + s.sold, 0)) },
          {
            label: "Mã hàng",
            value: num(stocks.length),
            note: `${stocks.reduce((n, s) => n + s.colors.length, 0)} màu`,
          },
        ]}
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex gap-2 sm:gap-3 lg:min-w-0 lg:flex-1">
          <SearchInput
            label="Tìm mã, tên vải, màu, mẻ nhuộm"
            value={query}
            onChange={setQuery}
            className="min-w-0 flex-1 sm:max-w-xs"
          />
          <ColorFilter
            stocks={stocks}
            value={color}
            onChange={setColor}
            className="w-36 shrink-0 sm:w-60"
          />
        </div>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
          <TabsList className="w-full group-data-horizontal/tabs:h-10 lg:w-fit">
            {FILTERS.map((f) => (
              <TabsTrigger
                key={f.value}
                value={f.value}
                className="gap-1 px-1 text-xs sm:px-3 sm:text-sm"
              >
                {f.label}
                <span className="text-muted-foreground">
                  {f.value === "all"
                    ? views.length
                    : views.filter((s) => s.level === f.value).length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {color && (
        <p className="mb-3 text-muted-foreground">
          {pickLabel(color)}: {num(shown.length)} mã hàng, còn{" "}
          {num(shown.reduce((n, s) => n + s.rolls, 0))} cây, {kg(sumKg(shown.map((s) => s.kg)))}
        </p>
      )}
      {shown.length === 0 ? (
        <Empty>
          {stocks.length === 0
            ? "Kho đang trống. Vào Nhập kho để ghi lô vải đầu tiên."
            : color
              ? "Không có mã hàng nào khớp. Thử bỏ lọc màu, chọn Tất cả hoặc từ khoá ngắn hơn."
              : "Không có mã hàng nào khớp. Thử từ khoá ngắn hơn hoặc chọn Tất cả."}
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          <li
            aria-hidden
            className={cn(
              columns,
              "hidden bg-secondary py-2.5 text-sm font-medium text-secondary-foreground lg:grid",
            )}
          >
            <span>Mã hàng</span>
            <span>Khổ</span>
            <span>Màu và số cây còn</span>
            <span className="text-right">Đã xuất</span>
            <span className="text-right">Còn trong kho</span>
          </li>
          {shown.map((s) => (
            <li key={s.product.id}>
              <StockRow stock={s} onOpen={() => setOpenId(s.product.id)} />
            </li>
          ))}
        </ul>
      )}

      <DetailDialog open={openId !== null} onClose={() => setOpenId(null)} className="sm:max-w-4xl">
        {detail && <ProductDetail key={detail.product.id} stock={detail} color={color} />}
      </DetailDialog>
    </>
  );
}

const columns =
  "grid items-center gap-x-6 gap-y-3 px-4 lg:grid-cols-[17rem_6rem_minmax(0,1fr)_6rem_9rem]";

function StockRow({ stock, onOpen }: { stock: ProductStock; onOpen: () => void }) {
  const { product, colors, rolls, sold, level } = stock;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        columns,
        "w-full grid-cols-[1fr_auto] py-4 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted",
      )}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{product.code}</span>
          {level !== "ok" && <LevelBadge level={level} />}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {product.fabric || "Chưa có tên vải"}
          {product.width && <span className="lg:hidden">, khổ {product.width}</span>}
        </span>
      </span>
      <span className="hidden text-sm lg:block">{product.width}</span>
      <span className="text-right lg:order-last">
        <span className="block font-semibold">{kg(stock.kg)}</span>
        <span className="block text-sm text-muted-foreground">
          {rolls} cây<span className="lg:hidden">, đã xuất {sold}</span>
        </span>
      </span>
      <span className="hidden text-right text-sm lg:order-3 lg:block">{sold} cây</span>
      <span className="col-span-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm lg:col-span-1">
        {colors.map((c) => (
          <span
            key={c.name}
            className={cn(
              "flex items-center gap-1.5",
              c.rolls.length === 0 && "text-muted-foreground",
            )}
          >
            <Swatch hex={c.hex} />
            {c.name}
            <span className="font-medium">{c.rolls.length}</span>
          </span>
        ))}
      </span>
    </button>
  );
}

function ProductDetail({ stock, color }: { stock: ProductStock; color: ColorPick | null }) {
  const [roll, setRoll] = useState<Roll | null>(null);
  const shownRoll = useLast(roll);
  const data = useData();
  const edit = useCanEdit()("stock");
  const hasEdit = useHasEdit();
  const { product } = stock;
  // Đang lọc màu thì các màu khớp lên đầu, màu khác vẫn ở dưới để xem cả mã.
  const colors = color
    ? [
        ...stock.colors.filter((c) => colorMatches(color, c.name)),
        ...stock.colors.filter((c) => !colorMatches(color, c.name)),
      ]
    : stock.colors;
  return (
    <>
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">
          {product.code} {product.fabric}
        </DialogTitle>
        <DialogDescription>
          {product.width && `Khổ ${product.width}, `}
          {stock.colors.length} màu
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto">
        <div className="flex flex-col gap-4 px-4 pt-4">
          <Figures
            className="grid-cols-3 sm:grid-cols-3"
            items={[
              { label: "Cây còn", value: num(stock.rolls) },
              { label: "Ký còn", value: kg(stock.kg) },
              { label: "Cây đã xuất", value: num(stock.sold) },
            ]}
          />
          <section>
            <h3 className="mb-2 font-medium">Ảnh chi tiết</h3>
            <PhotoGallery
              className="sm:grid-cols-6 md:grid-cols-8"
              title={`${product.code} ${product.fabric}`}
              photos={product.photos}
              onAdd={edit ? (d, ids) => addProductPhotos(d, product.id, ids) : undefined}
              onRemove={edit ? (d, id) => removeProductPhoto(d, product.id, id) : undefined}
            />
          </section>
          {hasEdit("import") && (
            <Link
              href={`/nhap-kho?ma=${product.id}`}
              className={cn(buttonVariants(), goldButton, "h-10 self-start")}
            >
              <PackagePlusIcon />
              Nhập thêm mã này
            </Link>
          )}
          <p className="text-muted-foreground">
            {edit && "Bấm vào một cây để sửa số ký sau khi cân lại, hoặc xoá cây nhập nhầm. "}
            Cây viền vàng đang giữ cho một đơn đặt hàng.
          </p>
        </div>
        <div className="flex flex-col divide-y px-4 pb-6">
          {colors.map((c) => (
            <section key={c.name} className="py-4">
              <h3 className="mb-2.5 flex items-center gap-2 font-medium">
                <Swatch hex={c.hex} className="size-5" />
                {c.name}
                {levelOf(data, c.rolls.length) !== "ok" && (
                  <LevelBadge level={levelOf(data, c.rolls.length)} />
                )}
                <span className="ml-auto text-right font-normal text-muted-foreground">
                  còn {c.rolls.length} cây, {kg(c.kg)}
                  {c.rolls.some((r) => r.orderId !== null) && (
                    <span className="block">
                      giữ cho đơn {c.rolls.filter((r) => r.orderId !== null).length} cây
                    </span>
                  )}
                  {c.sold > 0 && <span className="block">đã xuất {c.sold} cây</span>}
                </span>
              </h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                {c.rolls.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={!edit}
                    onClick={() => setRoll(r)}
                    aria-label={edit ? `Sửa cây ${kgNum(r.kg)} kg` : undefined}
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-left outline-none enabled:hover:border-ring enabled:hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                      r.orderId !== null && "border-gold bg-gold/15",
                    )}
                  >
                    <span className="block font-semibold">{kgNum(r.kg)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.orderId !== null
                        ? `Giữ ${data.orders.find((o) => o.id === r.orderId)?.no ?? "cho đơn"}`
                        : r.lot
                          ? `Mẻ ${r.lot}`
                          : date(r.date)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
      <Dialog open={!!roll} onOpenChange={(o) => !o && setRoll(null)}>
        <DialogContent>
          {shownRoll && (
            <RollForm key={shownRoll.id} roll={shownRoll} close={() => setRoll(null)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RollForm({ roll, close }: { roll: Roll; close: () => void }) {
  const [weight, setWeight] = useState(String(roll.kg).replace(".", ","));
  const [lot, setLot] = useState(roll.lot);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          const ok = attempt((d) => {
            updateRoll(d, roll.id, { kg: Number(weight.replace(",", ".")), lot });
            return true;
          });
          if (!ok) return;
          toast("Đã sửa cây vải.");
          close();
        }}
      >
        <DialogHeader>
          <DialogTitle>Sửa cây vải</DialogTitle>
          <DialogDescription>
            {roll.color}, nhập ngày {date(roll.date)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Số ký">
            {(id) => (
              <TextInput
                id={id}
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
            )}
          </Field>
          <Field label="Mẻ nhuộm">
            {(id) => <TextInput id={id} value={lot} onChange={(e) => setLot(e.target.value)} />}
          </Field>
        </div>
        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="destructive" size="lg" onClick={() => setConfirm(true)}>
            Xoá cây
          </Button>
          <Button type="submit" size="lg">
            Lưu
          </Button>
        </DialogFooter>
      </form>
      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title="Xoá cây này khỏi kho?"
        body={`Cây ${roll.color} ${kgNum(roll.kg)} kg sẽ bị bỏ khỏi tồn kho. Chỉ dùng khi nhập nhầm.`}
        action="Xoá cây"
        onConfirm={() => {
          const ok = attempt((d) => {
            deleteRoll(d, roll.id);
            return true;
          });
          if (!ok) return;
          toast("Đã xoá cây vải.");
          close();
        }}
      />
    </>
  );
}
