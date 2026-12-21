"use client";

import { useState } from "react";
import { cn } from "cn";
import { Empty, Figures, PageTitle, SearchInput } from "@/components/app/bits";
import { CustomerDialog, useCustomerDialog } from "@/components/app/customer-dialog";
import { date, matches, money, num } from "@/lib/format";
import { KIND_LABEL, summaryOf } from "@/lib/queries";
import { useData } from "@/lib/store";

const columns =
  "grid items-center gap-x-6 px-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_repeat(3,minmax(0,9rem))_11rem]";

export function DebtView() {
  const data = useData();
  const [query, setQuery] = useState("");
  const detail = useCustomerDialog();

  const rows = data.customers
    .map((customer) => ({ customer, ...summaryOf(data, customer) }))
    .filter((r) => r.balance !== 0)
    .sort((a, b) => b.balance - a.balance);
  const owing = rows.filter((r) => r.balance > 0);
  const prepaid = rows.filter((r) => r.balance < 0);
  const shown = rows.filter((r) => matches(query, r.customer.name, r.customer.phone));

  return (
    <>
      <PageTitle title="Công nợ" />
      <Figures
        className="mb-5"
        items={[
          { label: "Tổng phải thu", value: money(owing.reduce((n, r) => n + r.balance, 0)) },
          { label: "Khách còn nợ", value: num(owing.length) },
          { label: "Khách trả trước", value: money(-prepaid.reduce((n, r) => n + r.balance, 0)) },
          { label: "Khách hết nợ", value: num(data.customers.length - rows.length) },
        ]}
      />
      <SearchInput
        label="Tìm tên hoặc số điện thoại"
        value={query}
        onChange={setQuery}
        className="mb-4 sm:max-w-sm"
      />
      {shown.length === 0 ? (
        <Empty>{rows.length ? "Không có khách nào khớp." : "Không khách nào còn nợ."}</Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          <li
            aria-hidden
            className={cn(
              columns,
              "hidden bg-secondary py-2.5 text-sm font-medium text-secondary-foreground lg:grid [&>:nth-child(n+3)]:text-right",
            )}
          >
            <span>Khách hàng</span>
            <span>Giao dịch gần nhất</span>
            <span>Đã mua</span>
            <span>Đã trả tiền</span>
            <span>Đã trả hàng</span>
            <span>Còn nợ</span>
          </li>
          {shown.map(({ customer, entries, bought, paid, returned, balance }) => {
            const last = entries.at(-1);
            return (
              <li key={customer.id}>
                <button
                  type="button"
                  onClick={() => detail.open(customer.id)}
                  className={cn(
                    columns,
                    "w-full grid-cols-[minmax(0,1fr)_auto] py-3.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{customer.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {[customer.phone, `${entries.length} giao dịch`].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="hidden text-sm lg:block">
                    {last ? `${KIND_LABEL[last.kind]}, ${date(last.date)}` : "Nợ đầu kỳ"}
                  </span>
                  {[bought, paid, returned].map((v, i) => (
                    <span key={i} className="hidden text-right text-sm lg:block">
                      {money(v)}
                    </span>
                  ))}
                  <span className="text-right font-semibold">
                    {money(Math.abs(balance))}
                    {balance < 0 && (
                      <span className="block text-sm font-normal text-primary">trả trước</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <CustomerDialog id={detail.id} onClose={detail.close} />
    </>
  );
}
