"use client";

import { useState } from "react";
import { cn } from "cn";
import { Trash2Icon, XIcon } from "lucide-react";
import { useSeesFabricCost } from "@/components/app/access";
import {
  Confirm,
  Field,
  goldButton,
  MoneyInput,
  Picker,
  Swatch,
  TextInput,
  useLast,
} from "@/components/app/bits";
import { ColorEditDialog, type ColorEditTarget } from "@/components/app/color-edit";
import { ColorPicker } from "@/components/app/color-picker";
import { PartyCombobox, type PartyOption } from "@/components/app/party-combobox";
import { addPhotos, PhotoDrafts, PhotoGallery } from "@/components/app/photo-gallery";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addProductPhotos, removeProductPhoto } from "@/lib/actions";
import { colorCode, findColor, GRAY } from "@/lib/colors";
import {
  blankFabric,
  colorStock,
  deleteFabric,
  fabricInput,
  fabricUsage,
  priceHistory,
  saveFabric,
  type FabricInput,
} from "@/lib/fabrics";
import { dateTime, fold, kg, num } from "@/lib/format";
import { lastFxRate, parseQty, qtyNum } from "@/lib/orders";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Product } from "@/lib/types";

export type FabricTarget = {
  /** Đổi mỗi lần mở để hộp nhập lại từ đầu */
  key: number;
  /** null = vải mới */
  id: number | null;
};

const PERS = (["kg", "m"] as const).map((value) => ({
  value,
  label: `đ/${value}`,
}));
const area =
  "min-h-20 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

let editKey = 0;

/** Số lần đổi giá hiện sẵn; nhiều hơn thì bấm để xem hết. */
const RECENT = 4;
const priceText = (x: { price: number; per: string }) =>
  x.price ? `${num(x.price)} đ/${x.per}` : "Chưa có giá";

/** Lịch sử giá bán tham khảo của một vải, lần mới nhất ở trên. */
function PriceHistory({ product }: { product: Product }) {
  const [all, setAll] = useState(false);
  const rows = priceHistory(product);
  const shown = all ? rows : rows.slice(0, RECENT);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Lịch sử giá bán ({rows.length})</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Chưa ghi nhận lần đặt hay đổi giá nào. Mỗi lần lưu giá mới sẽ hiện ở đây.
        </p>
      ) : (
        <ol className="divide-y rounded-lg border text-sm">
          {shown.map((r, i) => {
            // Chỉ so được khi hai lần cùng cách tính (đ/kg hoặc đ/m) và đều có giá.
            const diff =
              r.prev && r.prev.per === r.per && r.prev.price > 0 && r.price > 0
                ? r.price - r.prev.price
                : null;
            return (
              <li key={rows.length - i} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
                <span className="font-semibold tabular-nums">
                  {r.price ? priceText(r) : "Bỏ giá"}
                </span>
                <span className="text-muted-foreground">
                  {!r.prev
                    ? "giá đầu tiên"
                    : diff
                      ? `${diff > 0 ? "tăng" : "giảm"} ${num(Math.abs(diff))} đ`
                      : `trước đó ${priceText(r.prev).toLowerCase()}`}
                </span>
                {i === 0 && (
                  <span className="rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">
                    Đang dùng
                  </span>
                )}
                <span className="ml-auto text-muted-foreground">
                  {dateTime(r.at)}
                  {r.author && `, ${r.author}`}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > RECENT && (
        <Button
          type="button"
          variant="ghost"
          className="h-9 self-start text-primary"
          onClick={() => setAll(!all)}
        >
          {all ? "Thu gọn" : `Xem cả ${rows.length} lần đổi giá`}
        </Button>
      )}
    </section>
  );
}

/** Số ô ảnh trên một hàng trong hộp chi tiết (hộp hẹp hơn hộp ở mục Tồn kho). */
const PHOTO_GRID = "sm:grid-cols-6";

/**
 * Ảnh chi tiết của một mã vải, cùng bộ ảnh với mục Tồn kho. Bấm vào ảnh để xem lớn. Có `edit` thì
 * thêm, xoá được ngay tại đây, và lưu luôn chứ không chờ nút Lưu của hộp.
 */
function Photos({ product: p, edit }: { product: Product; edit?: boolean }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className={edit ? "text-sm font-medium" : "font-semibold"}>
        Ảnh chi tiết ({p.photos.length})
      </h3>
      {p.photos.length === 0 && !edit ? (
        <p className="text-muted-foreground">Vải này chưa có ảnh chi tiết.</p>
      ) : (
        <PhotoGallery
          className={PHOTO_GRID}
          title={[p.code, p.fabric].filter(Boolean).join(" · ")}
          photos={p.photos}
          onAdd={edit ? (d, ids) => addProductPhotos(d, p.id, ids) : undefined}
          onRemove={edit ? (d, id) => removeProductPhoto(d, p.id, id) : undefined}
        />
      )}
      {edit && (
        <p className="text-sm text-muted-foreground">
          Ảnh lưu ngay khi thêm hoặc xoá, không cần bấm Lưu.
        </p>
      )}
    </section>
  );
}

/** Hộp xem một mã vải cùng ảnh chi tiết và bảng màu; người có quyền sửa Bảng thông tin vải thì sửa ngay tại đây. */
export function FabricDialog({
  target,
  canEdit,
  onClose,
}: {
  target: FabricTarget | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const data = useData();
  const shown = useLast(target);
  const product = data.products.find((p) => p.id === shown?.id) ?? null;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown &&
          (canEdit ? (
            <FabricForm key={shown.key} product={product} close={onClose} />
          ) : (
            product && <FabricCard product={product} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

/** Dòng "Kho còn…, … đơn đang đặt" của một mã vải. */
function useUsageText(product: Product | null) {
  const data = useData();
  if (!product) return "";
  const u = fabricUsage(data, product);
  return [
    u.stockRolls > 0 && `Kho còn ${u.stockRolls} cây, ${kg(u.stockKg)}`,
    u.openOrders > 0 && `${u.openOrders} đơn đang đặt`,
  ]
    .filter(Boolean)
    .join(". ");
}

function FabricCard({ product: p }: { product: Product }) {
  const data = useData();
  const usage = useUsageText(p);
  const seesCost = useSeesFabricCost();
  const fx = lastFxRate(data);
  const facts: [label: string, value: string, more?: string][] = [
    ["Khổ vải", p.width],
    ["Định lượng", p.weight],
    ["Thành phần", p.composition],
    ["Giá bán tham khảo", p.price ? `${num(p.price)} đ/${p.per}` : ""],
  ];
  // Giá nhập và nhà cung cấp chỉ quản lý và kế toán thấy; vai trò khác không nhận được từ máy chủ.
  if (seesCost)
    facts.push(
      [
        "Giá nhập (tệ)",
        p.costCny ? `¥${qtyNum(p.costCny)}/${p.per}` : "",
        p.costCny && fx > 0 ? `khoảng ${num(Math.round(p.costCny * fx))} đ/${p.per}` : undefined,
      ],
      ["Nhà cung cấp", data.suppliers.find((s) => s.id === p.supplierId)?.name ?? ""],
    );
  return (
    <>
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">
          {[p.code, p.fabric].filter(Boolean).join(" · ")}
        </DialogTitle>
        {usage && <DialogDescription>{usage}.</DialogDescription>}
      </DialogHeader>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {facts.map(([label, value, more]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-medium">
                {value || "—"}
                {more && (
                  <span className="block text-sm font-normal text-muted-foreground">{more}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {p.note && <p className="rounded-lg bg-muted px-3 py-2 whitespace-pre-line">{p.note}</p>}
        <Photos product={p} />
        <section>
          <h3 className="mb-2 font-semibold">Bảng màu ({p.colors.length})</h3>
          {p.colors.length === 0 ? (
            <p className="text-muted-foreground">Vải này chưa có màu nào trong bảng.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {p.colors.map((c) => {
                const listed = findColor(data, c.name);
                const left = colorStock(data, p, c.name);
                return (
                  <li
                    key={c.name}
                    className="flex items-center gap-2.5 rounded-lg border px-3 py-2"
                  >
                    <Swatch hex={listed?.hex ?? c.hex} className="size-7 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {[listed && colorCode(listed), left > 0 && `kho còn ${left} cây`]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <PriceHistory product={p} />
      </div>
    </>
  );
}

function FabricForm({ product, close }: { product: Product | null; close: () => void }) {
  const data = useData();
  const [form, setForm] = useState<FabricInput>(() =>
    product ? fabricInput(product) : blankFabric(),
  );
  const [editing, setEditing] = useState<ColorEditTarget | null>(null);
  const [removing, setRemoving] = useState(false);
  // Ảnh chọn lúc thêm vải mới: vải chưa có trong bảng nên giữ tạm, bấm Thêm vải mới lưu.
  const [drafts, setDrafts] = useState<File[]>([]);
  const set = (patch: Partial<FabricInput>) => setForm((f) => ({ ...f, ...patch }));
  // Giá nhập gõ bằng tệ, có thể lẻ (10,5), nên giữ dạng chữ tới lúc lưu.
  const seesCost = useSeesFabricCost();
  const [cost, setCost] = useState(() => (product?.costCny ? qtyNum(product.costCny) : ""));
  const costCny = parseQty(cost);
  const fx = lastFxRate(data);
  const suppliers: PartyOption[] = data.suppliers.map((s) => ({ ...s, detail: s.note }));
  const usage = useUsageText(product);
  const use = product ? fabricUsage(data, product) : null;
  const used = !!use && use.rolls + use.imports + use.slips + use.orders > 0;
  const author = useSessionUser()?.displayName ?? "";
  // Giá đang gõ khác giá đã lưu: báo trước là lần lưu này sẽ ghi vào lịch sử giá.
  const repriced =
    !!product &&
    (form.price !== product.price || (form.price > 0 && form.per !== product.per));

  const addColor = (name: string) =>
    setForm((f) =>
      f.colors.some((c) => fold(c) === fold(name)) ? f : { ...f, colors: [...f.colors, name] },
    );

  const submit = () => {
    if (seesCost && Number.isNaN(costCny))
      return toast("Giá nhập chưa đúng. Gõ số tệ, ví dụ 25 hoặc 25,5.", "error");
    // Người không thấy giá nhập và nhà cung cấp thì gửi lại thứ đang có (0 và chưa chọn); máy chủ giữ nguyên
    // hai giá trị trong sổ.
    const input = { ...form, costCny: seesCost ? costCny : (product?.costCny ?? 0) };
    const saved = attempt((d) => saveFabric(d, product?.id ?? null, input, author));
    if (!saved) return;
    toast(product ? `Đã lưu ${saved.code}.` : `Đã thêm ${saved.code} vào bảng.`);
    if (drafts.length) void addPhotos(drafts, (d, ids) => addProductPhotos(d, saved.id, ids));
    close();
  };

  return (
    <>
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
          <DialogTitle className="text-lg font-semibold">
            {product ? `Sửa ${product.code}` : "Thêm vải vào bảng"}
          </DialogTitle>
          <DialogDescription>
            {product
              ? usage
                ? `${usage}.`
                : "Thông tin và bảng màu của mã vải này."
              : "Nhập thông tin vải và chọn các màu xưởng có bán cho vải này."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
          <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <Field label="Mã vải">
              {(id) => (
                <TextInput
                  id={id}
                  autoFocus={!product}
                  placeholder="Ví dụ TB-200"
                  value={form.code}
                  onChange={(e) => set({ code: e.target.value.toUpperCase() })}
                />
              )}
            </Field>
            <Field label="Tên vải">
              {(id) => (
                <TextInput
                  id={id}
                  placeholder="Ví dụ Cotton 4 chiều"
                  value={form.fabric}
                  onChange={(e) => set({ fabric: e.target.value })}
                />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]">
            <Field label="Khổ vải">
              {(id) => (
                <TextInput
                  id={id}
                  placeholder="Ví dụ 1m8"
                  value={form.width}
                  onChange={(e) => set({ width: e.target.value })}
                />
              )}
            </Field>
            <Field label="Định lượng">
              {(id) => (
                <TextInput
                  id={id}
                  placeholder="Ví dụ 180 gsm"
                  value={form.weight}
                  onChange={(e) => set({ weight: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="Giá bán tham khảo"
              className="col-span-2 sm:col-span-1"
              hint={
                repriced && product
                  ? `Đang là ${priceText(product).toLowerCase()}. Lưu sẽ ghi lần đổi này vào lịch sử giá.`
                  : undefined
              }
            >
              {(id) => (
                <div className="grid grid-cols-[minmax(0,1fr)_5.25rem] gap-2">
                  <MoneyInput id={id} value={form.price} onChange={(price) => set({ price })} />
                  <Picker
                    label="Giá tính theo"
                    value={form.per}
                    options={PERS}
                    onChange={(per) => set({ per })}
                  />
                </div>
              )}
            </Field>
          </div>
          {seesCost && (
            <div className="flex flex-col gap-1.5">
              <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <Field label={`Giá nhập (¥/${form.per})`}>
                  {(id) => (
                    <TextInput
                      id={id}
                      inputMode="decimal"
                      placeholder="0"
                      className="text-right"
                      value={cost}
                      onChange={(e) => setCost(e.target.value)}
                    />
                  )}
                </Field>
                <Field label="Nhà cung cấp">
                  {(id) => (
                    <PartyCombobox
                      id={id}
                      items={suppliers}
                      value={form.supplierId}
                      onChange={(supplierId) => set({ supplierId })}
                      onCreate={() =>
                        toast("Hãy thêm nhà cung cấp mới ở mục Nhà cung cấp trước.", "error")
                      }
                      createLabel="Thêm nhà cung cấp mới"
                      placeholder="Gõ tên để tìm"
                    />
                  )}
                </Field>
              </div>
              <p className="text-sm text-muted-foreground">
                {costCny > 0 && fx > 0 && (
                  <span className="text-primary">
                    Khoảng {num(Math.round(costCny * fx))} đ/{form.per} theo tỷ giá {num(fx)} đ/¥.{" "}
                  </span>
                )}
                Giá nhập ghi bằng tệ. Chỉ quản lý và kế toán thấy giá nhập và nhà cung cấp, không có
                trong tệp PDF gửi khách.
              </p>
            </div>
          )}
          <Field label="Thành phần">
            {(id) => (
              <TextInput
                id={id}
                placeholder="Ví dụ 95% cotton, 5% spandex"
                value={form.composition}
                onChange={(e) => set({ composition: e.target.value })}
              />
            )}
          </Field>
          <Field label="Ghi chú" hint="Đặc tính, cách dùng, lưu ý khi tư vấn cho khách.">
            {(id) => (
              <textarea
                id={id}
                className={area}
                value={form.note}
                onChange={(e) => set({ note: e.target.value })}
              />
            )}
          </Field>

          {product ? (
            <Photos product={product} edit />
          ) : (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">Ảnh chi tiết ({drafts.length})</h3>
              <PhotoDrafts className={PHOTO_GRID} files={drafts} onChange={setDrafts} />
              <p className="text-sm text-muted-foreground">Ảnh được lưu khi bấm Thêm vải.</p>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Bảng màu của vải ({form.colors.length})</h3>
            {form.colors.length === 0 ? (
              <p className="rounded-xl border border-dashed px-4 py-5 text-center text-muted-foreground">
                Chưa có màu nào. Tìm và chọn màu ở ô bên dưới.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {form.colors.map((name) => {
                  const listed = findColor(data, name);
                  const left = product ? colorStock(data, product, name) : 0;
                  return (
                    <li
                      key={name}
                      className="flex items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-2.5"
                    >
                      <Swatch hex={listed?.hex ?? GRAY} className="size-5" />
                      {listed && (
                        <span className="text-muted-foreground tabular-nums">
                          {colorCode(listed)}
                        </span>
                      )}
                      <span className="font-medium">{listed?.name ?? name}</span>
                      {left > 0 && <span className="text-sm text-primary">kho {left} cây</span>}
                      <Button
                        type="button"
                        variant="ghost"
                        className="size-8"
                        aria-label={`Bỏ màu ${name} khỏi bảng màu`}
                        onClick={() => set({ colors: form.colors.filter((c) => c !== name) })}
                      >
                        <XIcon />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            <ColorPicker
              up
              skip={form.colors}
              placeholder="Thêm màu: gõ tên hoặc mã màu, ví dụ Trắng hay 12"
              onPick={(c) => addColor(c.name)}
              onCreate={(name) => setEditing({ key: ++editKey, id: null, name })}
            />
          </section>
          {product && <PriceHistory product={product} />}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-muted/50 p-4">
          {product && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 text-destructive sm:h-10"
              disabled={used}
              title={used ? "Mã vải đã có cây, đơn hoặc phiếu nên không xoá được" : undefined}
              onClick={() => setRemoving(true)}
            >
              <Trash2Icon />
              Xoá
            </Button>
          )}
          <div className="ml-auto grid grid-cols-2 gap-2 max-sm:w-full sm:flex">
            <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
              Huỷ
            </Button>
            <Button type="submit" className={cn(goldButton, "h-11 sm:h-10")}>
              {product ? "Lưu" : "Thêm vải"}
            </Button>
          </div>
        </div>
      </form>

      <ColorEditDialog
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={(c) => addColor(c.name)}
      />
      <Confirm
        open={removing}
        onOpenChange={setRemoving}
        title={`Xoá mã vải ${product?.code ?? ""}?`}
        body="Mã vải này chưa có cây, đơn hay phiếu nào. Xoá xong vẫn thêm lại được sau."
        action="Xoá mã vải"
        onConfirm={() => {
          if (!product) return;
          const ok = attempt((d) => {
            deleteFabric(d, product.id);
            return true;
          });
          if (!ok) return;
          toast(`Đã xoá ${product.code}.`);
          close();
        }}
      />
    </>
  );
}
