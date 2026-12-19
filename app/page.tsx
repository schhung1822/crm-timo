import type { Metadata } from "next";
import { TodayView } from "./view";

export const metadata: Metadata = { title: { absolute: "Việc hôm nay · CRM TIMO" } };

export default function Page() {
  return <TodayView />;
}
