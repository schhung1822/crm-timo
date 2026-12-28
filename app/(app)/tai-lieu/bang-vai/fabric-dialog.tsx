"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { LoaderCircleIcon, SparklesIcon, Trash2Icon, Undo2Icon, XIcon } from "lucide-react";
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
import { ApiError } from "@/lib/api";
import { colorCode, findColor, GRAY } from "@/lib/colors";
import { aiReady, scanFabric, type ScanSource } from "@/lib/fabric-ai";
import {
  joinReports,
  joinScans,
  MAX_SCAN_IMAGES,
  mergeScan,
  type FabricScan,
  type ScanConflict,
  type ScanReport,
} from "@/lib/fabric-scan";
import {
  blankFabric,
  cleanColorCode,
  colorProblems,
  colorStock,
  deleteFabric,
  fabricInput,
  fabricUsage,
  priceHistory,
  renameTwin,
  saveFabric,
  type FabricColor,
  type FabricInput,
} from "@/lib/fabrics";
import { dateTime, fold, kg, num } from "@/lib/format";
import { lastFxRate, parseQty, qtyNum } from "@/lib/orders";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { partiesOf } from "@/lib/suppliers";
import { toast } from "@/lib/toast";
import type { PaletteColor, Product } from "@/lib/types";

export type FabricTarget = {
  /** Đổi mỗi lần mở để hộp nhập lại từ đầu */
  key: number;
  /** null = vải mới */
  id: number | null;
  /** Kết quả AI vừa đọc ở hộp thêm vải, mang sang khi chuyển qua sửa một mã vải đã có trong bảng */
  scan?: FabricScan;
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

/** Ảnh chi tiết của một mã vải, cùng bộ ảnh với mục Tồn kho. Bấm vào ảnh để xem lớn. */
function Photos({ product: p }: { product: Product }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold">Ảnh chi tiết ({p.photos.length})</h3>
      {p.photos.length === 0 ? (
        <p className="text-muted-foreground">Vải này chưa có ảnh chi tiết.</p>
      ) : (
        <PhotoGallery
          className={PHOTO_GRID}
          title={[p.code, p.fabric].filter(Boolean).join(" · ")}
          photos={p.photos}
        />
      )}
    </section>
  );
}

/** Hộp xem một mã vải cùng ảnh chi tiết và bảng màu; người có quyền sửa Bảng thông tin vải thì sửa ngay tại đây. */
export function FabricDialog({
  target,
  canEdit,
  onClose,
  onOpen,
}: {
  target: FabricTarget | null;
  canEdit: boolean;
  onClose: () => void;
  /** Chuyển hộp sang sửa một mã vải khác, có thể mang theo kết quả AI vừa đọc */
  onOpen: (id: number, scan?: FabricScan) => void;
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
            <FabricForm
              key={shown.key}
              product={product}
              seed={shown.scan}
              close={onClose}
              onOpen={onOpen}
            />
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
                      <span className="block truncate font-medium">
                        {c.code && <span className="text-primary tabular-nums">{c.code} </span>}
                        {c.name}
                      </span>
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

const AI_MODE_KEY = "timo-fabric-ai";

/** Người nhập chọn để AI điền từ ảnh hay tự nhập; lựa chọn được nhớ trên máy này. */
function useAiMode() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(AI_MODE_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const change = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(AI_MODE_KEY, next ? "1" : "0");
    } catch {
      // Trình duyệt chặn lưu (chế độ riêng tư): lựa chọn chỉ giữ trong lần mở này.
    }
  };
  return [on, change] as const;
}

/** Máy chủ đã có khoá kie.ai để đọc ảnh chưa; null khi còn đang hỏi. */
function useAiReady() {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void aiReady().then((r) => live && setReady(r));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

/** Chọn cách nhập: AI đọc ảnh rồi điền, hoặc tự nhập. */
function ModeToggle({
  ai,
  disabled,
  onChange,
}: {
  ai: boolean;
  /** Máy chủ chưa có khoá kie.ai: chỉ còn cách tự nhập */
  disabled: boolean;
  onChange: (ai: boolean) => void;
}) {
  const item =
    "flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";
  const on = "bg-card text-foreground shadow-sm";
  const off = "text-muted-foreground hover:text-foreground";
  return (
    <div
      role="radiogroup"
      aria-label="Cách nhập thông tin vải"
      className="flex rounded-lg border bg-muted p-0.5"
    >
      <button
        type="button"
        role="radio"
        aria-checked={ai}
        disabled={disabled}
        title={disabled ? "Máy chủ chưa có khoá kie.ai nên chưa dùng được AI" : undefined}
        onClick={() => onChange(true)}
        className={cn(item, ai ? on : off)}
      >
        <SparklesIcon className="size-4" />
        AI điền từ ảnh
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={!ai}
        onClick={() => onChange(false)}
        className={cn(item, ai ? off : on)}
      >
        Tự nhập
      </button>
    </div>
  );
}

/** Tóm tắt lần AI vừa đọc: đã điền gì, bảng màu thêm gì, ô nào đang khác với ảnh để người nhập tự chọn. */
function ScanSummary({
  report,
  canUndo,
  onTake,
  onUndo,
  onClose,
}: {
  report: ScanReport;
  canUndo: boolean;
  onTake: (conflict: ScanConflict) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const colors = [
    report.added > 0 &&
      `thêm ${report.added} màu${report.fresh ? `, trong đó ${report.fresh} màu mới sẽ vào Bảng màu chung khi lưu` : ""}`,
    report.split > 0 &&
      `${report.split} màu trùng tên với màu khác nên được đặt tên riêng kèm mã, xem ở bảng màu bên dưới`,
    report.coded > 0 && `ghi mã cho ${report.coded} màu đã có`,
    report.skipped.length > 0 &&
      `bỏ qua ${report.skipped.length} màu đã có trong vải này (${report.skipped
        .map((s) => s.code || s.name)
        .join(", ")})`,
  ]
    .filter(Boolean)
    .join("; ");
  const nothing = !report.filled.length && !report.conflicts.length && !colors;
  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"
    >
      <div className="flex items-center gap-2">
        <SparklesIcon className="size-4 shrink-0 text-primary" />
        <span className="font-semibold">AI đã đọc ảnh</span>
        <span className="ml-auto flex items-center gap-1">
          {canUndo && (
            <Button
              type="button"
              variant="ghost"
              className="h-8 px-2"
              title="Trả form về như trước khi AI điền"
              onClick={onUndo}
            >
              <Undo2Icon />
              Hoàn tác
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            className="size-8"
            aria-label="Ẩn kết quả AI đọc"
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </span>
      </div>
      {report.original && <p className="text-muted-foreground">Trên ảnh ghi: {report.original}</p>}
      {nothing ? (
        <p>Thông tin trên ảnh đã có sẵn trong form, không có gì để điền thêm.</p>
      ) : (
        <>
          {report.filled.length > 0 && <p>Đã điền: {report.filled.join(", ")}.</p>}
          {colors && <p>Bảng màu: {colors}.</p>}
        </>
      )}
      {report.conflicts.length > 0 && (
        <div>
          <p className="font-medium">Các ô đang có giá trị khác với ảnh, AI giữ nguyên:</p>
          <ul className="mt-1 flex flex-col gap-1.5">
            {report.conflicts.map((c) => (
              <li key={c.field} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 flex-1">
                  {c.label}: đang là “{c.current}”, ảnh ghi “{c.found}”.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 bg-card px-2.5"
                  onClick={() => onTake(c)}
                >
                  Dùng theo ảnh
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-muted-foreground">Hãy xem lại các ô và bảng màu bên dưới rồi mới lưu.</p>
    </div>
  );
}

/**
 * Một dòng trong bảng màu của vải: ô màu, mã màu riêng của vải, tên màu. Dòng AI đọc từ ảnh thì sửa được tên
 * (và màu hiển thị, nếu là màu mới); dòng chọn từ danh sách màu thì tên cố định.
 */
function ColorRow({
  color: c,
  listed,
  twin,
  stock,
  problem,
  onChange,
  onRemove,
}: {
  color: FabricColor;
  /** Màu cùng tên trong danh sách màu dùng chung, nếu có */
  listed: PaletteColor | undefined;
  /** Màu có sẵn mang đúng tên AI đọc được nhưng trông khác, nên dòng này đã được đặt tên riêng */
  twin: PaletteColor | undefined;
  stock: number;
  problem: string | undefined;
  onChange: (patch: Partial<FabricColor>) => void;
  onRemove: () => void;
}) {
  const draft = c.hex !== undefined;
  const name = listed?.name ?? c.name.trim();
  // Enter trong các ô nhỏ này không lưu cả form khi mới gõ dở.
  const noSubmit = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") e.preventDefault();
  };
  return (
    <li
      className={cn(
        "flex flex-col gap-1 rounded-lg border bg-card py-1 pr-1 pl-2",
        problem && "border-destructive",
      )}
    >
      <div className="flex items-center gap-2">
        {draft && !listed ? (
          <input
            type="color"
            aria-label={`Màu hiển thị của ${name || "màu mới"}`}
            value={c.hex}
            onChange={(e) => onChange({ hex: e.target.value })}
            className="size-7 shrink-0 cursor-pointer rounded-md border border-input bg-card p-0.5"
          />
        ) : (
          <Swatch hex={listed?.hex ?? GRAY} className="size-7 rounded-md" />
        )}
        <TextInput
          aria-label={`Mã màu của ${name || "màu mới"} trong vải này`}
          title="Mã màu riêng của vải này, ví dụ số in trên thẻ màu"
          placeholder="Mã"
          className="h-8 w-14 shrink-0 px-1.5 text-center tabular-nums"
          value={c.code}
          onChange={(e) => onChange({ code: cleanColorCode(e.target.value) })}
          onKeyDown={noSubmit}
        />
        <span className="min-w-0 flex-1">
          {draft ? (
            <TextInput
              aria-label="Tên màu"
              placeholder="Tên màu"
              className="h-8 px-2 font-medium"
              value={c.name}
              onChange={(e) => onChange({ name: e.target.value })}
              onKeyDown={noSubmit}
            />
          ) : (
            <span className="block truncate font-medium">{name}</span>
          )}
          <span className="block truncate text-xs text-muted-foreground">
            {[
              draft ? (listed ? `Có sẵn ${colorCode(listed)}` : "Màu mới") : listed && colorCode(listed),
              c.original,
              stock > 0 && `kho ${stock} cây`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <Button
          type="button"
          variant="ghost"
          className="size-8 shrink-0"
          aria-label={`Bỏ màu ${name || "này"} khỏi bảng màu`}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </div>
      {twin && twin.name !== name && (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pb-1 text-xs text-muted-foreground">
          <span>Trên ảnh khác với màu</span>
          <Swatch hex={twin.hex} className="size-4" />
          <span>{twin.name} đang có.</span>
          <button
            type="button"
            className="font-medium text-primary underline-offset-3 outline-none hover:underline focus-visible:underline"
            onClick={() => onChange({ name: twin.name, twin: undefined })}
          >
            Dùng màu có sẵn
          </button>
        </div>
      )}
      {problem && <p className="pb-1 text-xs text-destructive">{problem}</p>}
    </li>
  );
}

function FabricForm({
  product,
  seed,
  close,
  onOpen,
}: {
  product: Product | null;
  /** Kết quả AI đã đọc ở hộp thêm vải, khi người nhập chuyển sang sửa mã vải đã có này */
  seed?: FabricScan;
  close: () => void;
  onOpen: (id: number, scan?: FabricScan) => void;
}) {
  const data = useData();
  // Giá nhập gõ bằng tệ, có thể lẻ (10,5), nên giữ dạng chữ tới lúc lưu.
  const seesCost = useSeesFabricCost();
  // Mở từ hộp thêm vải sang một mã đã có: gộp ngay kết quả AI vào thông tin đang có của mã này.
  const [start] = useState(() => {
    const before = product ? fabricInput(product) : blankFabric();
    const merged = seed ? mergeScan(data, before, seed, { cost: seesCost }) : null;
    return { before, form: merged?.form ?? before, report: merged?.report ?? null };
  });
  const costText = (f: FabricInput) => (f.costCny ? qtyNum(f.costCny) : "");
  const [form, setForm] = useState<FabricInput>(start.form);
  const [cost, setCost] = useState(() => costText(start.form));
  const [editing, setEditing] = useState<ColorEditTarget | null>(null);
  const [removing, setRemoving] = useState(false);
  // Ảnh chọn lúc thêm vải mới: vải chưa có trong bảng nên giữ tạm, bấm Thêm vải mới lưu.
  const [drafts, setDrafts] = useState<File[]>([]);
  const set = (patch: Partial<FabricInput>) =>
    setForm((f) => {
      const next = { ...f, ...patch };
      // Tên màu tự đặt theo mã vải ("Xanh ngọc W102-05") đi theo khi sửa mã vải.
      if (patch.code !== undefined && patch.code !== f.code)
        next.colors = next.colors.map((c) =>
          renameTwin(c, { fabric: f.code, code: c.code }, { fabric: next.code, code: c.code }),
        );
      return next;
    });
  const costCny = parseQty(cost);
  const fx = lastFxRate(data);
  const suppliers: PartyOption[] = partiesOf(data, "fabric").map((s) => ({ ...s, detail: s.note }));
  const usage = useUsageText(product);
  const use = product ? fabricUsage(data, product) : null;
  const used = !!use && use.rolls + use.imports + use.slips + use.orders > 0;
  const author = useSessionUser()?.displayName ?? "";
  // Giá đang gõ khác giá đã lưu: báo trước là lần lưu này sẽ ghi vào lịch sử giá.
  const repriced =
    !!product &&
    (form.price !== product.price || (form.price > 0 && form.per !== product.per));

  // --- AI đọc ảnh ---
  const [aiMode, setAiMode] = useAiMode();
  const ready = useAiReady();
  const aiOn = aiMode && ready === true;
  const [scanning, setScanning] = useState(false);
  const [report, setReport] = useState<ScanReport | null>(start.report);
  const [lastScan, setLastScan] = useState<FabricScan | null>(seed ?? null);
  // Form và những gì AI đã đọc ngay trước lần AI điền gần nhất, để hoàn tác.
  const [undo, setUndo] = useState<{
    form: FabricInput;
    cost: string;
    scan: FabricScan | null;
  } | null>(() => (seed ? { form: start.before, cost: costText(start.before), scan: null } : null));

  /**
   * Gộp một kết quả AI đọc vào form. `more`: lượt kế tiếp của cùng một lần đọc (nhiều ảnh chia thành nhiều lượt
   * gửi), nên báo cáo được cộng dồn và Hoàn tác vẫn đưa về trước lượt đầu. `restart`: đọc lại toàn bộ ảnh.
   */
  const applyScan = (scan: FabricScan, { more = false, restart = false } = {}) => {
    const typed = parseQty(cost);
    const base = { ...form, costCny: Number.isNaN(typed) ? form.costCny : typed };
    const merged = mergeScan(data, base, scan, { cost: seesCost });
    if (!(more && undo)) setUndo({ form, cost, scan: lastScan });
    setForm(merged.form);
    if (merged.form.costCny !== base.costCny) setCost(costText(merged.form));
    setReport(more && report ? joinReports(report, merged.report) : merged.report);
    // Giữ mọi thứ AI đã đọc trong hộp này (ảnh có thể được thêm làm nhiều lượt), để mang đủ sang mã vải đã có
    // khi người nhập chọn "Bổ sung vào".
    setLastScan(lastScan && !restart ? joinScans(lastScan, scan) : scan);
  };
  // AI trả lời sau vài chục giây: lúc đó phải gộp vào thứ đang có trên form, không phải thứ lúc bấm.
  const apply = useRef(applyScan);
  useEffect(() => {
    apply.current = applyScan;
  });
  // Ảnh chờ AI đọc. Ảnh chọn thêm trong lúc AI đang đọc thì xếp hàng đọc tiếp chứ không bỏ qua; mỗi lượt gửi
  // tối đa MAX_SCAN_IMAGES ảnh, nhiều hơn thì chia thành nhiều lượt.
  const queue = useRef<ScanSource[]>([]);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      // Đóng hộp thì không gửi các ảnh còn chờ nữa, để khỏi tốn credit cho kết quả không ai xem.
      alive.current = false;
      queue.current = [];
    };
  }, []);
  const [waiting, setWaiting] = useState(0);
  // Có ảnh AI không thấy thông tin vải (ảnh chụp cận mặt vải, ảnh mờ) trong lần đọc gần nhất.
  const [unread, setUnread] = useState(false);
  const runScan = async (sources: ScanSource[], restart = false) => {
    if (!sources.length) return;
    queue.current.push(...sources);
    if (busy.current) {
      setWaiting(queue.current.length);
      return;
    }
    busy.current = true;
    setScanning(true);
    setUnread(false);
    let read = 0;
    try {
      while (alive.current && queue.current.length) {
        const batch = queue.current.splice(0, MAX_SCAN_IMAGES);
        setWaiting(queue.current.length);
        try {
          const scan = await scanFabric(batch);
          if (!alive.current) break;
          apply.current(scan, { more: read > 0, restart: restart && read === 0 });
          read++;
        } catch (e) {
          // Ảnh không phải thẻ màu thì không có gì để điền: ghi nhận rồi đọc tiếp các ảnh còn chờ.
          if (e instanceof ApiError && e.body.code === "empty") {
            setUnread(true);
            continue;
          }
          // Lỗi khác (hết credit, sai khoá, mất mạng) thì các lượt sau cũng hỏng: dừng lại.
          queue.current = [];
          toast(e instanceof Error ? e.message : "AI chưa đọc được ảnh. Hãy thử lại.", "error");
        }
      }
    } finally {
      busy.current = false;
      setScanning(false);
      setWaiting(0);
    }
  };
  const takeFound = (c: ScanConflict) => {
    set(c.patch);
    if (c.patch.costCny !== undefined) setCost(qtyNum(c.patch.costCny));
    setReport(
      (r) =>
        r && { ...r, conflicts: r.conflicts.filter((x) => x !== c), filled: [...r.filled, c.label] },
    );
  };
  const undoScan = () => {
    if (!undo) return;
    setForm(undo.form);
    setCost(undo.cost);
    setLastScan(undo.scan);
    setUndo(null);
    setReport(null);
  };

  // --- Trùng mã vải ---
  const typedCode = form.code.trim();
  const clash = typedCode
    ? data.products.find((p) => p.id !== product?.id && fold(p.code) === fold(typedCode))
    : undefined;
  // Đang thêm vải mới mà mã đã có: chuyển sang sửa mã đó, mang theo ảnh vừa chọn và kết quả AI đã đọc.
  const carry = !product && (drafts.length > 0 || lastScan !== null);
  const openClash = () => {
    if (!clash) return;
    if (!product && drafts.length)
      void addPhotos(drafts, (d, ids) => addProductPhotos(d, clash.id, ids));
    onOpen(clash.id, product ? undefined : (lastScan ?? undefined));
  };

  // --- Bảng màu của vải ---
  const problems = colorProblems(data, form.colors);
  const setColor = (at: number, patch: Partial<FabricColor>) =>
    setForm((f) => ({
      ...f,
      colors: f.colors.map((c, i) => {
        if (i !== at) return c;
        const next = { ...c, ...patch };
        return patch.code === undefined
          ? next
          : renameTwin(next, { fabric: f.code, code: c.code }, { fabric: f.code, code: next.code });
      }),
    }));
  const addColor = (name: string) =>
    setForm((f) =>
      f.colors.some((c) => fold(c.name) === fold(name))
        ? f
        : { ...f, colors: [...f.colors, { name, code: "" }] },
    );
  const fresh = new Set(
    form.colors
      .filter((c) => c.hex !== undefined && c.name.trim() && !findColor(data, c.name))
      .map((c) => fold(c.name.trim())),
  ).size;

  const photoCount = product ? product.photos.length : drafts.length;
  const scanAll = () => void runScan(product ? product.photos : drafts, true);

  const submit = () => {
    if (seesCost && Number.isNaN(costCny))
      return toast("Giá nhập chưa đúng. Gõ số tệ, ví dụ 25 hoặc 25,5.", "error");
    if (problems.size)
      return toast(
        "Bảng màu còn dòng thiếu tên hoặc bị trùng (viền đỏ). Hãy sửa hoặc bỏ dòng đó rồi lưu.",
        "error",
      );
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
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h3 className="text-sm font-medium">Ảnh chi tiết ({photoCount})</h3>
              <ModeToggle
                ai={aiMode && ready !== false}
                disabled={ready === false}
                onChange={setAiMode}
              />
            </div>
            {product ? (
              <PhotoGallery
                className={PHOTO_GRID}
                title={[product.code, product.fabric].filter(Boolean).join(" · ")}
                photos={product.photos}
                onAdd={(d, ids) => addProductPhotos(d, product.id, ids)}
                onRemove={(d, id) => removeProductPhoto(d, product.id, id)}
                onPicked={(files) => {
                  if (aiOn) void runScan(files);
                }}
              />
            ) : (
              <PhotoDrafts
                className={PHOTO_GRID}
                files={drafts}
                onChange={(files) => {
                  const added = files.filter((f) => !drafts.includes(f));
                  setDrafts(files);
                  if (aiOn && added.length) void runScan(added);
                }}
              />
            )}
            <p className="text-sm text-muted-foreground">
              {aiOn &&
                "Thêm ảnh thẻ màu của nhà cung cấp, AI sẽ đọc rồi điền thông tin vải và bảng màu để bạn xem lại. "}
              {aiMode &&
                ready === false &&
                "AI chưa dùng được vì máy chủ chưa có khoá kie.ai (KIE_API_KEY trong tệp .env). "}
              {product
                ? "Ảnh lưu ngay khi thêm hoặc xoá, không cần bấm Lưu."
                : "Ảnh được lưu khi bấm Thêm vải."}
            </p>
            {aiOn &&
              (scanning ? (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm"
                >
                  <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
                  AI đang đọc ảnh, thường mất 10 đến 40 giây
                  {waiting > 0 && `, còn ${waiting} ảnh chờ đọc tiếp`}. Bạn vẫn nhập tiếp được.
                </p>
              ) : (
                photoCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 self-start"
                    onClick={scanAll}
                  >
                    <SparklesIcon />
                    {report ? "Đọc lại ảnh bằng AI" : "Đọc ảnh bằng AI"}
                  </Button>
                )
              ))}
            {aiOn && unread && !scanning && (
              <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                Có ảnh AI không thấy thông tin vải, ví dụ ảnh chụp cận mặt vải. Ảnh vẫn được giữ. Nếu đó là thẻ
                màu, hãy thử ảnh rõ hơn, chụp thẳng thẻ.
              </p>
            )}
            {report && (
              <ScanSummary
                report={report}
                canUndo={undo !== null}
                onTake={takeFound}
                onUndo={undoScan}
                onClose={() => setReport(null)}
              />
            )}
          </section>

          <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <Field label="Mã vải">
              {(id) => (
                <TextInput
                  id={id}
                  autoFocus={!product}
                  placeholder="Ví dụ TB-200"
                  aria-invalid={clash ? true : undefined}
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
          {clash && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-sm"
            >
              <span className="min-w-0 flex-1">
                Mã <b>{clash.code}</b> đã có trong bảng ({clash.fabric || "chưa có tên vải"}) nên
                chưa lưu được với mã này.{" "}
                {carry
                  ? "Đổi sang mã khác, hoặc bổ sung vào mã đã có: ảnh vừa chọn và phần AI đã đọc được mang sang, màu trùng mã không thêm lại."
                  : "Đổi sang mã khác, hoặc mở mã đã có để sửa."}
              </span>
              <Button type="button" variant="outline" className="h-9 bg-card" onClick={openClash}>
                {carry ? `Bổ sung vào ${clash.code}` : `Mở ${clash.code}`}
              </Button>
            </div>
          )}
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

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Bảng màu của vải ({form.colors.length})</h3>
            {form.colors.length === 0 ? (
              <p className="rounded-xl border border-dashed px-4 py-5 text-center text-muted-foreground">
                Chưa có màu nào. Tìm và chọn màu ở ô bên dưới
                {aiOn && ", hoặc thêm ảnh thẻ màu ở trên để AI điền"}.
              </p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Ô Mã là mã màu riêng của vải này, thường là số in trên thẻ màu (01, 02…). Trong một
                  mã vải, mỗi mã chỉ dùng cho một màu.
                  {fresh > 0 && ` ${fresh} màu mới sẽ được thêm vào Bảng màu chung khi lưu.`}
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {form.colors.map((c, i) => (
                    <ColorRow
                      // Dòng không có mã riêng; các ô trong dòng đều lấy giá trị từ form nên dùng vị trí làm khoá.
                      key={i}
                      color={c}
                      listed={findColor(data, c.name)}
                      // Vải này đã có dòng khác dùng màu có sẵn đó thì không gợi ý đổi về nữa.
                      twin={
                        c.twin && !form.colors.some((x) => x !== c && fold(x.name) === fold(c.twin!))
                          ? findColor(data, c.twin)
                          : undefined
                      }
                      stock={product ? colorStock(data, product, c.name) : 0}
                      problem={problems.get(i)}
                      onChange={(patch) => setColor(i, patch)}
                      onRemove={() => set({ colors: form.colors.filter((_, at) => at !== i) })}
                    />
                  ))}
                </ul>
              </>
            )}
            <ColorPicker
              up
              skip={form.colors.map((c) => c.name)}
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
