"use client";

import { useState } from "react";
import { cn } from "cn";
import {
  ArrowLeftRightIcon,
  CopyIcon,
  ReceiptIcon,
  TriangleAlertIcon,
  TruckIcon,
  WalletIcon,
} from "lucide-react";
import {
  Field,
  goldButton,
  MoneyInput,
  Picker,
  Swatch,
  TextInput,
  useLast,
} from "@/components/app/bits";
import { canvas, Chip, KeyFigure, Panel } from "@/components/app/panel";
import { PartyCombobox, type PartyOption } from "@/components/app/party-combobox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { colorHex } from "@/lib/colors";
import { orderLineColor } from "@/lib/fabrics";
import { money, num } from "@/lib/format";
import {
  billed,
  cnyMoney,
  lastFxRate,
  lineCny,
  orderCny,
  orderCost,
  orderLineText,
  orderShipping,
  parseQty,
  PAYER_LABEL,
  qtyNum,
  setOrderSupply,
  shipGroups,
} from "@/lib/orders";
import { orderEconomics } from "@/lib/profit";
import { attempt, useData } from "@/lib/store";
import { PARTY_LABEL, partiesOf, saveSupplier } from "@/lib/suppliers";
import { toast } from "@/lib/toast";
import type { Order, PartyKind, Payer } from "@/lib/types";

const PAYERS = (["shop", "customer"] as const).map((value) => ({ value, label: PAYER_LABEL[value] }));

/** Tỷ giá nhập lệch quá ngần này so với tỷ giá gần nhất thì nhắc kiểm tra lại. */
const FX_WARN = 0.05;

const cnyText = (n: number) => (n ? qtyNum(n) : "");

const RATE_STATES = [
  { final: false, label: "Tạm tính" },
  { final: true, label: "Đã chuyển tiền" },
];

/** Tổng phải trả một bên bằng tệ (số để so với bảng kê của họ) và bằng đồng; chưa đủ số để tính thì không hiện. */
function Owed({ label, cny, vnd }: { label: string; cny: number | null; vnd: number | null }) {
  if (cny === null || !vnd) return null;
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-muted/60 px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span>
        <b>{cnyMoney(cny)}</b> <span className="text-muted-foreground">= {money(vnd)}</span>
      </span>
    </p>
  );
}

/**
 * Ô nhập một giá tệ, ký hiệu ¥ nằm ngay trong ô để khỏi phải đọc lại đơn vị ở từng dòng. `total` là thành tiền bằng tệ
 * (số ký × giá), hiện dưới ô để đối soát với bên kia; null khi chưa đủ số để tính.
 */
function CnyInput({
  label,
  value,
  bad,
  total,
  onChange,
}: {
  label: string;
  value: string;
  bad: boolean;
  total: number | null;
  onChange: (value: string) => void;
}) {
  return (
    <span className="w-28 shrink-0 max-[22rem]:w-22">
      <span className="relative block">
        <TextInput
          aria-label={label}
          aria-invalid={bad || undefined}
          inputMode="decimal"
          placeholder="0"
          className="h-11 pr-7 text-right font-semibold md:h-10"
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value)}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-muted-foreground"
        >
          ¥
        </span>
      </span>
      {total !== null && (
        <span className="mt-1 block text-right font-medium whitespace-nowrap">
          = {cnyMoney(total)}
        </span>
      )}
    </span>
  );
}

/**
 * Chốt nhà cung cấp, giá nhập, đơn vị vận chuyển, cước vận chuyển và tỷ giá cho đơn, làm sau khi đơn đã lên.
 * Giá nhập và cước đều nhập bằng tệ; giá nhập theo từng màu, cước theo từng mã vải.
 */
export function SupplyDialog({ order, onClose }: { order: Order | null; onClose: () => void }) {
  const shown = useLast(order);
  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg lg:max-w-5xl"
        bodyClassName="flex flex-col gap-0 overflow-hidden p-0 max-md:pt-0"
      >
        {shown && <SupplyForm key={shown.id} order={shown} close={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function SupplyForm({ order, close }: { order: Order; close: () => void }) {
  const data = useData();
  const lastFx = lastFxRate(data, order.id);
  const [supplierId, setSupplierId] = useState(order.supplierId);
  const [payer, setPayer] = useState<Payer>(order.payer);
  const [carrierId, setCarrierId] = useState(order.carrierId);
  const [cny, setCny] = useState(() => order.lines.map((l) => cnyText(l.costCny)));
  // Cước ghi theo mã vải: các dòng cùng mã (khác màu) dùng chung một ô cước.
  const groups = shipGroups(order.lines);
  const [ship, setShip] = useState(() =>
    groups.map((g) => cnyText(g.lines.map((i) => order.lines[i].shipCny).find((c) => c > 0) ?? 0)),
  );
  const [fx, setFx] = useState(order.fxRate || lastFx);
  const [fxFinal, setFxFinal] = useState(order.fxFinal);
  const [other, setOther] = useState(order.otherCost);
  const suppliers: PartyOption[] = partiesOf(data, "fabric").map((s) => ({ ...s, detail: s.note }));
  const carriers: PartyOption[] = partiesOf(data, "shipping").map((s) => ({ ...s, detail: s.note }));

  /** Thêm ngay một nhà cung cấp hoặc đơn vị vận chuyển theo tên đang gõ trong ô chọn, rồi chọn luôn bên đó. */
  const addParty = (kind: PartyKind, query: string, pick: (id: number) => void) => {
    const { one } = PARTY_LABEL[kind];
    const name = query.trim();
    if (!name) return toast(`Gõ tên ${one} vào ô rồi chọn Thêm.`, "error");
    const made = attempt((d) => saveSupplier(d, null, { name, phone: "", note: "", kind }));
    if (!made) return;
    pick(made.id);
    toast(`Đã thêm ${one} ${made.name}.`);
  };

  const costs = cny.map((t) => parseQty(t));
  const bad = costs.some((c) => Number.isNaN(c));
  const readCosts = costs.map((c) => (Number.isNaN(c) ? 0 : c));
  const rates = ship.map((t) => parseQty(t ?? ""));
  const badShip = rates.some((c) => Number.isNaN(c));
  // Cước của từng dòng, lấy theo nhóm mã vải của dòng đó.
  const readShips = order.lines.map((_, i) => {
    const rate = rates[groups.findIndex((g) => g.lines.includes(i))];
    return Number.isNaN(rate) || rate === undefined ? 0 : rate;
  });
  const hasShip = readShips.some((c) => c > 0);

  // Xem trước lãi trên bản nháp của đơn, chưa ghi vào sổ.
  const draft: Order = {
    ...order,
    fxRate: fx,
    fxFinal,
    otherCost: other,
    lines: order.lines.map((l, i) => ({
      ...(readCosts[i] > 0
        ? { ...l, costCny: readCosts[i], cost: Math.round(readCosts[i] * fx) }
        : l.costCny > 0
          ? { ...l, costCny: 0, cost: 0 }
          : l),
      shipCny: readShips[i],
    })),
  };
  const eco = orderEconomics(data, draft, { strict: true });
  const filled = readCosts.filter((c) => c > 0).length;
  const toVnd = (c: number) => (c > 0 && fx > 0 ? Math.round(c * fx) : 0);
  const margin = eco.margin === null ? "" : `${(eco.margin * 100).toFixed(1).replace(".", ",")}%`;
  const profitText =
    eco.profit !== null
      ? money(eco.profit)
      : eco.missing === "qty"
        ? "Chờ số ký thực về"
        : "Chưa tính được";
  const drift = lastFx > 0 && fx > 0 ? Math.abs(fx - lastFx) / lastFx : 0;

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (bad) return toast("Giá nhập tệ chưa đúng. Ví dụ 26 hoặc 26,5.", "error");
        if (badShip) return toast("Cước vận chuyển tệ chưa đúng. Ví dụ 2 hoặc 2,5.", "error");
        const ok = attempt((d) => {
          setOrderSupply(d, order.id, {
            supplierId,
            payer,
            costsCny: readCosts,
            carrierId,
            shipsCny: readShips,
            fxRate: fx,
            fxFinal,
            otherCost: other,
          });
          return true;
        });
        if (!ok) return;
        toast(`Đã lưu giá nhập, cước vận chuyển và tỷ giá của ${order.no}.`);
        close();
      }}
    >
      <DialogHeader className="border-b p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">Chốt giá nhập, {order.no}</DialogTitle>
        <DialogDescription>
          Giá nhập và cước đều ghi bằng tệ (¥), phần mềm tự đổi ra đồng.
        </DialogDescription>
      </DialogHeader>
      <div
        className={cn(
          canvas,
          "grid min-h-0 grid-cols-1 items-start gap-4 overflow-y-auto overscroll-contain p-4 max-md:gap-2.5 max-md:p-2.5 lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr]",
        )}
      >
        <Panel title="Tỷ giá" icon={ArrowLeftRightIcon}>
          <label className="flex items-center gap-2.5 font-medium">
            <span className="shrink-0">1 ¥ =</span>
            <MoneyInput
              aria-label="Tỷ giá, đồng cho 1 ¥"
              value={fx}
              onChange={setFx}
              className="h-11 min-w-0 flex-1 font-semibold md:h-10"
            />
            <span className="shrink-0">đồng</span>
          </label>
          {drift > FX_WARN ? (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">
              Lệch {Math.round(drift * 100)}% so với lần gần nhất ({num(lastFx)} đ/¥). Kiểm tra lại
              trước khi lưu.
            </p>
          ) : (
            !order.fxRate &&
            lastFx > 0 && (
              <p className="text-muted-foreground">Điền sẵn theo lần gần nhất, sửa nếu khác.</p>
            )
          )}
          <div>
            <div
              role="radiogroup"
              aria-label="Tỷ giá này là"
              className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            >
              {RATE_STATES.map((x) => (
                <label
                  key={x.label}
                  className={cn(
                    "flex min-h-9 cursor-pointer items-center justify-center rounded-md px-2 text-center font-medium transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    fxFinal === x.final
                      ? "bg-card text-primary shadow-xs ring-1 ring-foreground/8"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name="fx-state"
                    className="sr-only"
                    checked={fxFinal === x.final}
                    onChange={() => setFxFinal(x.final)}
                  />
                  {x.label}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-muted-foreground">
              {fxFinal
                ? "Đây là tỷ giá lúc chuyển tiền thật cho bên Trung."
                : "Khi chuyển tiền xong, quay lại ghi tỷ giá thật."}
            </p>
          </div>
        </Panel>

        <Panel
          title="Giá nhập và cước"
          icon={WalletIcon}
          className="lg:col-start-2 lg:row-span-3 lg:row-start-1"
          aside={
            <Chip tone={filled === order.lines.length ? "good" : "plain"}>
              Đã ghi {filled}/{order.lines.length} màu
            </Chip>
          }
        >
          {groups.map((g, at) => {
            const shipCny = Number.isNaN(rates[at]) ? 0 : (rates[at] ?? 0);
            const shipVnd = toVnd(shipCny);
            const name = g.product || "Chưa ghi mã vải";
            // Các màu của một mã thường cùng giá: có một màu đã ghi thì điền giúp những màu còn trống.
            const first = g.lines.find((i) => readCosts[i] > 0);
            // Cước của mã cộng trên các màu; còn màu chưa có số ký thì chưa ra tổng.
            const freight = orderCny({ lines: g.lines.map((i) => draft.lines[i]) }, "shipping");
            const weight = g.lines.reduce((n, i) => n + (billed(order.lines[i]) ?? 0), 0);
            const blank = g.lines.filter((i) => !cny[i].trim());
            return (
              <div key={at} className="overflow-hidden rounded-lg ring-1 ring-border">
                <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-secondary/60 px-3 py-1.5">
                  <h4 className="min-w-0 font-semibold wrap-anywhere text-primary">
                    {name}{" "}
                    <span className="font-normal text-muted-foreground">
                      {g.lines.length} màu, giá theo {g.per}
                    </span>
                  </h4>
                  {first !== undefined && blank.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 bg-card md:h-8"
                      onClick={() =>
                        setCny((all) => all.map((x, j) => (blank.includes(j) ? all[first] : x)))
                      }
                    >
                      <CopyIcon />
                      Điền {cny[first]} ¥ cho {blank.length} màu còn trống
                    </Button>
                  )}
                </div>
                <ul className="divide-y">
                  {g.lines.map((i) => {
                    const l = order.lines[i];
                    const color = orderLineColor(data, l) || "Chưa ghi màu";
                    // Đơn cũ ghi giá nhập bằng đồng thì giữ giá đó tới khi có giá tệ.
                    const legacy = l.costCny === 0 && l.cost > 0 && readCosts[i] === 0;
                    const fabric = legacy ? l.cost : toVnd(readCosts[i]);
                    const landed = fabric > 0 ? fabric + shipVnd : 0;
                    const amount = l.unit === l.per ? null : billed(l);
                    const loss = landed > 0 && l.price > 0 && landed > l.price;
                    return (
                      <li key={i} className="flex items-center justify-between gap-3 py-2 pr-2 pl-3">
                        <span className="flex min-w-0 items-start gap-2.5">
                          <Swatch hex={colorHex(data, l.color)} className="mt-0.5 size-4.5" />
                          <span className="min-w-0">
                            <span className="font-medium wrap-anywhere">{color}</span>
                            <span className="block text-muted-foreground">
                              {orderLineText({ ...l, product: "", color: "" }) || "Chưa ghi số lượng"}
                              {amount && `, ${qtyNum(amount)} ${l.per}`}
                              {l.price > 0 && (
                                <>
                                  , <span className="whitespace-nowrap">bán {num(l.price)} đ</span>
                                </>
                              )}
                            </span>
                            {landed > 0 && (
                              <span
                                className={cn(
                                  "block",
                                  loss ? "font-medium text-destructive" : "text-primary",
                                )}
                              >
                                {loss && (
                                  <TriangleAlertIcon
                                    aria-hidden
                                    className="mr-1 inline size-3.5 align-[-0.15em]"
                                  />
                                )}
                                <span className="whitespace-nowrap">
                                  Vốn {num(landed)} đ/{l.per}
                                </span>
                                {loss && ", cao hơn giá bán"}
                              </span>
                            )}
                            {legacy && (
                              <span className="block text-muted-foreground">
                                Theo giá nhập ghi bằng đồng trước đây
                              </span>
                            )}
                          </span>
                        </span>
                        <CnyInput
                          label={`Giá nhập tệ ${[l.product, color].filter(Boolean).join(", ")}`}
                          value={cny[i]}
                          bad={Number.isNaN(costs[i])}
                          total={lineCny(draft.lines[i], "fabric")}
                          onChange={(v) => setCny((all) => all.map((x, j) => (j === i ? v : x)))}
                        />
                      </li>
                    );
                  })}
                  <li className="flex items-center justify-between gap-3 bg-muted/60 py-2 pr-2 pl-3">
                    <span className="flex min-w-0 items-start gap-2.5">
                      <TruckIcon aria-hidden className="mt-0.5 size-4.5 shrink-0 text-primary" />
                      <span className="min-w-0">
                        <span className="font-medium">Cước vận chuyển</span>
                        <span className="block text-muted-foreground">
                          {g.lines.length > 1 && `Chung cho ${g.lines.length} màu`}
                          {g.lines.length > 1 && freight !== null && `, ${qtyNum(weight)} ${g.per}`}
                          {g.lines.length > 1 && shipVnd > 0 && ", "}
                          {shipVnd > 0 && (
                            <span className="whitespace-nowrap">
                              {num(shipVnd)} đ/{g.per}
                            </span>
                          )}
                          {g.lines.length === 1 && shipVnd === 0 && "Để trống nếu không có"}
                        </span>
                      </span>
                    </span>
                    <CnyInput
                      label={`Cước vận chuyển tệ ${name}`}
                      value={ship[at] ?? ""}
                      bad={Number.isNaN(rates[at])}
                      total={freight}
                      onChange={(v) =>
                        setShip((all) => groups.map((_, j) => (j === at ? v : (all[j] ?? ""))))
                      }
                    />
                  </li>
                </ul>
              </div>
            );
          })}
          <p className="text-muted-foreground">Vốn = giá nhập cộng cước, chưa gồm chi phí khác.</p>
        </Panel>

        <Panel title="Mua và vận chuyển" icon={TruckIcon} className="lg:col-start-1">
          <Field
            label="Nhà cung cấp"
            hint={supplierId === null ? "Để trống nếu lấy hàng có sẵn trong kho." : undefined}
          >
            {(id) => (
              <PartyCombobox
                id={id}
                items={suppliers}
                value={supplierId}
                onChange={setSupplierId}
                onCreate={(query) => addParty("fabric", query, setSupplierId)}
                createLabel="Thêm nhà cung cấp mới"
                placeholder="Gõ tên để tìm hoặc thêm"
              />
            )}
          </Field>
          {supplierId !== null && (
            <Field label="Tiền vải trả nhà cung cấp">
              {(id) => <Picker id={id} value={payer} options={PAYERS} onChange={setPayer} />}
            </Field>
          )}
          <Owed label="Tiền vải" cny={orderCny(draft, "fabric")} vnd={orderCost(draft)} />
          <Field label="Đơn vị vận chuyển">
            {(id) => (
              <PartyCombobox
                id={id}
                items={carriers}
                value={carrierId}
                onChange={setCarrierId}
                onCreate={(query) => addParty("shipping", query, setCarrierId)}
                createLabel="Thêm đơn vị vận chuyển"
                placeholder="Gõ tên để tìm hoặc thêm"
              />
            )}
          </Field>
          <Owed
            label="Tiền cước"
            cny={orderCny(draft, "shipping")}
            vnd={orderShipping(data, draft)}
          />
          {carrierId === null && hasShip && (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">
              Đã ghi cước thì cần chọn đơn vị vận chuyển mới lưu được.
            </p>
          )}
        </Panel>

        <Panel title="Lãi tạm tính" icon={ReceiptIcon} className="lg:col-start-1">
          <Field label="Chi phí khác của đơn (đ)" hint="Thuế, phí chuyển tiền… Không ghi nợ cho bên nào.">
            {(id) => (
              <MoneyInput id={id} value={other} onChange={setOther} className="h-11 md:h-10" />
            )}
          </Field>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-t pt-3">
            <dt className="text-muted-foreground">Doanh thu</dt>
            <dd className="text-right">
              {eco.revenue === null ? "Chưa đủ giá bán" : money(eco.revenue)}
            </dd>
            <dt className="text-muted-foreground">Tiền vải</dt>
            <dd className="text-right">
              {eco.cost === null ? "Chưa đủ giá nhập" : `−${money(eco.cost)}`}
            </dd>
            {eco.shipping > 0 && (
              <>
                <dt className="text-muted-foreground">Cước vận chuyển</dt>
                <dd className="text-right">−{money(eco.shipping)}</dd>
              </>
            )}
            {other > 0 && (
              <>
                <dt className="text-muted-foreground">Chi phí khác</dt>
                <dd className="text-right">−{money(other)}</dd>
              </>
            )}
          </dl>
          <KeyFigure
            label={eco.profit !== null && eco.profit < 0 ? "Lỗ" : "Lãi"}
            note={margin && `${margin} doanh thu`}
            tone={eco.profit === null ? "info" : eco.profit < 0 ? "due" : "good"}
            value={
              eco.profit === null ? (
                <span className="text-sm font-semibold">{profitText}</span>
              ) : (
                money(Math.abs(eco.profit))
              )
            }
          />
          {eco.estimated && (
            <p className="text-muted-foreground">
              Đơn đặt theo cây, số ký tính ước lượng theo cây đã nhập trước đây.
            </p>
          )}
        </Panel>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 py-3">
        <p className="min-w-0">
          <span className="block text-muted-foreground">Lãi tạm tính</span>
          <b
            className={cn(
              eco.profit === null
                ? "font-medium"
                : cn("text-base", eco.profit < 0 ? "text-destructive" : "text-success"),
            )}
          >
            {profitText}
          </b>
          {margin && <span className="text-muted-foreground"> ({margin})</span>}
        </p>
        <span className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" className="h-10 max-sm:hidden" onClick={close}>
            Huỷ
          </Button>
          <Button type="submit" className={cn(goldButton, "h-11 px-5 sm:h-10")}>
            Lưu giá
          </Button>
        </span>
      </div>
    </form>
  );
}
