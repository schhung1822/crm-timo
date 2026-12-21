"use client";

import Link from "next/link";
import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import { CustomerDialog, useCustomerDialog } from "@/components/app/customer-dialog";
import { PageTitle, Swatch } from "@/components/app/bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { date, money, num, today } from "@/lib/format";
import { heldRolls, isWaiting, movedAt, orderReady, stageLabel } from "@/lib/orders";
import { canTake, daysSince, LATE_DAYS, lateCustomers } from "@/lib/queries";
import { FULL } from "@/lib/permissions";
import { useData, useSessionUser } from "@/lib/store";

/** Đơn đứng yên từ ngần này ngày thì nhắc hối nhà cung cấp. */
const STUCK_DAYS = 3;
/** Số dòng hiện ở mỗi mục. */
const TOP = 4;

const row =
  "flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted";

export function TodayView() {
  const data = useData();
  const customer = useCustomerDialog();
  // Chỉ hiện việc thuộc những mục vai trò này được xem.
  const can = useSessionUser()?.permissions ?? FULL;
  const sees = (s: keyof typeof can) => can[s] !== "none";

  const open = data.orders.filter((o) => o.stage !== "done");
  // Hàng đã nằm trong kho (giữ riêng cho đơn, hoặc kho có sẵn) hoặc đã về mà chưa nhập.
  const toShip = open
    .map((order) => ({
      order,
      held: heldRolls(data, order.id).length,
      ready: orderReady(data, order),
    }))
    .filter((x) => x.held > 0 || x.ready || x.order.stage === "arrived");
  const shipping = new Set(toShip.map((x) => x.order.id));
  const stuck = open
    .filter((o) => isWaiting(o) && !shipping.has(o.id))
    .map((order) => ({ order, days: daysSince((movedAt(order) || order.date).slice(0, 10)) }))
    .filter((x) => x.days >= STUCK_DAYS)
    .sort((a, b) => b.days - a.days);
  const late = lateCustomers(data);
  const low = data.products
    .flatMap((p) =>
      p.colors.map((c) => ({
        key: `${p.id}-${c.name}`,
        product: `${p.code} ${p.fabric}`,
        color: c.name,
        hex: c.hex,
        left: data.rolls.filter((r) => r.productId === p.id && r.color === c.name && canTake(r))
          .length,
      })),
    )
    .filter((x) => x.left <= data.settings.lowRolls)
    .sort((a, b) => a.left - b.left || a.product.localeCompare(b.product, "vi"));

  return (
    <>
      <PageTitle title="Việc hôm nay" />
      <p className="mb-3 font-semibold">Việc cần làm, {date(today())}</p>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        {sees("orders") && (
          <Todo
            title="Hàng đã về, chờ xuất"
            count={toShip.length}
            empty="Không có đơn nào chờ xuất."
            more="/dat-hang"
          >
            {toShip.slice(0, TOP).map(({ order, held, ready }) => {
              const canShip = held > 0 || ready;
              return (
                <li key={order.id}>
                  <Link
                    href={
                      canShip && can.export === "edit"
                        ? `/xuat-kho?don=${order.id}`
                        : `/dat-hang?don=${order.id}`
                    }
                    className={row}
                  >
                    <Line
                      name={order.customer}
                      note={`${order.no}, ${held ? `${num(held)} cây đang giữ` : ready ? "kho có sẵn" : "chưa nhập kho"}`}
                    />
                    <span className="shrink-0 rounded-md bg-gold px-2.5 py-1 text-xs font-semibold text-navy">
                      {canShip && can.export === "edit" ? "Xuất kho" : canShip ? "Xem đơn" : "Kiểm hàng"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </Todo>
        )}

        {sees("orders") && (
          <Todo
            title="Đơn cần hối hàng"
            count={stuck.length}
            empty={`Không đơn nào đứng yên quá ${STUCK_DAYS} ngày.`}
            more="/dat-hang"
          >
            {stuck.slice(0, TOP).map(({ order, days }) => (
              <li key={order.id}>
                <Link href={`/dat-hang?don=${order.id}`} className={row}>
                  <Line name={order.customer} note={`${order.no}, ${stageLabel(order.stage)}`} />
                  <span className={cn("shrink-0 font-medium", days >= 5 && "text-destructive")}>
                    {days} ngày
                  </span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </Todo>
        )}

        {sees("debt") && (
          <Todo
            title={`Khách nợ quá ${LATE_DAYS} ngày`}
            count={late.length}
            empty="Không khách nào nợ quá hạn."
            more="/cong-no"
          >
            {late.slice(0, TOP).map(({ customer: c, balance, since }) => (
              <li key={c.id}>
                <button type="button" onClick={() => customer.open(c.id)} className={row}>
                  <Line
                    name={c.name}
                    note={since ? `nợ ${daysSince(since)} ngày` : "nợ từ đầu kỳ"}
                  />
                  <span className="shrink-0 font-medium">{money(balance)}</span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </Todo>
        )}

        {sees("stock") && (
          <Todo title="Vải sắp hết" count={low.length} empty="Màu nào cũng còn đủ." more="/ton-kho">
            {low.slice(0, TOP).map((x) => (
              <li key={x.key}>
                <Link href="/ton-kho" className={row}>
                  <Swatch hex={x.hex} />
                  <Line name={x.product} note={x.color} />
                  <span className={cn("shrink-0 font-medium", x.left === 0 && "text-destructive")}>
                    {x.left ? `còn ${num(x.left)} cây` : "hết hàng"}
                  </span>
                </Link>
              </li>
            ))}
          </Todo>
        )}
      </div>

      <CustomerDialog id={customer.id} onClose={customer.close} />
    </>
  );
}

function Line({ name, note }: { name: string; note: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate font-medium">{name}</span>
      <span className="block truncate text-xs text-muted-foreground">{note}</span>
    </span>
  );
}

function Todo({
  title,
  count,
  empty,
  more,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  /** Trang xem đầy đủ khi danh sách bị cắt bớt */
  more: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm" className="gap-2 pb-0">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-3">
          <span>{title}</span>
          <span
            className={cn(
              "min-w-7 rounded-full px-2 py-0.5 text-center text-sm font-semibold",
              count ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {count}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0 group-data-[size=sm]/card:px-0">
        {count === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground">{empty}</p>
        ) : (
          <>
            <ul className="divide-y border-t">{children}</ul>
            {count > TOP && (
              <Link
                href={more}
                className="block border-t py-2.5 text-center text-sm font-medium text-primary outline-none hover:bg-muted/60 focus-visible:bg-muted"
              >
                Xem thêm {count - TOP}
              </Link>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
