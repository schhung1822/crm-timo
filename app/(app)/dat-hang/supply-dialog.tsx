"use client";

import { useState } from "react";
import { cn } from "cn";
import { Field, goldButton, MoneyInput, Picker, TextInput, useLast } from "@/components/app/bits";
import { PartyCombobox, type PartyOption } from "@/components/app/party-combobox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { orderLineColor } from "@/lib/fabrics";
import { money, num } from "@/lib/format";
import {
  lastFxRate,
  orderLineText,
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

/**
 * Chốt nhà cung cấp, giá nhập, đơn vị vận chuyển, cước vận chuyển và tỷ giá cho đơn, làm sau khi đơn đã lên.
 * Giá nhập và cước đều nhập bằng tệ; giá nhập theo từng màu, cước theo từng mã vải.
 */
export function SupplyDialog({ order, onClose }: { order: Order | null; onClose: () => void }) {
  const shown = useLast(order);
  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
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
          Nhân viên bán hàng không cần điền. Kế toán hoặc chủ xưởng ghi sau khi xác nhận đơn với
          nhà cung cấp. Giá nhập và cước vận chuyển đều nhập bằng tệ (¥).
        </DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        <Field
          label="Nhà cung cấp"
          hint={
            supplierId === null
              ? "Để trống nếu lấy hàng có sẵn trong kho. Nhà cung cấp chưa có thì gõ tên rồi chọn Thêm."
              : undefined
          }
        >
          {(id) => (
            <PartyCombobox
              id={id}
              items={suppliers}
              value={supplierId}
              onChange={setSupplierId}
              onCreate={(query) => addParty("fabric", query, setSupplierId)}
              createLabel="Thêm nhà cung cấp mới"
              placeholder="Gõ tên để tìm"
            />
          )}
        </Field>
        {supplierId !== null && (
          <Field label="Tiền vải trả nhà cung cấp">
            {(id) => <Picker id={id} value={payer} options={PAYERS} onChange={setPayer} />}
          </Field>
        )}
        <Field
          label="Đơn vị vận chuyển"
          hint={
            carrierId !== null
              ? undefined
              : hasShip
                ? "Đã ghi cước thì cần chọn đơn vị vận chuyển, để cước vào công nợ vận chuyển."
                : "Để trống nếu đơn không có cước. Đơn vị chưa có thì gõ tên rồi chọn Thêm."
          }
        >
          {(id) => (
            <PartyCombobox
              id={id}
              items={carriers}
              value={carrierId}
              onChange={setCarrierId}
              onCreate={(query) => addParty("shipping", query, setCarrierId)}
              createLabel="Thêm đơn vị vận chuyển"
              placeholder="Gõ tên để tìm"
            />
          )}
        </Field>

        <section className="flex flex-col gap-2 rounded-xl border p-3">
          <Field
            label="Tỷ giá (đồng cho 1 ¥)"
            hint={
              order.fxRate
                ? undefined
                : `Điền sẵn tỷ giá gần nhất ${num(lastFx)} đ/¥. Sửa nếu khác.`
            }
          >
            {(id) => <MoneyInput id={id} value={fx} onChange={setFx} />}
          </Field>
          {drift > FX_WARN && (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">
              Tỷ giá lệch {Math.round(drift * 100)}% so với lần gần nhất ({num(lastFx)} đ/¥). Kiểm
              tra lại trước khi lưu.
            </p>
          )}
          <label className="flex min-h-10 items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-1 size-4 shrink-0 accent-[var(--color-primary)]"
              checked={fxFinal}
              onChange={(e) => setFxFinal(e.target.checked)}
            />
            <span>
              Đây là tỷ giá đã chuyển tiền thật
              <span className="block text-sm text-muted-foreground">
                Chưa tích thì lãi ghi là tạm tính. Khi chuyển tiền cho bên Trung, quay lại sửa tỷ
                giá thực tế và tích ô này.
              </span>
            </span>
          </label>
        </section>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Giá nhập và cước vận chuyển (¥)</legend>
          <p className="text-sm text-muted-foreground">
            Giá nhập ghi cho từng màu, cước vận chuyển ghi một lần cho cả mã vải. Cả hai quy ra đồng
            theo tỷ giá ở trên.
          </p>
          {groups.map((g, at) => {
            const rate = Number.isNaN(rates[at]) ? 0 : rates[at];
            const shipVnd = rate > 0 && fx > 0 ? Math.round(rate * fx) : 0;
            const name = g.product || "Chưa ghi mã vải";
            return (
              <div key={at} className="overflow-hidden rounded-lg border">
                {g.lines.map((i) => {
                  const l = order.lines[i];
                  const legacy = l.costCny === 0 && l.cost > 0;
                  const vnd = readCosts[i] > 0 && fx > 0 ? Math.round(readCosts[i] * fx) : 0;
                  const label = [l.product, orderLineColor(data, l)].filter(Boolean).join(", ");
                  return (
                    <label key={i} className="flex items-center justify-between gap-3 border-b p-2.5">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{label}</span>
                        <span className="block text-muted-foreground">
                          {orderLineText({ ...l, product: "", color: "" }) || "Chưa ghi số lượng"},
                          giá nhập ¥/{l.per}
                        </span>
                        {vnd > 0 && (
                          <span className="block text-primary">
                            = {num(vnd)} đ/{l.per}
                          </span>
                        )}
                        {legacy && readCosts[i] === 0 && (
                          <span className="block text-muted-foreground">
                            Đang ghi {num(l.cost)} đ/{l.per} (nhập bằng đồng, trước khi có giá tệ)
                          </span>
                        )}
                      </span>
                      <TextInput
                        aria-label={`Giá nhập tệ ${label}`}
                        inputMode="decimal"
                        placeholder="0"
                        className="w-24 shrink-0 text-right"
                        value={cny[i]}
                        onChange={(e) =>
                          setCny((all) => all.map((x, j) => (j === i ? e.target.value : x)))
                        }
                      />
                    </label>
                  );
                })}
                <label className="flex items-center justify-between gap-3 bg-muted/60 p-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">Cước vận chuyển {name}</span>
                    <span className="block text-muted-foreground">
                      {g.lines.length > 1 ? `Chung cho ${g.lines.length} màu, ` : ""}cước ¥/{g.per}
                    </span>
                    {shipVnd > 0 && (
                      <span className="block text-primary">
                        = {num(shipVnd)} đ/{g.per}
                      </span>
                    )}
                  </span>
                  <TextInput
                    aria-label={`Cước vận chuyển tệ ${name}`}
                    inputMode="decimal"
                    placeholder="0"
                    className="w-24 shrink-0 text-right"
                    value={ship[at] ?? ""}
                    onChange={(e) =>
                      setShip((all) => groups.map((_, j) => (j === at ? e.target.value : (all[j] ?? ""))))
                    }
                  />
                </label>
              </div>
            );
          })}
        </fieldset>

        <Field
          label="Chi phí khác của đơn (đ)"
          hint="Thuế, phí chuyển tiền... Tính vào giá vốn, không ghi vào công nợ của bên nào. Cước vận chuyển thì ghi ở trên."
        >
          {(id) => <MoneyInput id={id} value={other} onChange={setOther} />}
        </Field>

        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xl bg-muted/60 p-3">
          <dt className="text-muted-foreground">Doanh thu</dt>
          <dd className="text-right">{eco.revenue === null ? "Chưa đủ giá bán" : money(eco.revenue)}</dd>
          <dt className="text-muted-foreground">Tiền vải</dt>
          <dd className="text-right">{eco.cost === null ? "Chưa đủ giá nhập" : money(eco.cost)}</dd>
          {eco.shipping > 0 && (
            <>
              <dt className="text-muted-foreground">Cước vận chuyển</dt>
              <dd className="text-right">{money(eco.shipping)}</dd>
            </>
          )}
          {other > 0 && (
            <>
              <dt className="text-muted-foreground">Chi phí khác</dt>
              <dd className="text-right">{money(other)}</dd>
            </>
          )}
          <dt className="font-semibold">Lãi tạm tính</dt>
          <dd className="text-right font-semibold">
            {eco.profit === null
              ? eco.missing === "qty"
                ? "Chờ số ký thực về"
                : "Chưa tính được"
              : `${money(eco.profit)}${eco.margin !== null ? ` (${(eco.margin * 100).toFixed(1).replace(".", ",")}%)` : ""}`}
          </dd>
          {eco.estimated && (
            <dd className="col-span-2 text-sm text-muted-foreground">
              Đơn đặt theo cây, số ký tính ước lượng theo cây đã nhập trước đây.
            </dd>
          )}
        </dl>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t bg-muted/50 p-4 sm:flex sm:justify-end">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={close}>
          Huỷ
        </Button>
        <Button type="submit" className={cn(goldButton, "h-11 sm:h-10")}>
          Lưu
        </Button>
      </div>
    </form>
  );
}
