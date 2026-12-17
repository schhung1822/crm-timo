"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { Empty, PageTitle, Picker } from "@/components/app/bits";
import { DocumentDialog, type DocRef } from "@/components/app/documents";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { date, kg, money, month, sumKg, today } from "@/lib/format";
import {
  KIND_LABEL,
  ledger,
  lineKg,
  lineTotal,
  slipKg,
  slipRolls,
  type DocKind,
} from "@/lib/queries";
import { useData } from "@/lib/store";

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

const figures =
  "grid grid-cols-[1fr_auto] items-baseline gap-y-2.5 [&_dd]:text-right [&_dd]:font-medium";

export function ReportView() {
  const data = useData();
  const [ym, setYm] = useState(() => today().slice(0, 7));
  const [doc, setDoc] = useState<DocRef | null>(null);
  useLayoutEffect(() => () => setDoc(null), []);

  const months = [
    ...new Set([
      today().slice(0, 7),
      ym,
      ...[...data.slips, ...data.receipts, ...data.returns].map((x) => x.date.slice(0, 7)),
    ]),
  ]
    .sort()
    .reverse();
  const inMonth = (x: { date: string }) => x.date.startsWith(ym);
  const nameOf = (id: number) => data.customers.find((c) => c.id === id)?.name ?? "Khách đã xoá";

  const slips = data.slips.filter(inMonth);
  const receipts = data.receipts.filter(inMonth);
  const returns = data.returns.filter(inMonth);
  const sold = slips.reduce((n, s) => n + s.total, 0);
  const soldKg = sumKg(slips.map(slipKg));
  const paid = receipts.reduce((n, r) => n + r.amount, 0);
  const back = returns.reduce((n, r) => n + r.amount, 0);

  const docs = [
    ...slips.map((s) => ({ kind: "slip" as DocKind, ...s, delta: s.total })),
    ...receipts.map((r) => ({ kind: "receipt" as DocKind, ...r, delta: -r.amount })),
    ...returns.map((r) => ({ kind: "return" as DocKind, ...r, delta: -r.amount })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  // Dòng diễn giải của từng chứng từ lấy từ sổ nợ, để hai nơi luôn nói giống nhau.
  const details = new Map(
    data.customers.flatMap((c) => ledger(data, c).map((e) => [e.id, e.detail] as const)),
  );

  return (
    <>
      <PageTitle title="Báo cáo">
        <Picker
          label="Tháng báo cáo"
          value={ym}
          onChange={setYm}
          options={months.map((m) => ({ value: m, label: month(m) }))}
          className="w-44"
        />
      </PageTitle>

      <div className="grid items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        <div className="contents 2xl:flex 2xl:flex-col 2xl:gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Dòng tiền</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className={figures}>
                <dt>Giá trị hàng xuất</dt>
                <dd>{money(sold)}</dd>
                <dt>Đã thu</dt>
                <dd>{money(-paid)}</dd>
                <dt>Hàng trả, giảm trừ</dt>
                <dd>{money(-back)}</dd>
                <dt className="self-stretch border-t pt-3 font-semibold">Công nợ thay đổi</dt>
                <dd className="self-stretch border-t pt-3 text-lg">{money(sold - paid - back)}</dd>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Sản lượng xuất</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className={figures}>
                <dt>Số phiếu xuất</dt>
                <dd>{slips.length}</dd>
                <dt>Số cây</dt>
                <dd>{slips.reduce((n, s) => n + slipRolls(s), 0)}</dd>
                <dt>Tổng ký</dt>
                <dd>{kg(soldKg)}</dd>
                <dt className="self-stretch border-t pt-3 font-semibold">Giá bình quân mỗi ký</dt>
                <dd className="self-stretch border-t pt-3 text-lg">
                  {money(soldKg ? Math.round(sold / soldKg) : 0)}
                </dd>
              </dl>
            </CardContent>
          </Card>
        </div>
        <Ranking
          title="Khách mua nhiều"
          rows={rank(
            slips.map((s) => ({ name: nameOf(s.customerId), kg: slipKg(s), total: s.total })),
          )}
        />
        <Ranking
          title="Vải bán chạy"
          rows={rank(
            slips.flatMap((s) =>
              s.lines.map((l) => ({ name: l.label, kg: lineKg(l), total: lineTotal(l) })),
            ),
          )}
        />
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold">Chứng từ trong tháng</h2>
      {docs.length === 0 ? (
        <Empty>{month(ym)} chưa có chứng từ nào.</Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {docs.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => setDoc({ kind: d.kind, id: d.id })}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 px-4 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_10rem]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{nameOf(d.customerId)}</span>
                  <span className="block text-muted-foreground">
                    {KIND_LABEL[d.kind]} {d.no}, {date(d.date)}
                  </span>
                </span>
                <span className="text-muted-foreground max-lg:order-last max-lg:col-span-2">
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
      )}
      <DocumentDialog doc={doc} onClose={() => setDoc(null)} />
    </>
  );
}

function Ranking({ title, rows }: { title: string; rows: Row[] }) {
  const all = rows.reduce((n, r) => n + r.total, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">Chưa có phiếu xuất trong tháng này.</p>
        ) : (
          <table className="w-full">
            <tbody className="divide-y">
              {rows.slice(0, 8).map((r) => (
                <tr key={r.name}>
                  <td className="py-2 pr-3">
                    {r.name}
                    <span className="block text-muted-foreground">{kg(r.kg)}</span>
                  </td>
                  <td className="py-2 text-right text-muted-foreground">
                    {Math.round((r.total / all) * 100)}%
                  </td>
                  <td className="py-2 pl-4 text-right font-medium whitespace-nowrap">
                    {money(r.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
