import type { Metadata } from "next";
import { DebtView } from "./view";

export const metadata: Metadata = { title: "Công nợ" };

export default function Page() {
  return <DebtView />;
}
