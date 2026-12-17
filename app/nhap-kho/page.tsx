import type { Metadata } from "next";
import { ImportView } from "./view";

export const metadata: Metadata = { title: "Nhập kho" };

export default function Page() {
  return <ImportView />;
}
