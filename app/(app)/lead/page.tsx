import type { Metadata } from "next";
import { LeadsView } from "./view";

export const metadata: Metadata = { title: "Lead" };

export default function Page() {
  return <LeadsView />;
}
