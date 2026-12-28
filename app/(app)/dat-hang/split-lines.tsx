import { cn } from "cn";
import { orderLineFull } from "@/lib/fabrics";
import { orderSummary, splitFamily, splitNote } from "@/lib/orders";
import { useData } from "@/lib/store";
import type { Order } from "@/lib/types";

/**
 * Hàng của cùng đơn ban đầu mà đang nằm ở các đơn tách khác: chữ mờ, bên dưới ghi rõ ở đơn nào và đã về chưa.
 * Chỉ để người xem biết khách còn đặt gì, không tính vào đơn đang xem. Đơn chưa tách thì không hiện gì.
 */
export function SplitLines({
  order,
  summary,
  className,
}: {
  order: Order;
  /** Chỉ ghi tổng số mã, màu, cây thay vì từng dòng hàng */
  summary?: boolean;
  className?: string;
}) {
  const data = useData();
  const family = splitFamily(data, order);
  return family.map((x) => (
    <span key={x.id} className={cn("block text-muted-foreground", className)}>
      {(summary ? [orderSummary(x.lines)] : x.lines.map((l) => orderLineFull(data, l))).map((line, i) => (
        <span key={i} className="block truncate">
          {line}
        </span>
      ))}
      <span className="block text-xs italic">{splitNote(x)}</span>
    </span>
  ));
}
