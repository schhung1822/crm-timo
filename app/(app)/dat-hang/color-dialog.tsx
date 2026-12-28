"use client";

import { useId, useState } from "react";
import { cn } from "cn";
import { CheckIcon, MinusIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useCanEdit } from "@/components/app/access";
import { goldButton, Swatch, TextInput, useLast } from "@/components/app/bits";
import { ColorEditDialog, type ColorEditTarget } from "@/components/app/color-edit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { findColor, GRAY, searchColors } from "@/lib/colors";
import { colorCodeOn, isCodeQuery, searchFabricColors } from "@/lib/fabrics";
import { fold, kg } from "@/lib/format";
import { findProduct, lineStock, parseQty, qtyNum, UNIT_LABEL } from "@/lib/orders";
import { useData } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { PaletteColor, Unit } from "@/lib/types";
import { type ColorRow, nextKey } from "./lines";

export type ColorTarget = {
  /** Đổi mỗi lần mở để hộp nhập lại từ đầu */
  id: number;
  product: string;
  unit: Unit;
  colors: ColorRow[];
};

export function ColorDialog({
  target,
  orderId,
  onClose,
  onConfirm,
}: {
  target: ColorTarget | null;
  orderId: number | null;
  onClose: () => void;
  onConfirm: (colors: ColorRow[]) => void;
}) {
  const shown = useLast(target);
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && (
          <ColorForm
            key={shown.id}
            target={shown}
            orderId={orderId}
            close={onClose}
            onConfirm={onConfirm}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Một màu có thể chọn trong hộp: màu của bảng màu riêng, màu trong danh sách chung, hoặc màu ghi tay ở đơn cũ. */
type Entry = {
  /** Thứ tự trong hộp, cũng dùng làm mã của ô số lượng */
  at: number;
  /** Tên đã bỏ dấu, để so tên */
  key: string;
  name: string;
  hex: string;
  /** Màu này trong danh sách màu dùng chung; null nếu không còn ở đó */
  listed: PaletteColor | null;
  /** Thuộc bảng màu riêng của mã vải */
  own: boolean;
  /** Mã trên thẻ màu của vải, vd. "05"; rỗng nếu chưa ghi */
  code: string;
};

let editKey = 0;

function ColorForm({
  target,
  orderId,
  close,
  onConfirm,
}: {
  target: ColorTarget;
  orderId: number | null;
  close: () => void;
  onConfirm: (colors: ColorRow[]) => void;
}) {
  const data = useData();
  const uid = useId();
  const canEditColors = useCanEdit()("colors");
  const [editing, setEditing] = useState<ColorEditTarget | null>(null);
  const product = findProduct(data, target.product);
  const unit = UNIT_LABEL[target.unit];
  const byRoll = target.unit === "roll";

  // Bảng màu riêng của mã vải đứng trước, rồi tới các màu còn lại của danh sách chung theo mã màu.
  const own = product?.colors ?? [];
  const ownKeys = new Set(own.map((c) => fold(c.name)));
  const entries: Entry[] = [
    // Đơn cũ có màu ghi tay nay không còn trong danh sách: hiện trên cùng để bỏ đi.
    ...target.colors
      .filter((c) => !ownKeys.has(fold(c.name)) && !findColor(data, c.name))
      .map((c) => ({ name: c.name, hex: GRAY, listed: null, own: false, code: "" })),
    ...own.map((c) => {
      const listed = findColor(data, c.name) ?? null;
      return { name: c.name, hex: listed?.hex ?? c.hex, listed, own: true, code: c.code?.trim() ?? "" };
    }),
    ...searchColors(data, "")
      .filter((c) => !ownKeys.has(fold(c.name)))
      .map((c) => ({ name: c.name, hex: c.hex, listed: c, own: false, code: "" })),
  ].map((e, at) => ({ ...e, at, key: fold(e.name) }));
  const others = entries.filter((e) => !e.own && e.listed).length;

  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(target.colors.map((c) => [fold(c.name), c.qty])),
  );
  // Màu ngoài bảng màu riêng đã đụng tới thì ở lại trên màn hình, kể cả khi số lượng về 0.
  const [kept, setKept] = useState(() => new Set(target.colors.map((c) => fold(c.name))));
  const [query, setQuery] = useState("");
  // Mã chưa có bảng màu riêng thì mở sẵn cả danh sách.
  const [showAll, setShowAll] = useState(own.length === 0);
  /** Đang xem riêng các màu đã chọn: giữ các màu có lúc bấm, để sửa số về 0 thì dòng không biến mất */
  const [review, setReview] = useState<Set<string> | null>(null);
  // Đã mở rộng một lần thì giữ chiều cao, để hộp không co giãn theo từng chữ gõ.
  const [tall, setTall] = useState(own.length === 0);

  const qtyOf = (e: Entry) => qty[e.key] ?? "";
  const isPicked = (e: Entry) => parseQty(qtyOf(e)) > 0;
  const keep = (e: Entry) => setKept((all) => (all.has(e.key) ? all : new Set(all).add(e.key)));
  const change = (e: Entry, text: string) => {
    setQty((all) => ({ ...all, [e.key]: text }));
    keep(e);
  };
  const bump = (e: Entry, by: number) => {
    const next = Math.max(0, (parseQty(qtyOf(e)) || 0) + by);
    change(e, next ? qtyNum(next) : "");
  };
  const inputId = (e: Entry) => `${uid}-${e.at}`;
  /** Đưa con trỏ vào ô số lượng của một màu, sau khi màn hình vẽ lại. */
  const focusQty = (e: Entry) =>
    setTimeout(() => {
      const el = document.getElementById(inputId(e)) as HTMLInputElement | null;
      el?.scrollIntoView({ block: "nearest" });
      el?.focus();
      el?.select();
    });

  const typed = query.trim();
  const found = typed ? new Set(searchFabricColors(data, product, typed).map((c) => fold(c.name))) : null;
  const shown = entries.filter((e) =>
    found
      ? found.has(e.key) || (!e.listed && e.key.includes(fold(typed)))
      : review
        ? review.has(e.key) || isPicked(e)
        : showAll || e.own || !e.listed || kept.has(e.key),
  );
  const groups = [
    { title: "", rows: shown.filter((e) => !e.own && !e.listed) },
    { title: own.length ? "Bảng màu của mã này" : "", rows: shown.filter((e) => e.own) },
    {
      title: own.length ? "Màu khác trong danh sách" : "",
      rows: shown.filter((e) => !e.own && e.listed),
    },
  ].filter((g) => g.rows.length);
  const hidden = others - shown.filter((e) => !e.own && e.listed).length;
  // Gõ một mã mà vải này không có: báo mã chưa khai báo, không gợi ý tạo một màu tên là con số.
  const byCode = isCodeQuery(product, typed);
  const canCreate =
    !byCode && canEditColors && !!typed && !data.palette.some((c) => fold(c.name) === fold(typed));

  const chosen = entries.filter(isPicked);
  const sum = chosen.reduce((n, e) => n + parseQty(qtyOf(e)), 0);

  /** Chọn một màu: đặt theo cây thì tính luôn 1 cây, rồi đưa con trỏ vào ô số lượng. */
  const pick = (e: Entry) => {
    if (byRoll && !isPicked(e)) change(e, "1");
    else keep(e);
    focusQty(e);
  };
  const search = (text: string) => {
    setQuery(text);
    setReview(null);
    if (text.trim()) setTall(true);
  };

  const submit = () => {
    const out: ColorRow[] = [];
    for (const e of entries) {
      const text = qtyOf(e).trim();
      if (!text) continue;
      const q = parseQty(text);
      if (q > 0 && e.name && !e.listed)
        return toast(
          `Màu "${e.name}" chưa có trong danh sách màu. Hãy bỏ màu này và chọn màu trong danh sách.`,
          "error",
        );
      if (Number.isNaN(q))
        return toast(
          `${e.name || "Màu này"}: số lượng chưa đúng. Ví dụ 2, 110,5 hoặc 2.000.`,
          "error",
        );
      if (q <= 0) continue;
      // Màu đã có trên đơn thì giữ giá nhập, cước và số thực về đã ghi. Cước ghi theo mã vải, nên màu mới
      // thêm vào một mã đã có cước thì mang luôn cước đó.
      const before = target.colors.find((c) => fold(c.name) === e.key);
      const shipCny = target.colors.find((c) => c.shipCny > 0)?.shipCny ?? 0;
      out.push({
        key: nextKey(),
        name: e.name,
        qty: text,
        cost: before?.cost ?? 0,
        costCny: before?.costCny ?? 0,
        shipCny: before?.shipCny ?? shipCny,
        actual: before?.actual ?? 0,
      });
    }
    onConfirm(out);
    close();
  };

  const info = product
    ? [product.fabric, product.width && `khổ ${product.width}`].filter(Boolean).join(", ")
    : "";

  const row = (e: Entry) => {
    const on = isPicked(e);
    // Chỉ màu thuộc bảng màu riêng mới có thể còn cây trong kho của mã này.
    const stock =
      product && e.own
        ? lineStock(data, { product: target.product, color: e.name }, orderId)
        : null;
    const left = stock?.rolls.length ?? 0;
    return (
      <div
        key={e.at}
        className={cn(
          "flex items-center gap-2 rounded-xl border py-1.5 pr-2 pl-3",
          on && "border-primary bg-primary/5",
        )}
      >
        {/* Bấm vào tên màu: đặt theo cây thì chọn luôn 1 cây, còn lại thì nhảy vào ô số lượng. */}
        <label
          htmlFor={inputId(e)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch py-1"
          onClick={
            byRoll && !on
              ? (ev) => {
                  ev.preventDefault();
                  change(e, "1");
                }
              : undefined
          }
        >
          <Swatch hex={e.hex} className="size-7 rounded-md" />
          <span className="min-w-0">
            <span className="line-clamp-2 font-medium wrap-anywhere">
              {e.listed && (
                <span
                  className={cn(
                    "mr-1.5 tabular-nums",
                    // Mã trên thẻ là tên gọi chính của màu; số #N của bảng chung chỉ để tham khảo.
                    e.code ? "font-bold text-primary" : "font-normal text-muted-foreground",
                  )}
                >
                  {e.code || colorCodeOn(data, undefined, e.name)}
                </span>
              )}
              {e.name || "Không ghi màu"}
            </span>
            {/* Kho gần như luôn hết, nên chỉ ghi khi còn hàng. */}
            {!e.listed ? (
              <span className="block text-destructive">
                Không còn trong danh sách màu, hãy bỏ màu này
              </span>
            ) : (
              stock &&
              left > 0 && (
                <span className="block text-primary">
                  Kho còn {left} cây, {kg(stock.kg)}
                </span>
              )
            )}
          </span>
        </label>
        {byRoll && (
          <Button
            type="button"
            variant="outline"
            // Màn hình hẹp: màu chưa chọn chỉ còn nút cộng, nhường chỗ cho tên màu.
            className={cn("size-10 shrink-0", !on && "max-sm:hidden")}
            aria-label={`Bớt một ${unit} màu ${e.name}`}
            disabled={!on}
            onClick={() => bump(e, -1)}
          >
            <MinusIcon />
          </Button>
        )}
        <TextInput
          id={inputId(e)}
          aria-label={`Số lượng màu ${e.name || "không ghi"}`}
          inputMode="decimal"
          placeholder="0"
          className={cn(
            "shrink-0 text-center",
            byRoll ? "w-14" : "w-20",
            byRoll && !on && "max-sm:hidden",
          )}
          value={qtyOf(e)}
          onChange={(ev) => change(e, ev.target.value)}
        />
        {byRoll ? (
          <Button
            type="button"
            variant="outline"
            className="size-10 shrink-0"
            aria-label={`Thêm một ${unit} màu ${e.name}`}
            onClick={() => bump(e, 1)}
          >
            <PlusIcon />
          </Button>
        ) : (
          <span className="w-6 shrink-0 text-muted-foreground">{unit}</span>
        )}
      </div>
    );
  };

  return (
    <>
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          // Hộp này nằm trong form đơn hàng; không để lệnh gửi nổi lên làm lưu cả đơn.
          e.stopPropagation();
          submit();
        }}
      >
        <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
          <DialogTitle className="text-lg font-semibold">Chọn màu, {target.product}</DialogTitle>
          <DialogDescription>
            {product
              ? info && `${info}. `
              : "Mã mới, chưa có bảng màu riêng nên chọn trong danh sách màu chung. "}
            {byRoll
              ? "Bấm vào màu để chọn, rồi chỉnh số cây."
              : `Nhập số ${unit} cho từng màu cần đặt.`}
          </DialogDescription>
        </DialogHeader>

        {/* Ô tìm và nút lọc đứng yên, chỉ danh sách màu bên dưới cuộn. */}
        <div className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
          <div className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
            <TextInput
              aria-label="Tìm màu theo mã hoặc tên màu"
              placeholder="Tìm mã màu hoặc tên, ví dụ 05"
              enterKeyHint="search"
              className={cn("pl-9", query && "pr-10")}
              value={query}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  // Enter chọn màu đầu tiên tìm thấy, không để lưu cả hộp khi mới gõ dở.
                  e.preventDefault();
                  if (!typed || !shown.length) return;
                  pick(shown[0]);
                  setQuery("");
                } else if (e.key === "Escape" && query) {
                  e.stopPropagation();
                  setQuery("");
                }
              }}
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                className="absolute top-1 right-1 size-8"
                aria-label="Xoá chữ đang tìm"
                onClick={() => setQuery("")}
              >
                <XIcon />
              </Button>
            )}
          </div>
          <Button
            type="button"
            variant={review ? "default" : "outline"}
            className="h-10 shrink-0"
            aria-pressed={review !== null}
            onClick={() => {
              setQuery("");
              setTall(true);
              setReview(review ? null : new Set(chosen.map((e) => e.key)));
            }}
          >
            {review && <CheckIcon />}
            Đã chọn {chosen.length}
          </Button>
        </div>

        <div
          className={cn(
            "flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain p-4",
            tall && "h-[26rem]",
          )}
        >
          {groups.map((g, i) => (
            <section key={i} className="flex flex-col gap-2">
              {g.title && (
                <h3 className={cn("text-sm font-medium text-muted-foreground", i > 0 && "mt-2")}>
                  {g.title} ({g.rows.length})
                </h3>
              )}
              {g.rows.map(row)}
            </section>
          ))}

          {shown.length === 0 && (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
              {typed && byCode
                ? `${target.product} chưa có màu mã ${typed}. Thêm màu này cho vải ở Bảng thông tin vải, hoặc tìm theo tên.`
                : typed
                ? `Không có màu “${typed}” trong danh sách.${canCreate ? "" : " Nhờ quản lý thêm ở Bảng thông tin vải."}`
                : review
                  ? "Chưa chọn màu nào. Bấm lại nút “Đã chọn” để xem cả danh sách."
                  : "Danh sách màu còn trống. Nhờ quản lý thêm màu ở Bảng thông tin vải."}
            </p>
          )}
          {canCreate && (
            <Button
              type="button"
              variant="outline"
              className="h-11 shrink-0 border-dashed text-primary"
              onClick={() => setEditing({ key: ++editKey, id: null, name: typed })}
            >
              <PlusIcon />
              <span className="truncate">Thêm màu “{typed}” vào danh sách</span>
            </Button>
          )}
          {/* Mã có bảng màu riêng: các màu còn lại của danh sách chung chỉ mở ra khi cần. */}
          {!typed && !review && own.length > 0 && others > 0 && (
            <Button
              type="button"
              variant="outline"
              className="h-11 shrink-0 border-dashed"
              onClick={() => {
                setShowAll(!showAll);
                setTall(true);
              }}
            >
              {showAll
                ? "Ẩn các màu ngoài bảng màu của mã này"
                : `Chọn thêm màu ngoài bảng màu của mã này (${hidden})`}
            </Button>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-muted/50 p-4">
          <p className="text-muted-foreground" aria-live="polite">
            {chosen.length ? `${chosen.length} màu, ${qtyNum(sum)} ${unit}` : "Chưa chọn màu nào"}
          </p>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
              Huỷ
            </Button>
            <Button type="submit" className={cn(goldButton, "h-11 sm:h-10")}>
              Xác nhận
            </Button>
          </div>
        </div>
      </form>
      <ColorEditDialog
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={(c) => {
          // Màu vừa thêm chưa có trong lần vẽ này, nên ghi số lượng thẳng theo tên.
          const key = fold(c.name);
          if (byRoll) setQty((all) => (parseQty(all[key] ?? "") > 0 ? all : { ...all, [key]: "1" }));
          setKept((all) => new Set(all).add(key));
          setQuery("");
        }}
      />
    </>
  );
}
