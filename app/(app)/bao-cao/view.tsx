"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { useCanSee, useOwnDebts } from "@/components/app/access";
import { Empty, PageTitle, Picker } from "@/components/app/bits";
import {
  BarList,
  Figure,
  Figures,
  MoneyFigure,
  MonthColumns,
  MonthRibbon,
  type DayPoint,
  type MonthPoint,
} from "@/components/app/charts";
import { DocumentDialog, type DocRef } from "@/components/app/documents";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { colorCode, findColor } from "@/lib/colors";
import {
  addMonths,
  compactMoney,
  date,
  fold,
  kg,
  money,
  month,
  num,
  sumKg,
  today,
} from "@/lib/format";
import { awaitingPayment, isWaiting, orderReady, orderTotal } from "@/lib/orders";
import { manyBranches, manyWarehouses, orderBranch, warehouseSpread } from "@/lib/places";
import { orderEconomics, profitIndex } from "@/lib/profit";
import {
  daysSince,
  KIND_LABEL,
  LATE_DAYS,
  lateCustomers,
  ledger,
  lineNet,
  lineTotal,
  slipNet,
  slipRolls,
  type DocKind,
} from "@/lib/queries";
import { useData, useSessionUser } from "@/lib/store";
import { payable } from "@/lib/suppliers";
import { ProfitSection, SalesSection } from "./profit-card";

type Row = { name: string; kg: number; total: number };

/** Cộng dồn theo tên rồi xếp từ lớn đến nhỏ. */
function rank(rows: Row[]) {
  const map = new Map<string, Row>();
  for (const r of rows) {
    const x = map.get(r.name);
    map.set(r.name, x ? { ...x, kg: sumKg([x.kg, r.kg]), total: x.total + r.total } : r);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

/** Số dòng tối đa của mỗi danh sách so sánh. */
const TOP = 5;

/** Số chứng từ hiện sẵn trước khi bấm xem tất cả. */
const DOCS = 5;

/** Số tháng tối đa trên biểu đồ cột. */
const SPAN = 6;

/** Từng ngày trong tháng, cộng dồn giá trị hàng xuất; tháng này thì dừng ở hôm nay. */
function days(ym: string, slips: { date: string; total: number }[]): DayPoint[] {
  const now = today();
  const length = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const last = ym === now.slice(0, 7) ? Number(now.slice(8, 10)) : length;
  let total = 0;
  return Array.from({ length: last }, (_, i) => {
    const day = String(i + 1).padStart(2, "0");
    const mine = slips.filter((s) => s.date === `${ym}-${day}`);
    const sum = mine.reduce((n, s) => n + s.total, 0);
    total += sum;
    return {
      label: `${day}/${ym.slice(5, 7)}`,
      total,
      day: sum,
      count: mine.length,
    };
  });
}

export function ReportView() {
  const data = useData();
  // Giá nhập và lãi chỉ cho người xem được mục Nhà cung cấp.
  const sees = useCanSee();
  const canSeeCost = sees("suppliers");
  const [ym, setYm] = useState(() => today().slice(0, 7));
  // Người chỉ thấy đơn của mình thì số theo chi nhánh không đủ, nên không hiện.
  const ownOnly = !!useSessionUser()?.ownOrdersOnly;
  const [doc, setDoc] = useState<DocRef | null>(null);
  useLayoutEffect(() => () => setDoc(null), []);
  // Tháng đang mở hết danh sách chứng từ; đổi tháng thì tự gọn lại.
  const [openDocs, setOpenDocs] = useState<string | null>(null);

  const months = [
    ...new Set([
      today().slice(0, 7),
      ym,
      ...[...data.slips, ...data.receipts, ...data.returns, ...data.orders].map((x) =>
        x.date.slice(0, 7),
      ),
    ]),
  ]
    .sort()
    .reverse();
  const inMonth = (x: { date: string }) => x.date.startsWith(ym);
  const index = profitIndex(data);
  const nameOf = (id: number) => data.customers.find((c) => c.id === id)?.name ?? "Khách đã xoá";

  const slips = data.slips.filter(inMonth);
  const receipts = data.receipts.filter(inMonth);
  const returns = data.returns.filter(inMonth);
  const sold = slips.reduce((n, s) => n + s.total, 0);
  const soldKg = sumKg(slips.map(slipNet));
  const paid = receipts.reduce((n, r) => n + r.amount, 0);
  const back = returns.reduce((n, r) => n + r.amount, 0);

  // Ba số liệu dưới đây là tình hình lúc này, không theo tháng đang chọn.
  const inStock = data.rolls.filter((r) => r.slipId === null);
  const uncosted = inStock.filter((r) => !r.cost).length;
  const stockValue = inStock.reduce((n, r) => n + Math.round(r.kg * r.cost), 0);
  // Đơn mà kho đã có sẵn hàng thì không phải chờ nhà cung cấp.
  const waiting = data.orders
    .filter((o) => isWaiting(o) && !orderReady(data, o))
    .sort((a, b) => a.date.localeCompare(b.date));
  const late = lateCustomers(data, useOwnDebts());

  const lateTotal = late.reduce((n, r) => n + r.balance, 0);
  const held = inStock.filter((r) => r.orderId !== null).length;
  const stockByFabric = data.products
    .map((p) => {
      const rolls = inStock.filter((r) => r.productId === p.id);
      return {
        id: p.id,
        name: `${p.code} ${p.fabric}`,
        rolls: rolls.length,
        kg: sumKg(rolls.map((r) => r.kg)),
        value: rolls.reduce((n, r) => n + Math.round(r.kg * r.cost), 0),
      };
    })
    .filter((x) => x.rolls > 0)
    .sort((a, b) => b.value - a.value || b.kg - a.kg);

  // Theo màu trong Danh sách màu: tên hiện kèm mã để đối chiếu với Bảng thông tin vải.
  const colorName = (name: string) => {
    const c = findColor(data, name);
    return c ? `${colorCode(c)} ${c.name}` : name || "Không ghi màu";
  };
  const stockByColor = [
    ...inStock
      .reduce((map, r) => {
        const key = fold(r.color);
        const x = map.get(key) ?? { name: r.color, rolls: 0, kg: 0 };
        map.set(key, { ...x, rolls: x.rolls + 1, kg: sumKg([x.kg, r.kg]) });
        return map;
      }, new Map<string, { name: string; rolls: number; kg: number }>())
      .values(),
  ].sort((a, b) => b.kg - a.kg);
  const orderedByColor = (name: string) =>
    data.orders.filter(
      (o) =>
        o.stage !== "done" &&
        !awaitingPayment(data, o) &&
        o.lines.some((l) => fold(l.color) === fold(name)),
    ).length;

  // Biểu đồ cột kết thúc ở tháng này, trừ khi đang xem tháng cũ hơn khoảng đó.
  const current = today().slice(0, 7);
  const lastMonth = ym < addMonths(current, 1 - SPAN) ? ym : current;
  const trend: MonthPoint[] = Array.from({ length: SPAN }, (_, i) => {
    const m = addMonths(lastMonth, i + 1 - SPAN);
    return {
      ym: m,
      tick: `T${Number(m.slice(5, 7))}`,
      label: month(m),
      a: data.slips.filter((x) => x.date.startsWith(m)).reduce((n, x) => n + x.total, 0),
      b: data.receipts.filter((x) => x.date.startsWith(m)).reduce((n, x) => n + x.amount, 0),
    };
  });

  const first = trend.findIndex((p) => p.a || p.b || p.ym === ym);
  const shown = trend.slice(Math.max(0, Math.min(first, SPAN - 3)));

  const docs = [
    ...slips.map((s) => ({ kind: "slip" as DocKind, ...s, delta: s.total })),
    ...receipts.map((r) => ({
      kind: "receipt" as DocKind,
      ...r,
      delta: -r.amount,
    })),
    ...returns.map((r) => ({
      kind: "return" as DocKind,
      ...r,
      delta: -r.amount,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  // Dòng diễn giải của từng chứng từ lấy từ sổ nợ, để hai nơi luôn nói giống nhau.
  const details = new Map(
    data.customers.flatMap((c) => ledger(data, c).map((e) => [e.id, e.detail] as const)),
  );

  return (
    <>
      <PageTitle title="Báo cáo" />

      <h2 className="mb-2 font-semibold">Hôm nay</h2>
      <div className="grid gap-3 lg:grid-cols-3">
        <Figures className="grid-cols-2">
          <MoneyFigure label="Giá trị tồn kho" value={stockValue} />
          <Figure
            label="Cây trong kho"
            value={inStock.length}
            title={kg(sumKg(inStock.map((r) => r.kg)))}
          />
          <Figure label="Đơn chờ hàng" value={waiting.length} />
          <MoneyFigure label={`Khách nợ quá ${LATE_DAYS} ngày`} value={lateTotal} />
          {canSeeCost && (
            <>
              <MoneyFigure label="Nợ nhà cung cấp" value={payable(data, "fabric").total} />
              <MoneyFigure label="Nợ vận chuyển" value={payable(data, "shipping").total} />
            </>
          )}
        </Figures>
        <Card size="sm" className="lg:col-span-2">
          <CardContent>
            <Tabs defaultValue="stock" className="gap-3">
              <TabsList className="w-full group-data-horizontal/tabs:h-9">
                <TabsTrigger value="stock">Tồn kho</TabsTrigger>
                <TabsTrigger value="colors">Màu trong kho</TabsTrigger>
                <TabsTrigger value="waiting">Đơn chờ ({waiting.length})</TabsTrigger>
                <TabsTrigger value="late">Khách nợ ({late.length})</TabsTrigger>
              </TabsList>
              <TabsContent value="stock">
                {stockByFabric.length === 0 ? (
                  <p className="text-muted-foreground">Kho đang trống.</p>
                ) : (
                  <BarList
                    rows={stockByFabric.slice(0, TOP).map((x) => ({
                      key: x.id,
                      name: x.name,
                      value: x.value,
                      text: compactMoney(x.value),
                      note: `${num(x.rolls)} cây`,
                    }))}
                  />
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  {kg(sumKg(inStock.map((r) => r.kg)))}, giữ cho đơn {num(held)} cây
                  {stockByFabric.length > TOP && `, còn ${stockByFabric.length - TOP} loại nữa`}
                  {uncosted > 0 && `. ${num(uncosted)} cây chưa ghi giá nhập`}.
                </p>
                {manyWarehouses(data) && inStock.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Theo kho: {warehouseSpread(data, inStock)}.
                  </p>
                )}
              </TabsContent>
              <TabsContent value="colors">
                {stockByColor.length === 0 ? (
                  <p className="text-muted-foreground">Kho đang trống.</p>
                ) : (
                  <BarList
                    rows={stockByColor.slice(0, TOP).map((x) => {
                      const ordering = orderedByColor(x.name);
                      return {
                        key: x.name,
                        name: colorName(x.name),
                        value: x.kg,
                        text: kg(x.kg),
                        note: `${num(x.rolls)} cây${ordering ? `, ${ordering} đơn đặt` : ""}`,
                      };
                    })}
                  />
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  Tồn kho theo màu trong Danh sách màu
                  {stockByColor.length > TOP && `, còn ${stockByColor.length - TOP} màu nữa`}.
                </p>
              </TabsContent>
              <TabsContent value="waiting">
                {waiting.length === 0 ? (
                  <p className="text-muted-foreground">Không có đơn nào đang chờ hàng.</p>
                ) : (
                  <>
                    <BarList
                      rows={waiting.slice(0, TOP).map((o) => ({
                        key: o.id,
                        name: o.customer,
                        value: daysSince(o.date),
                        text: `${daysSince(o.date)} ngày`,
                        note: o.no,
                      }))}
                    />
                    <p className="mt-3 text-xs text-muted-foreground">
                      Bán tạm tính{" "}
                      {compactMoney(waiting.reduce((n, o) => n + (orderTotal(o) ?? 0), 0))}
                      {waiting.length > TOP && `, còn ${waiting.length - TOP} đơn nữa`}.
                    </p>
                  </>
                )}
              </TabsContent>
              <TabsContent value="late">
                {late.length === 0 ? (
                  <p className="text-muted-foreground">Không khách nào nợ quá {LATE_DAYS} ngày.</p>
                ) : (
                  <BarList
                    rows={late.map(({ customer, balance, since }) => ({
                      key: customer.id,
                      name: customer.name,
                      value: balance,
                      text: money(balance),
                      note: since ? `${daysSince(since)} ngày` : "đầu kỳ",
                    }))}
                  />
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 mb-2 flex items-center justify-between gap-3">
        <h2 className="font-semibold">Theo tháng</h2>
        <Picker
          label="Tháng báo cáo"
          value={ym}
          onChange={setYm}
          options={months.map((m) => ({ value: m, label: month(m) }))}
          className="w-40"
        />
      </div>

      <Figures className="grid-cols-2 lg:grid-cols-4">
        <MoneyFigure label="Hàng xuất" value={sold} />
        <MoneyFigure label="Đã thu" value={paid} />
        <MoneyFigure label="Hàng trả, giảm trừ" value={back} />
        <MoneyFigure label="Công nợ thay đổi" value={sold - paid - back} />
        <p className="col-span-full bg-card px-3.5 py-2 text-xs text-muted-foreground">
          {slips.length} phiếu, {slips.reduce((n, s) => n + slipRolls(s), 0)} cây, {kg(soldKg)}.
          Bình quân {money(soldKg ? Math.round(sold / soldKg) : 0)}/kg.
        </p>
      </Figures>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card size="sm" className="lg:col-span-2">
          <CardContent>
            <Tabs defaultValue="months" className="gap-3">
              <TabsList className="w-full group-data-horizontal/tabs:h-9">
                <TabsTrigger value="months">Các tháng</TabsTrigger>
                <TabsTrigger value="days">Từng ngày</TabsTrigger>
              </TabsList>
              <TabsContent value="months">
                <MonthColumns
                  points={shown}
                  series={["Xuất", "Thu"]}
                  selected={ym}
                  onSelect={setYm}
                />
              </TabsContent>
              <TabsContent value="days">
                <MonthRibbon key={ym} title="Hàng xuất cộng dồn" points={days(ym, slips)} />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <Tabs defaultValue="customers" className="gap-3">
              <TabsList className="w-full group-data-horizontal/tabs:h-9">
                <TabsTrigger value="customers">Khách mua nhiều</TabsTrigger>
                <TabsTrigger value="fabrics">Vải bán chạy</TabsTrigger>
                <TabsTrigger value="colors">Theo màu</TabsTrigger>
              </TabsList>
              <TabsContent value="customers">
                <Ranking
                  rows={rank(
                    slips.map((s) => ({
                      name: nameOf(s.customerId),
                      kg: slipNet(s),
                      total: s.total,
                    })),
                  )}
                />
              </TabsContent>
              <TabsContent value="fabrics">
                <Ranking
                  rows={rank(
                    slips.flatMap((s) =>
                      s.lines.map((l) => ({
                        name: l.label,
                        kg: lineNet(l),
                        total: lineTotal(l),
                      })),
                    ),
                  )}
                />
              </TabsContent>
              <TabsContent value="colors">
                <Ranking
                  rows={rank(
                    slips.flatMap((s) =>
                      s.lines.map((l) => ({
                        name: colorName(l.color),
                        kg: lineNet(l),
                        total: lineTotal(l),
                      })),
                    ),
                  )}
                />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      {manyBranches(data) && !ownOnly && (
        <Card size="sm" className="mt-3">
          <CardContent>
            <h3 className="mb-3 font-semibold">Đơn đặt trong tháng theo chi nhánh</h3>
            <BarList
              rows={data.branches.map((b) => {
                const orders = data.orders.filter(
                  (o) => inMonth(o) && orderBranch(data, o) === b.id,
                );
                const value = orders.reduce(
                  (n, o) => n + (orderEconomics(data, o, { index }).revenue ?? 0),
                  0,
                );
                return {
                  key: b.id,
                  name: b.name,
                  value,
                  text: compactMoney(value),
                  note: `${num(orders.length)} đơn`,
                };
              })}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              Tính theo ngày đặt và giá bán, cùng cách với bảng xếp hạng nhân viên: đơn đặt theo cây mà hàng
              chưa về thì ước số ký, đơn đã giao thì theo phiếu xuất. Đơn chưa có giá bán mới đếm đơn, chưa
              cộng tiền.
            </p>
          </CardContent>
        </Card>
      )}

      {canSeeCost ? (
        <ProfitSection
          ym={ym}
          months={shown.map((p) => p.ym)}
          ownOnly={ownOnly}
          onSelect={setYm}
          onOpen={setDoc}
        />
      ) : (
        sees("orders") && <SalesSection ym={ym} />
      )}

      <h2 className="mt-6 mb-2 font-semibold">Chứng từ trong tháng</h2>
      {docs.length === 0 ? (
        <Empty>{month(ym)} chưa có chứng từ nào.</Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card text-sm">
          <ul className="divide-y">
            {(openDocs === ym ? docs : docs.slice(0, DOCS)).map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => setDoc({ kind: d.kind, id: d.id })}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-3.5 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_10rem]"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{nameOf(d.customerId)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {KIND_LABEL[d.kind]} {d.no}, {date(d.date)}
                    </span>
                  </span>
                  <span className="truncate text-muted-foreground max-lg:hidden">
                    {details.get(d.id)}
                  </span>
                  <span className={cn("text-right font-medium", d.delta < 0 && "text-primary")}>
                    {d.delta > 0 ? "+" : "−"}
                    {money(Math.abs(d.delta))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {docs.length > DOCS && (
            <Button
              variant="ghost"
              className="h-10 w-full rounded-none border-t"
              onClick={() => setOpenDocs(openDocs === ym ? null : ym)}
            >
              {openDocs === ym ? "Thu gọn" : `Xem tất cả ${docs.length} chứng từ`}
            </Button>
          )}
        </div>
      )}
      <DocumentDialog doc={doc} onClose={() => setDoc(null)} />
    </>
  );
}

function Ranking({ rows }: { rows: Row[] }) {
  const all = rows.reduce((n, r) => n + r.total, 0);
  if (rows.length === 0)
    return <p className="text-muted-foreground">Chưa có phiếu xuất trong tháng này.</p>;
  return (
    <BarList
      rows={rows.slice(0, TOP).map((r) => ({
        key: r.name,
        name: r.name,
        value: r.total,
        text: compactMoney(r.total),
        note: `${Math.round((r.total / all) * 100)}%`,
      }))}
    />
  );
}
