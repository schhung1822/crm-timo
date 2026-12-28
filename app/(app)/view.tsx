"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "cn";
import {
  AlarmClockIcon,
  ArrowDownRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  BadgeDollarSignIcon,
  BanknoteIcon,
  CalculatorIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  ClipboardPlusIcon,
  HandCoinsIcon,
  HourglassIcon,
  LayersIcon,
  MinusIcon,
  PackageCheckIcon,
  PackagePlusIcon,
  RadarIcon,
  TrendingUpIcon,
  TriangleAlertIcon,
  TruckIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import { useCanSee, useHasEdit, useOwnDebts } from "@/components/app/access";
import { PageTitle, Swatch, goldButton } from "@/components/app/bits";
import { PaceChart, SegmentBar } from "@/components/app/charts";
import { CustomerDialog, useCustomerDialog } from "@/components/app/customer-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { compactMoney, kg, money, num, sumKg, today } from "@/lib/format";
import { phoneLabel, type LeadPage } from "@/lib/leads";
import { StageBadge } from "@/components/app/stage";
import type { Stage } from "@/lib/types";
import {
  changePct,
  greeting,
  lowStock,
  monthPace,
  ordersToShip,
  pipeline,
  receivable,
  stageSince,
  STUCK_DAYS,
  stuckOrders,
  unpaidOrders,
  weekdayDate,
} from "@/lib/overview";
import { COST_PENDING_LABEL, costPending, monthProfit } from "@/lib/profit";
import { daysSince, LATE_DAYS, lateCustomers, slipNet } from "@/lib/queries";
import { paymentProofs } from "@/lib/orders";
import { useData, useSessionUser } from "@/lib/store";
import { ago } from "./lead/bits";
import { SalesRankCard } from "./sales-rank";

/** Số dòng hiện ở mỗi mục việc. */
const TOP = 4;
/** Số ô số liệu ở đầu trang. */
const TILES = 4;

const row =
  "flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted";
const moreLink =
  "inline-flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

/** "T11" từ "2026-11". */
const shortMonth = (ym: string) => `T${Number(ym.slice(5, 7))}`;
const monthName = (ym: string) => `tháng ${Number(ym.slice(5, 7))}`;

export function OverviewView() {
  const data = useData();
  const user = useSessionUser();
  const customer = useCustomerDialog();
  // Chỉ hiện số liệu và việc thuộc những mục vai trò này được xem.
  const sees = useCanSee();
  const edits = useHasEdit();
  const now = today();
  const leads = useNewLeads(sees("leads"));
  const [clock] = useState(() => Date.now());

  const pace = monthPace(data, now);
  const own = useOwnDebts();
  const debt = receivable(data, own);
  const late = lateCustomers(data, own);
  const lateTotal = late.reduce((n, r) => n + r.balance, 0);
  const flow = pipeline(data);
  const toShip = ordersToShip(data);
  const stuck = stuckOrders(data, new Set(toShip.map((x) => x.order.id)));
  const unpaid = unpaidOrders(data);
  const stock = lowStock(data);
  const pricing = data.orders.flatMap((order) => {
    const kind = costPending(data, order);
    return kind ? [{ order, kind }] : [];
  });
  const profit = monthProfit(data, pace.ym);
  const inStock = data.rolls.filter((r) => r.slipId === null);
  const held = inStock.filter((r) => r.orderId !== null).length;
  const slipsToday = data.slips.filter((s) => s.date === now);
  const paidToday = data.receipts.filter((r) => r.date === now).reduce((n, r) => n + r.amount, 0);
  const newToday = data.orders.filter((o) => o.date === now).length;
  const doneThisMonth = data.orders.filter(
    (o) => o.stage === "done" && stageSince(o).startsWith(pace.ym),
  ).length;

  const happened = [
    sees("orders") && newToday > 0 && `${num(newToday)} đơn mới`,
    sees("export") &&
      slipsToday.length > 0 &&
      `${num(slipsToday.length)} phiếu xuất${
        sees("reports") ? ` (${compactMoney(slipsToday.reduce((n, s) => n + s.total, 0))})` : ""
      }`,
    sees("debt") && paidToday > 0 && `thu ${compactMoney(paidToday)}`,
  ].filter((x): x is string => !!x);

  const offered: (Action | false)[] = [
    edits("orders") && { href: "/dat-hang?moi=1", label: "Lên đơn", icon: ClipboardPlusIcon },
    edits("export") && { href: "/xuat-kho", label: "Xuất kho", icon: TruckIcon },
    edits("import") && { href: "/nhap-kho", label: "Nhập kho", icon: PackagePlusIcon },
    edits("debt") && { href: "/cong-no", label: "Thu tiền", icon: HandCoinsIcon },
  ];
  const actions = offered.filter((x): x is Action => !!x);

  const tiles = [
    sees("reports") && (
      <Tile
        key="sold"
        label={`Hàng xuất ${shortMonth(pace.ym)}`}
        href="/bao-cao"
        icon={TrendingUpIcon}
        value={<Amount value={pace.sold} />}
      >
        <Delta now={pace.sold} before={pace.soldBefore} versus={shortMonth(pace.prev)} />
      </Tile>
    ),
    (sees("reports") || sees("debt")) && (
      <Tile
        key="paid"
        label={`Đã thu ${shortMonth(pace.ym)}`}
        href={sees("debt") ? "/cong-no" : "/bao-cao"}
        icon={BanknoteIcon}
        value={<Amount value={pace.collected} />}
      >
        <Delta now={pace.collected} before={pace.collectedBefore} versus={shortMonth(pace.prev)} />
      </Tile>
    ),
    sees("debt") && (
      <Tile
        key="debt"
        label={own ? "Khách nợ đơn của bạn" : "Khách đang nợ"}
        href="/cong-no"
        icon={WalletIcon}
        value={<Amount value={debt.total} />}
      >
        {debt.customers ? `${num(debt.customers)} khách` : "Không khách nào đang nợ"}
        {lateTotal > 0 && (
          <>
            {", "}
            <span className="inline-flex items-center gap-1 font-medium text-warning">
              <TriangleAlertIcon className="size-3.5" />
              {compactMoney(lateTotal)} quá {LATE_DAYS} ngày
            </span>
          </>
        )}
      </Tile>
    ),
    // Giá nhập và lãi chỉ cho người xem được mục Nhà cung cấp.
    sees("reports") && sees("suppliers") && (
      <Tile
        key="profit"
        label={`Lãi tạm tính ${shortMonth(pace.ym)}`}
        href="/bao-cao"
        icon={BadgeDollarSignIcon}
        value={profit.counted.length ? <Amount value={profit.total.profit} /> : "Chưa có"}
      >
        {profit.counted.length === 0
          ? "Chưa đơn, phiếu nào đủ giá bán và giá nhập để tính"
          : `${profit.total.margin === null ? "" : `${percent(profit.total.margin)} doanh thu, `}tính trên ${num(
              profit.counted.length,
            )}/${num(profit.docs.length)} đơn, phiếu`}
      </Tile>
    ),
    sees("orders") && (
      <Tile
        key="orders"
        label="Đơn đang chạy"
        href="/dat-hang"
        icon={ClipboardListIcon}
        value={<Count value={flow.open} unit="đơn" />}
      >
        {flow.value > 0 ? `Bán tạm tính ${compactMoney(flow.value)}` : "Chưa đơn nào có giá bán"}
      </Tile>
    ),
    sees("stock") && (
      <Tile
        key="stock"
        label="Tồn kho"
        href="/ton-kho"
        icon={LayersIcon}
        value={<Count value={inStock.length} unit="cây" />}
      >
        {kg(sumKg(inStock.map((r) => r.kg)))}
        {held > 0 && `, giữ cho đơn ${num(held)} cây`}
      </Tile>
    ),
    sees("export") && (
      <Tile
        key="shipped"
        label="Xuất hôm nay"
        href="/xuat-kho"
        icon={TruckIcon}
        value={<Count value={slipsToday.length} unit="phiếu" />}
      >
        {slipsToday.length ? kg(sumKg(slipsToday.map(slipNet))) : "Chưa xuất phiếu nào"}
      </Tile>
    ),
  ]
    .filter(Boolean)
    .slice(0, TILES);

  const tracked: (Group | false | null)[] = [
    sees("orders") && {
      key: "ship",
      title: "Hàng đã về, chờ xuất",
      icon: PackageCheckIcon,
      count: toShip.length,
      empty: "Không có đơn nào chờ xuất",
      more: "/dat-hang",
      rows: toShip.slice(0, TOP).map(({ order, held: kept, ready }) => {
        const canShip = (kept > 0 || ready) && edits("export");
        return (
          <li key={order.id}>
            <Link
              href={canShip ? `/xuat-kho?don=${order.id}` : `/dat-hang?don=${order.id}`}
              className={row}
            >
              <Line
                name={order.customer}
                note={`${order.no}, ${kept ? `${num(kept)} cây đang giữ` : ready ? "kho có sẵn" : "chưa nhập kho"}`}
              />
              <span className="shrink-0 rounded-md bg-gold px-2.5 py-1 text-xs font-semibold text-navy">
                {canShip ? "Xuất kho" : kept > 0 || ready ? "Xem đơn" : "Kiểm hàng"}
              </span>
            </Link>
          </li>
        );
      }),
    },
    sees("orders") &&
      unpaid.length > 0 && {
        key: "unpaid",
        title: "Đã xuất, chờ hoàn thành",
        icon: HandCoinsIcon,
        count: unpaid.length,
        empty: "",
        more: "/dat-hang",
        rows: unpaid.slice(0, TOP).map(({ order, days }) => (
          <li key={order.id}>
            <Link href={`/dat-hang?don=${order.id}`} className={row}>
              <Line
                name={order.customer}
                note={`${order.no}, ${
                  paymentProofs(order).length
                    ? "đã có ảnh, chuyển sang Hoàn thành"
                    : "cần ảnh khách thanh toán"
                }`}
              />
              <span className="shrink-0 font-medium">{days} ngày</span>
              <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        )),
      },
    sees("orders") && {
      key: "stuck",
      title: "Đơn cần hối hàng",
      icon: HourglassIcon,
      count: stuck.length,
      empty: `Không đơn nào đứng yên quá ${STUCK_DAYS} ngày`,
      more: "/dat-hang",
      rows: stuck.slice(0, TOP).map(({ order, days }) => (
        <li key={order.id}>
          <Link href={`/dat-hang?don=${order.id}`} className={row}>
            <Line name={order.customer} note={order.no} stage={order.stage} />
            <span className={cn("shrink-0 font-medium", days >= 5 && "text-destructive")}>
              {days} ngày
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      )),
    },
    sees("orders") &&
      sees("suppliers") && {
        key: "pricing",
        title: "Đơn chờ chốt giá nhập",
        icon: CalculatorIcon,
        count: pricing.length,
        empty: "Đơn nào cũng đã chốt giá nhập",
        more: "/dat-hang",
        rows: pricing.slice(0, TOP).map(({ order, kind }) => (
          <li key={order.id}>
            <Link href={`/dat-hang?don=${order.id}`} className={row}>
              <Line name={order.customer} note={order.no} stage={order.stage} />
              <span className="shrink-0 rounded-md bg-warning-soft px-2 py-1 text-xs font-medium text-warning">
                {COST_PENDING_LABEL[kind]}
              </span>
            </Link>
          </li>
        )),
      },
    sees("debt") && {
      key: "late",
      title: `Khách nợ quá ${LATE_DAYS} ngày`,
      icon: AlarmClockIcon,
      count: late.length,
      empty: "Không khách nào nợ quá hạn",
      more: "/cong-no",
      rows: late.slice(0, TOP).map(({ customer: c, balance, since }) => (
        <li key={c.id}>
          <button type="button" onClick={() => customer.open(c.id)} className={row}>
            <Line name={c.name} note={since ? `nợ ${daysSince(since)} ngày` : "nợ từ đầu kỳ"} />
            <span className="shrink-0 font-medium">{money(balance)}</span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      )),
    },
    leads && {
      key: "leads",
      title: "Lead mới chờ liên hệ",
      icon: RadarIcon,
      count: leads.counts.new,
      empty: "Không có lead mới nào chờ liên hệ",
      more: "/lead",
      rows: leads.leads.slice(0, TOP).map((l) => (
        <li key={l.id}>
          <Link href="/lead" className={row}>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-medium">
                {l.summary || l.author || "Bài viết cần mua hàng"}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {l.phones[0] && (
                  <span className="font-medium text-foreground">{phoneLabel(l.phones[0])}, </span>
                )}
                {[l.groupName, ago(l.postedAt ?? l.createdAt, clock)].filter(Boolean).join(", ")}
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      )),
    },
    sees("stock") && {
      key: "low",
      title: "Vải sắp hết",
      icon: LayersIcon,
      count: stock.low.length,
      empty: stock.out
        ? `Không màu nào sắp hết, ${num(stock.out)} màu đã hết hàng`
        : "Màu nào cũng còn đủ",
      more: "/ton-kho",
      note: stock.out ? `${num(stock.out)} màu khác đã hết hàng.` : undefined,
      rows: stock.low.slice(0, TOP).map((x) => (
        <li key={x.key}>
          <Link href="/ton-kho" className={row}>
            <Swatch hex={x.hex} />
            <Line name={x.product} note={x.color} />
            <span className="shrink-0 font-medium">còn {num(x.left)} cây</span>
          </Link>
        </li>
      )),
    },
  ];
  const groups = tracked.filter((g): g is Group => !!g);
  const busy = groups.filter((g) => g.count > 0);
  const clear = groups.filter((g) => g.count === 0);
  const todo = busy.reduce((n, g) => n + g.count, 0);
  const side = sees("orders") || sees("reports");

  return (
    <>
      <PageTitle title="Tổng quan" />

      <header className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xl leading-tight font-semibold text-balance md:text-2xl">
            {greeting()}
            {user?.displayName && `, ${user.displayName}`}
          </p>
          <p className="mt-1 text-muted-foreground">
            {weekdayDate(now)}
            {happened.length > 0 && `. Hôm nay: ${happened.join(", ")}.`}
          </p>
        </div>
        {actions.length > 0 && (
          <nav
            aria-label="Thao tác nhanh"
            className="grid shrink-0 gap-2 sm:flex"
            style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
          >
            {actions.map((a, i) => (
              <Link
                key={a.href}
                href={a.href}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:flex-row sm:gap-2 sm:rounded-lg sm:px-3.5 sm:py-0 sm:text-sm",
                  i === 0
                    ? goldButton
                    : "bg-card ring-1 ring-foreground/10 hover:bg-muted sm:ring-input",
                )}
              >
                <a.icon className="size-5 sm:size-4" />
                {a.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      {tiles.length > 0 && (
        <div
          className={cn(
            "grid grid-cols-2 gap-3",
            tiles.length >= 4 ? "lg:grid-cols-4" : tiles.length === 3 && "lg:grid-cols-3",
          )}
        >
          {tiles}
        </div>
      )}

      <div
        className={cn(
          "mt-6 grid items-start gap-x-4 gap-y-6",
          side && "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
        )}
      >
        <section aria-labelledby="todo-title" className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <h2 id="todo-title" className="font-semibold">
              Việc cần làm
            </h2>
            {todo > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                {num(todo)}
              </span>
            )}
          </div>
          {groups.length === 0 ? (
            <p className="text-muted-foreground">
              Tài khoản của bạn chưa được cấp mục nào có việc cần theo dõi.
            </p>
          ) : busy.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl bg-card px-4 py-5 ring-1 ring-foreground/10">
              <CircleCheckIcon className="size-6 shrink-0 text-success" />
              <p>
                <span className="block font-medium">Không còn việc nào tồn đọng</span>
                <span className="block text-sm text-muted-foreground">
                  Các mục bạn theo dõi đều đang ổn.
                </span>
              </p>
            </div>
          ) : (
            <div className="-mb-3 gap-3 md:columns-2">
              {busy.map((g) => (
                // Khoảng cách nằm ở phần đệm của khung bọc: lề dưới ở cuối cột bị trình duyệt cắt mất.
                <div key={g.key} className="break-inside-avoid pb-3">
                  <Todo group={g} />
                </div>
              ))}
            </div>
          )}
          {busy.length > 0 && clear.length > 0 && (
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
              {clear.map((g) => (
                <li key={g.key} className="flex items-center gap-1.5">
                  <CircleCheckIcon className="size-4 shrink-0 text-success" />
                  {g.empty}
                </li>
              ))}
            </ul>
          )}
        </section>

        {side && (
          <div className="grid min-w-0 items-start gap-3 md:grid-cols-2 xl:grid-cols-1">
            {/* Doanh số là số liệu báo cáo, tính trên đơn đặt hàng: cần xem được cả hai mục. */}
            {sees("orders") && sees("reports") && <SalesRankCard ym={pace.ym} />}
            {sees("orders") && (
              <Card size="sm">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-3">
                    <h2>Đơn đang chạy</h2>
                    <Link href="/dat-hang" className={moreLink}>
                      Mở bảng đơn
                      <ArrowRightIcon className="size-3.5" />
                    </Link>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {flow.open === 0 ? (
                    <p className="text-muted-foreground">Chưa có đơn nào đang chạy.</p>
                  ) : (
                    <>
                      <SegmentBar
                        label="Số đơn ở từng bước"
                        parts={flow.steps.map((s, i) => ({
                          key: s.id,
                          label: s.label,
                          value: s.count,
                          color: `var(--ramp-${i + 1})`,
                        }))}
                      />
                      <ul className="mt-2 divide-y">
                        {flow.steps.map((s, i) => (
                          <li key={s.id} className="flex items-center gap-3 py-2">
                            <span
                              aria-hidden="true"
                              className="size-2.5 shrink-0 rounded-[3px]"
                              style={{ background: `var(--ramp-${i + 1})` }}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{s.label}</span>
                              <span className="block text-xs text-muted-foreground">
                                {s.count === 0
                                  ? "không có đơn"
                                  : s.oldest === 0
                                    ? "mới trong hôm nay"
                                    : `lâu nhất ${num(s.oldest)} ngày`}
                              </span>
                            </span>
                            <span
                              className={cn(
                                "shrink-0 text-base font-semibold",
                                s.count === 0 && "text-muted-foreground",
                              )}
                            >
                              {num(s.count)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <p className="mt-2 border-t pt-2.5 text-xs text-muted-foreground">
                    Hoàn thành trong {monthName(pace.ym)}: {num(doneThisMonth)} đơn.
                  </p>
                </CardContent>
              </Card>
            )}

            {sees("reports") && (
              <Card size="sm">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-3">
                    <h2>Hàng xuất cộng dồn</h2>
                    <Link href="/bao-cao" className={moreLink}>
                      Báo cáo
                      <ArrowRightIcon className="size-3.5" />
                    </Link>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <PaceChart
                    points={pace.points}
                    names={[`Tháng ${Number(pace.ym.slice(5, 7))}`, `Tháng ${Number(pace.prev.slice(5, 7))}`]}
                  />
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>

      <CustomerDialog id={customer.id} onClose={customer.close} />
    </>
  );
}

type Action = { href: string; label: string; icon: LucideIcon };

type Group = {
  key: string;
  title: string;
  icon: LucideIcon;
  count: number;
  /** Câu hiện khi mục không còn việc nào */
  empty: string;
  /** Trang xem đầy đủ khi danh sách bị cắt bớt */
  more: string;
  /** Dòng ghi thêm ở cuối thẻ */
  note?: string;
  rows: ReactNode[];
};

/** Lead mới trong phạm vi người này được thấy. Chưa có bảng lead hoặc máy chủ lỗi thì coi như không có mục này. */
function useNewLeads(enabled: boolean) {
  const [page, setPage] = useState<Pick<LeadPage, "leads" | "counts"> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch("/api/leads?status=new", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: Partial<LeadPage> | null) => {
        if (alive && body && Array.isArray(body.leads) && typeof body.counts?.new === "number")
          setPage({ leads: body.leads, counts: body.counts });
      })
      .catch(() => {
        // Mất mạng: trang Tổng quan vẫn dùng được, chỉ thiếu mục lead.
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return enabled ? page : null;
}

const percent = (ratio: number) =>
  `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(ratio * 100)}%`;

/** Số tiền viết gọn, đơn vị nhỏ hơn con số: 88,2 tr. */
function Amount({ value }: { value: number }) {
  const [figure, unit = "đ"] = compactMoney(value).split(" ");
  return <Count value={figure} unit={unit} title={money(value)} />;
}

function Count({ value, unit, title }: { value: number | string; unit: string; title?: string }) {
  return (
    <span title={title}>
      {typeof value === "number" ? num(value) : value}
      <span className="ml-1 text-base font-medium">{unit}</span>
    </span>
  );
}

/** So với cùng kỳ tháng trước. Màu luôn đi kèm mũi tên và dấu, không đứng một mình. */
function Delta({ now, before, versus }: { now: number; before: number; versus: string }) {
  const pct = changePct(now, before);
  if (pct === null) return <>Cùng kỳ {versus} chưa có số để so</>;
  const Icon = pct > 0 ? ArrowUpRightIcon : pct < 0 ? ArrowDownRightIcon : MinusIcon;
  return (
    <>
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-medium",
          pct > 0 ? "text-success" : pct < 0 ? "text-destructive" : "text-foreground",
        )}
      >
        <Icon className="size-3.5" />
        <span className="sr-only">{pct > 0 ? "tăng" : pct < 0 ? "giảm" : "không đổi"}</span>
        {pct > 0 ? "+" : pct < 0 ? "−" : ""}
        {num(Math.abs(pct))}%
      </span>{" "}
      so với <span className="whitespace-nowrap">cùng kỳ {versus}</span>
    </>
  );
}

/** Ô số liệu: nhãn, con số chính và một dòng ghi chú. Bấm vào để mở trang chi tiết. */
function Tile({
  label,
  href,
  icon: Icon,
  value,
  children,
}: {
  label: string;
  href: string;
  icon: LucideIcon;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex min-w-0 flex-col rounded-xl bg-card p-3.5 ring-1 ring-foreground/10 outline-none transition-shadow hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4"
    >
      <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span className="min-w-0 leading-tight">{label}</span>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary max-sm:hidden">
          <Icon className="size-4" />
        </span>
      </span>
      <span className="mt-2 text-2xl leading-none font-semibold normal-nums sm:mt-1.5 sm:text-[28px]">
        {value}
      </span>
      <span className="mt-2 text-xs leading-relaxed text-muted-foreground">{children}</span>
    </Link>
  );
}

function Line({ name, note, stage }: { name: string; note: string; stage?: Stage }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate font-medium">{name}</span>
      {stage ? (
        <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          {note}
          <StageBadge stage={stage} className="py-0.5" />
        </span>
      ) : (
        <span className="block truncate text-xs text-muted-foreground">{note}</span>
      )}
    </span>
  );
}

function Todo({ group: g }: { group: Group }) {
  return (
    <Card size="sm" className="gap-2 pb-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
            <g.icon className="size-4" />
          </span>
          <h3 className="min-w-0 flex-1">{g.title}</h3>
          <span className="min-w-7 rounded-full bg-primary px-2 py-0.5 text-center text-sm font-semibold text-primary-foreground">
            {num(g.count)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0 group-data-[size=sm]/card:px-0">
        <ul className="divide-y border-t">{g.rows}</ul>
        {g.count > TOP && (
          <Link
            href={g.more}
            className="block border-t py-2.5 text-center text-sm font-medium text-primary outline-none hover:bg-muted/60 focus-visible:bg-muted"
          >
            Xem thêm {num(g.count - TOP)}
          </Link>
        )}
        {g.note && (
          <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">{g.note}</p>
        )}
      </CardContent>
    </Card>
  );
}
