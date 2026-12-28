"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { cn } from "cn";
import {
  Empty,
  Figures,
  goldButton,
  PageTitle,
  Pager,
  Picker,
  SearchInput,
} from "@/components/app/bits";
import { CustomerFormDialog } from "@/components/app/customer-form";
import { CustomerDialog, useCustomerDialog } from "@/components/app/customer-dialog";
import { Button } from "@/components/ui/button";
import { matches, money, num } from "@/lib/format";
import { receivable } from "@/lib/overview";
import { summaryOf } from "@/lib/queries";
import { useData } from "@/lib/store";
import { useOwnDebts, useReadOnly } from "@/components/app/access";

const SIZES = [20, 50, 100];
type Sort = "name" | "bought" | "balance" | "count" | "new";
const SORTS: { value: Sort; label: string }[] = [
  { value: "name", label: "Tên A đến Z" },
  { value: "bought", label: "Mua nhiều nhất" },
  { value: "balance", label: "Nợ nhiều nhất" },
  { value: "count", label: "Giao dịch nhiều nhất" },
  { value: "new", label: "Mới thêm" },
];

export function CustomersView() {
  const data = useData();
  const readOnly = useReadOnly();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [size, setSize] = useState(SIZES[0]);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const detail = useCustomerDialog();

  // Người chỉ thấy đơn của mình thì công nợ của khách không liên quan được ẩn, cả khi sắp xếp.
  const own = useOwnDebts();
  const all = data.customers.map((customer) => {
    const s = summaryOf(data, customer);
    const hidden = !!own && !own.has(customer.id);
    return { customer, ...s, hidden, balance: hidden ? 0 : s.balance, count: s.entries.length };
  });
  const debt = receivable(data, own);
  const rows = all
    .filter(({ customer: c }) => matches(query, c.name, c.phone, c.address))
    .sort((a, b) => {
      if (sort === "name") return a.customer.name.localeCompare(b.customer.name, "vi");
      if (sort === "new") return b.customer.id - a.customer.id;
      return b[sort] - a[sort];
    });
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const from = (current - 1) * size;
  const shown = rows.slice(from, from + size);

  return (
    <>
      <PageTitle title="Khách hàng">
        {!readOnly && (
          <Button className={cn(goldButton, "h-10")} onClick={() => setAdding(true)}>
            <PlusIcon />
            Thêm khách
          </Button>
        )}
      </PageTitle>
      <Figures
        className="mb-5"
        items={[
          { label: "Khách hàng", value: num(all.length) },
          { label: own ? "Nợ đơn của bạn" : "Đang nợ", value: `${num(debt.customers)} khách` },
          { label: own ? "Đơn của bạn còn phải thu" : "Tổng phải thu", value: money(debt.total) },
          { label: "Tổng đã mua", value: money(all.reduce((n, r) => n + r.bought, 0)) },
        ]}
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:justify-between">
        <SearchInput
          label="Tìm tên, số điện thoại, địa chỉ"
          value={query}
          onChange={(v) => {
            setQuery(v);
            setPage(1);
          }}
          className="w-full sm:max-w-sm"
        />
        <div className="flex gap-3">
          <Picker
            label="Sắp xếp"
            value={sort}
            options={SORTS}
            onChange={setSort}
            className="min-w-0 flex-1 sm:w-52"
          />
          <Picker
            label="Số khách mỗi trang"
            value={size}
            options={SIZES.map((n) => ({ value: n, label: `${n} / trang` }))}
            onChange={(n) => {
              setSize(n);
              setPage(1);
            }}
            className="w-32"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty>{query ? "Không có khách nào khớp." : "Chưa có khách hàng nào."}</Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-secondary text-left text-secondary-foreground">
              <tr className="[&_th]:px-4 [&_th]:py-3 [&_th]:font-medium">
                <th>Khách hàng</th>
                <th className="hidden md:table-cell">Điện thoại</th>
                <th className="hidden md:table-cell">Địa chỉ</th>
                <th className="hidden xl:table-cell">Ghi chú</th>
                <th className="hidden text-right sm:table-cell">Giao dịch</th>
                <th className="hidden text-right sm:table-cell">Đã mua</th>
                <th className="text-right">Công nợ</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map(({ customer, count, bought, balance, hidden }) => (
                <tr
                  key={customer.id}
                  className="relative hover:bg-muted/60 [&_td]:px-4 [&_td]:py-3"
                >
                  <td>
                    <button
                      type="button"
                      onClick={() => detail.open(customer.id)}
                      className="text-left text-base font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                    >
                      {customer.name}
                    </button>
                    <div className="text-muted-foreground md:hidden">{customer.phone}</div>
                  </td>
                  <td className="hidden whitespace-nowrap md:table-cell">{customer.phone}</td>
                  <td className="hidden md:table-cell">{customer.address}</td>
                  <td className="hidden xl:table-cell">{customer.note}</td>
                  <td className="hidden text-right sm:table-cell">{count}</td>
                  <td className="hidden text-right whitespace-nowrap sm:table-cell">
                    {money(bought)}
                  </td>
                  <td className="text-right font-medium whitespace-nowrap">
                    {hidden ? (
                      <span
                        className="font-normal text-muted-foreground"
                        title="Không có công nợ với đơn của bạn"
                      >
                        —
                      </span>
                    ) : balance === 0 ? (
                      <span className="font-normal text-muted-foreground">Hết nợ</span>
                    ) : (
                      money(balance)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && (
        <Pager page={current} pages={pages} onChange={setPage}>
          Khách {from + 1} đến {from + shown.length} trong {rows.length}
        </Pager>
      )}

      <CustomerFormDialog open={adding} onOpenChange={setAdding} onSaved={detail.open} />
      <CustomerDialog id={detail.id} onClose={detail.close} />
    </>
  );
}
