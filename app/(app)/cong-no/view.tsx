"use client";

import { useState } from "react";
import { cn } from "cn";
import { UserRoundIcon } from "lucide-react";
import { ReadOnlyContext, useCanSee, useOwnDebts } from "@/components/app/access";
import { Empty, Figures, PageTitle, SearchInput } from "@/components/app/bits";
import { CustomerDialog, useCustomerDialog } from "@/components/app/customer-dialog";
import { PayablesList } from "@/components/app/payables";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compactMoney, date, matches, money, num } from "@/lib/format";
import { receivable } from "@/lib/overview";
import { KIND_LABEL, summaryOf } from "@/lib/queries";
import { useData, useSessionUser } from "@/lib/store";
import { payable } from "@/lib/suppliers";
import type { PartyKind } from "@/lib/types";

const columns =
  "grid items-center gap-x-6 px-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_repeat(3,minmax(0,9rem))_11rem]";

/** Ba phần công nợ, đều tính bằng đồng: khách nợ xưởng, xưởng nợ nhà cung cấp vải, xưởng nợ đơn vị vận chuyển. */
type Part = "customers" | PartyKind;

export function DebtView() {
  const data = useData();
  // Nợ nhà cung cấp và nợ vận chuyển tính từ giá nhập, nên chỉ hiện cho người xem được mục Nhà cung cấp.
  const seesPayables = useCanSee()("suppliers");
  const perms = useSessionUser()?.permissions;
  const [part, setPart] = useState<Part>("customers");

  if (!seesPayables)
    return (
      <>
        <PageTitle title="Công nợ" />
        <CustomerDebts />
      </>
    );

  const owed = receivable(data);
  const fabric = payable(data, "fabric");
  const shipping = payable(data, "shipping");
  const parts: { key: Part; label: string; value: number; note: string }[] = [
    {
      key: "customers",
      label: "Khách hàng nợ",
      value: owed.total,
      note: owed.customers ? `${num(owed.customers)} khách còn nợ` : "Không khách nào nợ",
    },
    {
      key: "fabric",
      label: "Nợ nhà cung cấp",
      value: fabric.total,
      note: fabric.parties ? `${num(fabric.parties)} nhà cung cấp` : "Không nợ nhà cung cấp nào",
    },
    {
      key: "shipping",
      label: "Nợ vận chuyển",
      value: shipping.total,
      note: shipping.parties ? `${num(shipping.parties)} đơn vị vận chuyển` : "Không nợ cước",
    },
  ];

  return (
    <>
      <PageTitle title="Công nợ" />
      <Tabs value={part} onValueChange={(v) => setPart(v as Part)} className="mb-5">
        <TabsList
          aria-label="Loại công nợ"
          className="grid w-full grid-cols-3 gap-1 group-data-horizontal/tabs:h-auto"
        >
          {parts.map((p) => (
            <TabsTrigger
              key={p.key}
              value={p.key}
              className="h-auto min-w-0 flex-col items-start justify-start gap-0 px-2.5 py-2 text-left whitespace-normal sm:px-4 sm:py-2.5"
            >
              <span className="text-xs sm:text-sm">{p.label}</span>
              <span className="text-base font-semibold text-primary sm:text-lg">
                <span className="sm:hidden">{compactMoney(p.value)}</span>
                <span className="max-sm:hidden">{money(p.value)}</span>
              </span>
              <span className="text-xs font-normal text-muted-foreground max-sm:hidden">{p.note}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {part === "customers" ? (
        <CustomerDebts />
      ) : (
        // Trong hai phần này, thêm, sửa và trả tiền theo quyền của mục Nhà cung cấp chứ không theo mục Công nợ.
        <ReadOnlyContext.Provider value={!!perms && perms.suppliers !== "edit"}>
          <PayablesList key={part} kind={part} />
        </ReadOnlyContext.Provider>
      )}
    </>
  );
}

/**
 * Khách còn nợ hoặc trả trước, nợ nhiều nhất lên đầu. Bấm một khách để xem sổ nợ, thu tiền, nhận trả hàng. Nhân viên chỉ
 * được thấy đơn của mình thì danh sách chỉ có khách còn công nợ với đơn của họ.
 */
function CustomerDebts() {
  const data = useData();
  const [query, setQuery] = useState("");
  const detail = useCustomerDialog();
  const own = useOwnDebts();

  const rows = data.customers
    .filter((c) => !own || own.has(c.id))
    .map((customer) => ({ customer, ...summaryOf(data, customer) }))
    .filter((r) => own || r.balance !== 0)
    .sort((a, b) => b.balance - a.balance);
  const owing = rows.filter((r) => r.balance > 0);
  const prepaid = rows.filter((r) => r.balance < 0);
  const shown = rows.filter((r) => matches(query, r.customer.name, r.customer.phone));

  const owed = owing.reduce((n, r) => n + r.balance, 0);

  return (
    <>
      {own && (
        <p
          role="note"
          className="mb-4 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground"
        >
          <UserRoundIcon className="size-4 shrink-0" />
          Bạn đang thấy các khách còn công nợ với đơn do bạn phụ trách. Khách khác được ẩn theo cài đặt
          của chủ xưởng.
        </p>
      )}
      <Figures
        className="mb-5"
        items={[
          own
            ? {
                label: "Đơn của bạn còn phải thu",
                value: money(rows.reduce((n, r) => n + (own.get(r.customer.id)?.left ?? 0), 0)),
              }
            : { label: "Tổng phải thu", value: money(owed) },
          own
            ? {
                label: "Khách nợ đơn của bạn",
                value: num(rows.filter((r) => (own.get(r.customer.id)?.left ?? 0) > 0).length),
              }
            : { label: "Khách còn nợ", value: num(owing.length) },
          { label: "Khách trả trước", value: money(-prepaid.reduce((n, r) => n + r.balance, 0)) },
          own
            ? { label: "Các khách này nợ tất cả", value: money(owed) }
            : { label: "Khách hết nợ", value: num(data.customers.length - rows.length) },
        ]}
      />
      <SearchInput
        label="Tìm tên hoặc số điện thoại"
        value={query}
        onChange={setQuery}
        className="mb-4 sm:max-w-sm"
      />
      {shown.length === 0 ? (
        <Empty>
          {rows.length
            ? "Không có khách nào khớp."
            : own
              ? "Không khách nào còn công nợ với đơn của bạn."
              : "Không khách nào còn nợ."}
        </Empty>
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
            const left = own?.get(customer.id)?.left ?? 0;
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
                    {/* Khách còn nợ cả phần khác (đơn của người khác, nợ đầu kỳ): tách rõ phần của đơn mình. */}
                    {left > 0 && left !== balance && (
                      <span className="block text-sm font-normal text-muted-foreground">
                        đơn của bạn {money(left)}
                      </span>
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
