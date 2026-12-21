import type { Metadata } from "next";
import { StockView } from "./view";

export const metadata: Metadata = { title: "Tồn kho" };

export default function Page() {
  return <StockView />;
}
