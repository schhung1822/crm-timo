import type { Metadata } from "next";
import { SlipView } from "./view";

export const metadata: Metadata = { title: "Xuất kho" };

export default function Page() {
  return <SlipView />;
}
