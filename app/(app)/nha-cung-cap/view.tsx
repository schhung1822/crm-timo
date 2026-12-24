"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { Empty, Figures, goldButton, PageTitle, SearchInput } from "@/components/app/bits";
import { SupplierDialog, SupplierFormDialog } from "@/components/app/supplier-dialogs";
import { Button } from "@/components/ui/button";
import { matches, money, num } from "@/lib/format";
import { useData } from "@/lib/store";
import { useReadOnly } from "@/components/app/access";
import { supplierSummary } from "@/lib/suppliers";

const columns =
  "grid items-center gap-x-6 px-4 lg:grid-cols-[minmax(0,1.5fr)_6rem_repeat(3,minmax(0,10rem))_11rem]";

export function SuppliersView() {
  const data = useData();
  const readOnly = useReadOnly();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  // Next giữ lại trang cũ khi chuyển trang, nên tự đóng popup lúc rời đi.
  useLayoutEffect(
    () => () => {
      setAdding(false);
      setOpenId(null);
    },
    [],
  );

  const rows = data.suppliers
    .map((supplier) => ({ supplier, ...supplierSummary(data, supplier) }))
    .sort((a, b) => b.balance - a.balance || a.supplier.name.localeCompare(b.supplier.name, "vi"));
  const owing = rows.filter((r) => r.balance > 0);
  const shown = rows.filter((r) => matches(query, r.supplier.name, r.supplier.phone));

  return (
    <>
      <PageTitle title="Nhà cung cấp">
        {!readOnly && (
          <Button className={cn(goldButton, "h-10")} onClick={() => setAdding(true)}>
            <PlusIcon />
            <span>
              Thêm<span className="max-md:sr-only"> nhà cung cấp</span>
            </span>
          </Button>
        )}
      </PageTitle>
      <Figures
        className="mb-5"
        items={[
          { label: "Tổng phải trả", value: money(owing.reduce((n, r) => n + r.balance, 0)) },
          { label: "Đang nợ", value: `${num(owing.length)} nhà cung cấp` },
          { label: "Xưởng đã ứng trước", value: money(rows.reduce((n, r) => n + r.advanced, 0)) },
          {
            label: "Khách đã thanh toán",
            value: money(rows.reduce((n, r) => n + r.paid - r.advanced, 0)),
          },
        ]}
      />
      <SearchInput
        label="Tìm tên hoặc số liên hệ"
        value={query}
        onChange={setQuery}
        className="mb-4 sm:max-w-sm"
      />
      {shown.length === 0 ? (
        <Empty>
          {rows.length
            ? "Không có nhà cung cấp nào khớp."
            : "Chưa có nhà cung cấp. Gõ tên nhà cung cấp trên đơn đặt hàng thì sẽ tự thêm vào đây."}
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          <li
            aria-hidden
            className={cn(
              columns,
              "hidden bg-secondary py-2.5 text-sm font-medium text-secondary-foreground lg:grid [&>:nth-child(n+2)]:text-right",
            )}
          >
            <span>Nhà cung cấp</span>
            <span>Số đơn</span>
            <span>Tiền vải đã đặt</span>
            <span>Xưởng ứng trước</span>
            <span>Khách thanh toán</span>
            <span>Còn phải trả</span>
          </li>
          {shown.map(({ supplier, orders, bought, paid, advanced, balance, pending }) => (
            <li key={supplier.id}>
              <button
                type="button"
                onClick={() => setOpenId(supplier.id)}
                className={cn(
                  columns,
                  "w-full grid-cols-[minmax(0,1fr)_auto] py-3.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{supplier.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[
                      supplier.phone,
                      `${orders} đơn`,
                      pending > 0 && `${pending} đơn chờ số ký`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                {[num(orders), money(bought), money(advanced), money(paid - advanced)].map(
                  (v, i) => (
                    <span key={i} className="hidden text-right text-sm lg:block">
                      {v}
                    </span>
                  ),
                )}
                <span className="text-right font-semibold">
                  {balance === 0 ? (
                    <span className="font-normal text-muted-foreground">Hết nợ</span>
                  ) : (
                    money(Math.abs(balance))
                  )}
                  {balance < 0 && (
                    <span className="block text-sm font-normal text-primary">trả trước</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <SupplierFormDialog open={adding} onOpenChange={setAdding} onSaved={setOpenId} />
      <SupplierDialog id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
