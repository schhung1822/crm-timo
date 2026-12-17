import type { Metadata } from "next";
import { ReportView } from "./view";

export const metadata: Metadata = { title: "Báo cáo" };

export default function Page() {
  return <ReportView />;
}
