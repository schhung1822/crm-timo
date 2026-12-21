import type { Metadata } from "next";
import { OrdersView } from "./view";

export const metadata: Metadata = { title: "Đặt hàng" };

export default function Page() {
  return <OrdersView />;
}
