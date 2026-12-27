"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { matches, money, num } from "@/lib/format";
import { useData } from "@/lib/store";
import { PARTY_LABEL, partiesOf, supplierSummary } from "@/lib/suppliers";
import type { PartyKind } from "@/lib/types";
import { useReadOnly } from "./access";
import { Empty, Figures, goldButton, SearchInput } from "./bits";
import { SupplierDialog, SupplierFormDialog } from "./supplier-dialogs";

const columns = "grid items-center gap-x-6 px-4";
/** Cột của bảng trên màn hình rộng: tên, số đơn, các cột tiền, còn phải trả. */
const WIDE: Record<PartyKind, string> = {
  fabric: "lg:grid-cols-[minmax(0,1.5fr)_6rem_repeat(3,minmax(0,10rem))_11rem]",
  shipping: "lg:grid-cols-[minmax(0,1.5fr)_6rem_repeat(2,minmax(0,10rem))_11rem]",
};
const HEAD: Record<PartyKind, string[]> = {
  fabric: [
    "Nhà cung cấp",
    "Số đơn",
    "Tiền vải đã đặt",
    "Xưởng ứng trước",
    "Khách thanh toán",
    "Còn phải trả",
  ],
  shipping: ["Đơn vị vận chuyển", "Số đơn", "Cước đã ghi", "Đã trả", "Còn phải trả"],
};

/**
 * Danh sách các bên xưởng phải trả tiền của một loại, kèm số còn nợ: nhà cung cấp vải (tiền vải) hoặc đơn vị vận
 * chuyển (cước). Bấm một dòng để mở sổ nợ và trả tiền. Dùng ở trang Nhà cung cấp và trang Công nợ; nút thêm, sửa
 * hiện theo quyền Sửa của mục Nhà cung cấp.
 */
export function PayablesList({ kind }: { kind: PartyKind }) {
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

  const shipping = kind === "shipping";
  const label = PARTY_LABEL[kind];
  const rows = partiesOf(data, kind)
    .map((supplier) => ({ supplier, ...supplierSummary(data, supplier) }))
    .sort((a, b) => b.balance - a.balance || a.supplier.name.localeCompare(b.supplier.name, "vi"));
  const owing = rows.filter((r) => r.balance > 0);
  const shown = rows.filter((r) => matches(query, r.supplier.name, r.supplier.phone));
  const total = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + pick(r), 0);

  return (
    <>
      <Figures
        className="mb-5"
        items={[
          { label: "Tổng phải trả", value: money(owing.reduce((n, r) => n + r.balance, 0)) },
          { label: "Đang nợ", value: `${num(owing.length)} ${shipping ? "đơn vị" : label.one}` },
          ...(shipping
            ? [
                { label: "Cước đã ghi", value: money(total((r) => r.bought)) },
                { label: "Đã trả", value: money(total((r) => r.paid)) },
              ]
            : [
                { label: "Xưởng đã ứng trước", value: money(total((r) => r.advanced)) },
                { label: "Khách đã thanh toán", value: money(total((r) => r.paid - r.advanced)) },
              ]),
        ]}
      />
      <div className="mb-4 flex items-center gap-3">
        <SearchInput
          label="Tìm tên hoặc số liên hệ"
          value={query}
          onChange={setQuery}
          className="min-w-0 flex-1 sm:max-w-sm"
        />
        {!readOnly && (
          <Button className={cn(goldButton, "h-10 shrink-0")} onClick={() => setAdding(true)}>
            <PlusIcon />
            <span>
              Thêm<span className="max-md:sr-only"> {label.one}</span>
            </span>
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty>
          {rows.length
            ? `Không có ${label.one} nào khớp.`
            : `Chưa có ${label.one}. Thêm ở đây, hoặc gõ tên mới ngay trong hộp Chốt giá nhập của đơn.`}
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          <li
            aria-hidden
            className={cn(
              columns,
              WIDE[kind],
              "hidden bg-secondary py-2.5 text-sm font-medium text-secondary-foreground lg:grid [&>:nth-child(n+2)]:text-right",
            )}
          >
            {HEAD[kind].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </li>
          {shown.map(({ supplier, orders, bought, paid, advanced, balance, pending }) => (
            <li key={supplier.id}>
              <button
                type="button"
                onClick={() => setOpenId(supplier.id)}
                className={cn(
                  columns,
                  WIDE[kind],
                  "w-full grid-cols-[minmax(0,1fr)_auto] py-3.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{supplier.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[supplier.phone, `${orders} đơn`, pending > 0 && `${pending} đơn chờ số ký`]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                {(shipping
                  ? [num(orders), money(bought), money(paid)]
                  : [num(orders), money(bought), money(advanced), money(paid - advanced)]
                ).map((v, i) => (
                  <span key={i} className="hidden text-right text-sm lg:block">
                    {v}
                  </span>
                ))}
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

      <SupplierFormDialog open={adding} onOpenChange={setAdding} kind={kind} onSaved={setOpenId} />
      <SupplierDialog id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
