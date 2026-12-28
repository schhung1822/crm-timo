"use client";

import { useState } from "react";
import { PaletteIcon, TrashIcon, XIcon } from "lucide-react";
import { Field, MoneyInput, Picker, Swatch } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { colorHex } from "@/lib/colors";
import { colorText } from "@/lib/fabrics";
import { date, kg, num } from "@/lib/format";
import { canOrder, findProduct, lastSale, lineStock, qtyNum, parseQty, UNIT_LABEL } from "@/lib/orders";
import { useData } from "@/lib/store";
import type { Unit } from "@/lib/types";
import { ColorDialog, type ColorTarget } from "./color-dialog";
import { FABRIC_PRICE, type ColorRow, type Group } from "./lines";
import { ProductInput, type ProductOption } from "./product-input";

const UNITS = (["roll", "kg", "m"] as const).map((value) => ({ value, label: UNIT_LABEL[value] }));
const PERS = (["kg", "m"] as const).map((value) => ({ value, label: `/${value}` }));

let opened = 0;

/** Một mã hàng của đơn: mã, các màu kèm số lượng, đơn vị và giá bán. */
export function ProductGroupCard({
  group: g,
  index,
  customerId,
  orderId,
  options,
  removable,
  onPatch,
  onRefill,
  onRemove,
}: {
  group: Group;
  index: number;
  customerId: number | null;
  orderId: number | null;
  options: ProductOption[];
  removable: boolean;
  /** Đổi thông thường */
  onPatch: (patch: Partial<Group>) => void;
  /** Đổi mã, màu hay đơn vị: giá lần trước của khách có thể đổi theo */
  onRefill: (patch: Partial<Group>) => void;
  onRemove: () => void;
}) {
  const data = useData();
  const [picking, setPicking] = useState<ColorTarget | null>(null);
  const product = findProduct(data, g.product);
  const typed = g.product.trim();
  const allowed =
    !!typed && canOrder(data, typed, data.orders.find((o) => o.id === orderId));
  const unit = UNIT_LABEL[g.unit];
  const hexOf = (name: string) => colorHex(data, name);

  const pickColors = () =>
    setPicking({ id: ++opened, product: g.product, unit: g.unit, colors: g.colors });

  const stock = typed ? lineStock(data, { product: g.product, color: "" }, orderId) : null;
  const sale =
    customerId !== null && typed
      ? lastSale(
          data,
          customerId,
          { product: g.product, color: g.colors[0]?.name ?? "", unit: g.unit },
          orderId,
        )
      : null;
  const atSale = sale && sale.price === g.price && sale.per === g.per;
  // Giá bán lấy theo Bảng thông tin vải; khác giá bảng là do người dùng chỉnh riêng cho khách này.
  const listed = product?.price ? { price: product.price, per: product.per } : null;
  const atListed = listed && listed.price === g.price && listed.per === g.per;
  const detail = product
    ? [product.fabric, product.width && `khổ ${product.width}`].filter(Boolean).join(", ")
    : "";
  const qty = g.colors.reduce((n, c) => n + (parseQty(c.qty) || 0), 0);

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      <div className="flex items-end gap-2">
        <Field label={`Mã hàng ${index + 1}`} className="flex-1">
          {(id) => (
            <ProductInput
              id={id}
              value={g.product}
              options={options}
              onChange={(product) => onRefill({ product })}
              // Chọn mã có sẵn xong thì mở luôn bảng chọn màu, đỡ một lần bấm.
              onPick={(product) => {
                onRefill({ product });
                setPicking({
                  id: ++opened,
                  product,
                  unit: g.unit,
                  colors: g.colors,
                });
              }}
              onEnter={() => allowed && pickColors()}
            />
          )}
        </Field>
        {removable && (
          <Button
            type="button"
            variant="ghost"
            className="size-10"
            aria-label={`Bỏ mã hàng ${index + 1}`}
            onClick={onRemove}
          >
            <TrashIcon />
          </Button>
        )}
      </div>
      {typed && (
        <p className="-mt-1 text-muted-foreground">
          {product ? (
            <>
              {detail || "Bảng thông tin vải chưa ghi tên vải cho mã này"}
              {stock?.rolls.length ? (
                <>
                  {". "}
                  <span className="font-medium text-primary">
                    Kho còn {stock.rolls.length} cây, {kg(stock.kg)}
                  </span>
                </>
              ) : null}
            </>
          ) : (
            <span className={allowed ? undefined : "text-destructive"}>
              {allowed
                ? "Mã của đơn cũ, chưa có trong Bảng thông tin vải nên chưa có tên vải và giá bán sẵn."
                : "Mã này chưa có trong Bảng thông tin vải nên chưa đặt được. Chọn mã trong danh sách, hoặc thêm vải vào bảng trước."}
            </span>
          )}
        </p>
      )}

      {g.colors.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {g.colors.map((c) => (
            <li key={c.key} className="flex items-center gap-2 py-0.5 pr-1 pl-3">
              <Swatch hex={hexOf(c.name)} />
              <button
                type="button"
                onClick={pickColors}
                className="min-w-0 flex-1 truncate py-2 text-left outline-none focus-visible:underline"
              >
                {colorText(data, product, c.name) || "Không ghi màu"}
              </button>
              <span className="shrink-0 font-semibold">
                {qtyNum(parseQty(c.qty) || 0)} {unit}
              </span>
              <Button
                type="button"
                variant="ghost"
                className="size-9 shrink-0"
                aria-label={`Bỏ màu ${c.name || "không ghi"}`}
                onClick={() => onRefill({ colors: g.colors.filter((x) => x.key !== c.key) })}
              >
                <XIcon />
              </Button>
            </li>
          ))}
          {g.colors.length > 1 && (
            <li className="flex justify-between gap-3 bg-muted/50 px-3 py-1.5 text-muted-foreground">
              <span>{g.colors.length} màu</span>
              <span className="font-medium text-foreground">
                {qtyNum(qty)} {unit}
              </span>
            </li>
          )}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full sm:w-auto sm:self-start"
        disabled={!allowed}
        onClick={pickColors}
      >
        <PaletteIcon />
        {g.colors.length ? "Sửa màu và số lượng" : "Chọn màu và số lượng"}
      </Button>

      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_4.75rem] items-end gap-2">
        <Field label="Đặt theo">
          {(id) => (
            <Picker
              id={id}
              value={g.unit}
              options={UNITS}
              // Đặt theo ký hay mét thì thường tính tiền theo chính đơn vị đó.
              onChange={(unit: Unit) =>
                onRefill({ unit, per: unit === "roll" ? g.per : unit })
              }
            />
          )}
        </Field>
        <Field label="Giá bán (đ)">
          {(id) => (
            <MoneyInput
              id={id}
              value={g.price}
              // Chưa chọn mã: nhắc là giá sẽ tự điền theo Bảng thông tin vải, không cần gõ.
              // Chữ ngắn để vừa ô trên điện thoại hẹp.
              placeholder={typed ? "0" : "Tự điền"}
              onChange={(price) => onPatch({ price, auto: false, from: null })}
            />
          )}
        </Field>
        <Field label="Tính theo">
          {(id) => (
            <Picker id={id} value={g.per} options={PERS} onChange={(per) => onPatch({ per })} />
          )}
        </Field>
      </div>
      {listed ? (
        <p className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
          <span>
            {atListed
              ? "Giá theo Bảng thông tin vải, sửa được nếu bán giá khác cho khách này."
              : `Giá trong Bảng thông tin vải: ${num(listed.price)} đ/${listed.per}`}
          </span>
          {!atListed && (
            <button
              type="button"
              className="font-medium text-primary underline-offset-3 outline-none hover:underline focus-visible:underline"
              onClick={() =>
                onPatch({ price: listed.price, per: listed.per, auto: true, from: FABRIC_PRICE })
              }
            >
              Dùng giá bảng
            </button>
          )}
        </p>
      ) : (
        product &&
        !g.price && (
          <p className="text-muted-foreground">
            Mã này chưa có giá trong Bảng thông tin vải, hãy nhập giá bán.
          </p>
        )
      )}

      {sale && (
        <p className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
          <span>
            {atSale
              ? "Lần trước khách này cũng mua giá này"
              : `Lần trước khách này mua ${num(sale.price)} đ/${sale.per}`}
            , {sale.no} ngày {date(sale.date)}
          </span>
          {!atSale && (
            <button
              type="button"
              className="font-medium text-primary underline-offset-3 outline-none hover:underline focus-visible:underline"
              // Chọn lại giá riêng của khách là chủ ý của người dùng, nên giữ như giá tự gõ.
              onClick={() => onPatch({ price: sale.price, per: sale.per, auto: false, from: null })}
            >
              Dùng giá này
            </button>
          )}
        </p>
      )}

      <ColorDialog
        target={picking}
        orderId={orderId}
        onClose={() => setPicking(null)}
        onConfirm={(colors: ColorRow[]) => onRefill({ colors })}
      />
    </div>
  );
}

