import type { Metadata } from "next";
import { StockView } from "./view";

export const metadata: Metadata = { title: { absolute: "Tồn kho · CRM TIMO" } };

export default function Page() {
  return <StockView />;
}
