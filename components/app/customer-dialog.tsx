"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandIcon } from "@/components/app/brand-icon";
import { deleteCustomer } from "@/lib/actions";
import { orderLineFull, slipLineColor } from "@/lib/fabrics";
import { date, kg, kgNum, money, num } from "@/lib/format";
import { StageBadge } from "@/components/app/stage";
import { ordersOf, orderTotal } from "@/lib/orders";
import { KIND_LABEL, lineNet, lineTotal, lotsOf, returnedKg, summaryOf } from "@/lib/queries";
import { shareFile, ZALO } from "@/lib/share";
import { debtImage } from "@/lib/slip-image";
import { useOrderStaff } from "@/lib/staff";
import { attempt, useData, useSessionUser } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { Customer } from "@/lib/types";
import { Confirm, DetailDialog, Empty, Figures, goldButton, useLast } from "./bits";
import { CustomerFormDialog } from "./customer-form";
import { DocumentDialog, type DocRef } from "./documents";
import { useCanEdit, useHasEdit, useOwnDebts } from "./access";
import { ReceiptDialog } from "./payment-dialogs";
import { ReturnDialog } from "./return-dialog";
import { useImageFile } from "./use-image-file";

/** Trạng thái mở hồ sơ khách; tự đóng khi chuyển trang vì Next giữ lại trang cũ. */
export function useCustomerDialog() {
  const [id, setId] = useState<number | null>(null);
  useLayoutEffect(() => () => setId(null), []);
  return { id, open: setId, close: () => setId(null) };
}

export function CustomerDialog({ id, onClose }: { id: number | null; onClose: () => void }) {
  const customer = useData().customers.find((c) => c.id === id);
  const shown = useLast(customer);
  return (
    <DetailDialog open={!!customer} onClose={onClose} className="sm:max-w-4xl">
      {shown && <Body key={shown.id} customer={shown} onClose={onClose} />}
    </DetailDialog>
  );
}

type Modal = "receipt" | "return" | "edit" | "delete";

function Body({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const data = useData();
  const [modal, setModal] = useState<Modal | null>(null);
  const [doc, setDoc] = useState<DocRef | null>(null);
  const can = useCanEdit();
  const hasEdit = useHasEdit();
  const perms = useSessionUser()?.permissions;
  const seesOrders = !perms || perms.orders !== "none";
  const staffOf = useOrderStaff();
  const orders = seesOrders ? ordersOf(data, customer.id) : [];
  // Khách còn đơn đặt hàng thì không xoá được, nên ẩn nút xoá.
  const hasOrders = data.orders.some((o) => o.customerId === customer.id);
  const { bought, paid, returned, balance, ...summary } = summaryOf(data, customer);
  const entries = summary.entries.toReversed();
  // Người chỉ thấy đơn của mình: khách không còn công nợ với đơn của họ thì ẩn tiền nợ và sổ nợ.
  const own = useOwnDebts();
  const seesDebt = !own || own.has(customer.id);
  const left = own?.get(customer.id)?.left ?? 0;
  const statement = useImageFile(
    "cong-no.png",
    `${customer.id}-${customer.name}-${entries.length}-${balance}`,
    () => debtImage(data, customer),
  );
  const slips = data.slips
    .filter((s) => s.customerId === customer.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const bind = (name: Modal) => ({
    open: modal === name,
    onOpenChange: (open: boolean) => setModal(open ? name : null),
  });
  const finish = (next: DocRef) => {
    setModal(null);
    setDoc(next);
  };

  return (
    <>
      <DialogHeader className="p-4 pr-12 max-md:pt-2">
        <DialogTitle className="text-lg font-semibold">{customer.name}</DialogTitle>
        <DialogDescription>
          {[customer.phone, customer.address].filter(Boolean).join(", ") || "Chưa có liên hệ"}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-end justify-between gap-4 border-y bg-muted/50 px-4 py-4">
        {seesDebt ? (
          <div>
            <p className="text-muted-foreground">{balance < 0 ? "Khách trả trước" : "Đang nợ"}</p>
            <p className="text-2xl font-semibold">{money(Math.abs(balance))}</p>
            {left > 0 && left !== balance && (
              <p className="text-muted-foreground">Riêng đơn của bạn: {money(left)}</p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">Khách này không có công nợ với đơn của bạn.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {seesDebt && (
            <Button
              size="lg"
              variant="outline"
              disabled={!statement}
              onClick={() => statement && void shareFile(statement, ZALO)}
            >
              <BrandIcon app={ZALO} className="size-5 rounded-md" />
              Gửi công nợ
            </Button>
          )}
          {can("debt") && (
            <>
              <Button size="lg" variant="outline" onClick={() => setModal("return")}>
                Trả hàng
              </Button>
              <Button size="lg" className={goldButton} onClick={() => setModal("receipt")}>
                Thu tiền
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="min-h-0 overflow-y-auto">
        {seesDebt && (
          <Figures
            className="mx-4 mt-4"
            items={[
              { label: "Nợ đầu kỳ", value: money(customer.opening) },
              { label: "Đã mua", value: money(bought), note: `${slips.length} phiếu` },
              { label: "Đã trả tiền", value: money(paid) },
              { label: "Đã trả hàng", value: money(returned) },
            ]}
          />
        )}

        <Tabs
          key={seesDebt ? "debt" : "plain"}
          defaultValue={seesDebt ? "ledger" : seesOrders ? "orders" : "goods"}
          className="p-4"
        >
          <TabsList className="group-data-horizontal/tabs:h-9">
            {seesDebt && (
              <TabsTrigger value="ledger" className="px-3">
                Sổ nợ
              </TabsTrigger>
            )}
            {seesOrders && (
              <TabsTrigger value="orders" className="px-3">
                Đơn đặt hàng
              </TabsTrigger>
            )}
            <TabsTrigger value="goods" className="px-3">
              Hàng đã lấy
            </TabsTrigger>
            <TabsTrigger value="info" className="px-3">
              Thông tin
            </TabsTrigger>
          </TabsList>
          <TabsContent value="ledger">
            {entries.length === 0 && customer.opening === 0 ? (
              <Empty>Chưa có giao dịch. Phiếu xuất đầu tiên sẽ hiện ở đây.</Empty>
            ) : (
              <ul className="divide-y">
                {entries.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setDoc({ kind: e.kind, id: e.id })}
                      className="flex w-full items-center justify-between gap-4 rounded-md px-2 py-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="min-w-0">
                        <span className="font-medium">{KIND_LABEL[e.kind]}</span>
                        <span className="block text-muted-foreground">
                          {e.no}, {date(e.date)}
                        </span>
                        <span className="block text-muted-foreground">{e.detail}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="text-right whitespace-nowrap">
                          <span className={cn("font-medium", e.delta < 0 && "text-primary")}>
                            {e.delta > 0 ? "+" : "−"}
                            {money(Math.abs(e.delta))}
                          </span>
                          <span className="block text-muted-foreground">còn {money(e.balance)}</span>
                        </span>
                        <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
                      </span>
                    </button>
                  </li>
                ))}
                <li className="flex justify-between px-2 py-3 text-muted-foreground">
                  <span>Nợ đầu kỳ</span>
                  <span>{money(customer.opening)}</span>
                </li>
              </ul>
            )}
          </TabsContent>
          {seesOrders && (
            <TabsContent value="orders" className="flex flex-col gap-3 pt-2">
              {hasEdit("orders") && (
                <Link
                  href={`/dat-hang?khach=${customer.id}`}
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), "self-start")}
                >
                  <PlusIcon />
                  Lên đơn cho khách này
                </Link>
              )}
              {orders.length === 0 ? (
                <Empty>Khách này chưa có đơn đặt hàng nào.</Empty>
              ) : (
                <ul className="divide-y">
                  {orders.map((o) => {
                    const total = orderTotal(o);
                    const who = staffOf(o);
                    return (
                      <li key={o.id}>
                        <Link
                          href={`/dat-hang?don=${o.id}`}
                          className="flex w-full items-start justify-between gap-4 rounded-md px-2 py-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <span className="min-w-0">
                            <span className="font-medium">{o.no}</span>
                            <span className="text-muted-foreground">, ngày {date(o.date)}</span>
                            <span className="block text-muted-foreground">
                              {o.lines.map((l) => orderLineFull(data, l)).join("; ") || "Chưa ghi hàng"}
                            </span>
                            {who && (
                              <span className="block text-muted-foreground">Phụ trách: {who}</span>
                            )}
                          </span>
                          <span className="shrink-0 text-right whitespace-nowrap">
                            <StageBadge stage={o.stage} />
                            <span className="mt-1 block text-muted-foreground">
                              {total === null ? "Chưa đủ số tính tiền" : money(total)}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </TabsContent>
          )}
          <TabsContent value="goods" className="flex flex-col gap-5 pt-2">
            {slips.length === 0 && <Empty>Khách này chưa lấy hàng lần nào.</Empty>}
            {slips.map((s) => (
              <section key={s.id}>
                <header className="mb-1 flex items-center justify-between gap-3">
                  <h3 className="font-semibold">
                    {date(s.date)}{" "}
                    <span className="font-normal text-muted-foreground">phiếu {s.no}</span>
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDoc({ kind: "slip", id: s.id })}
                  >
                    Xem phiếu
                  </Button>
                </header>
                <table className="w-full">
                  <thead className="text-left text-muted-foreground">
                    <tr className="border-b [&_th]:py-1.5 [&_th]:font-medium">
                      <th>Mặt hàng</th>
                      <th className="text-right">Cây</th>
                      <th className="pl-3 text-right">Ký tính tiền</th>
                      <th className="hidden pl-3 text-right sm:table-cell">Đơn giá</th>
                      <th className="pl-3 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {s.lines.map((l, i) => {
                      const lots = lotsOf(data, l);
                      const back = returnedKg(data, s.id, i);
                      return (
                        <tr key={i} className="align-top [&_td]:py-2">
                          <td>
                            {[l.label, slipLineColor(data, l)].filter(Boolean).join(", ")}
                            <span className="block text-muted-foreground">
                              {l.productId === null
                                ? "Giao thẳng"
                                : lots.length > 0 && `Mẻ ${lots.join(", ")}`}
                            </span>
                            {back > 0 && (
                              <span className="block text-warning">Khách đã trả {kg(back)}</span>
                            )}
                          </td>
                          <td className="text-right">{l.rolls.length}</td>
                          <td className="pl-3 text-right">{kgNum(lineNet(l))}</td>
                          <td className="hidden pl-3 text-right sm:table-cell">{num(l.price)}</td>
                          <td className="pl-3 text-right font-medium">{num(lineTotal(l))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            ))}
          </TabsContent>
          <TabsContent value="info" className="flex flex-col gap-4 pt-2">
            <dl className="grid grid-cols-[7rem_1fr] gap-y-2 [&_dt]:text-muted-foreground">
              <dt>Điện thoại</dt>
              <dd>
                {customer.phone ? (
                  <a
                    className="underline underline-offset-3"
                    href={`tel:${customer.phone.replace(/\s/g, "")}`}
                  >
                    {customer.phone}
                  </a>
                ) : (
                  "Chưa có"
                )}
              </dd>
              <dt>Địa chỉ</dt>
              <dd>{customer.address || "Chưa có"}</dd>
              {seesDebt && (
                <>
                  <dt>Nợ đầu kỳ</dt>
                  <dd>{money(customer.opening)}</dd>
                </>
              )}
              <dt>Ghi chú</dt>
              <dd>{customer.note || "Không có"}</dd>
            </dl>
            <div className="flex gap-2">
              {can("customers") && (
                <Button variant="outline" size="lg" onClick={() => setModal("edit")}>
                  Sửa thông tin
                </Button>
              )}
              {can("customers") && entries.length === 0 && !hasOrders && (
                <Button variant="destructive" size="lg" onClick={() => setModal("delete")}>
                  Xoá khách
                </Button>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <ReceiptDialog {...bind("receipt")} customer={customer} onDone={finish} />
      <ReturnDialog {...bind("return")} customer={customer} onDone={finish} />
      <CustomerFormDialog {...bind("edit")} customer={customer} />
      <Confirm
        {...bind("delete")}
        title={`Xoá ${customer.name}?`}
        body="Thông tin liên hệ của khách sẽ mất và không lấy lại được."
        action="Xoá khách"
        onConfirm={() => {
          const ok = attempt((d) => {
            deleteCustomer(d, customer.id);
            return true;
          });
          if (!ok) return;
          toast("Đã xoá khách.");
          onClose();
        }}
      />
      <DocumentDialog doc={doc} onClose={() => setDoc(null)} />
    </>
  );
}
