import type { Metadata } from "next";
import { SuppliersView } from "./view";

export const metadata: Metadata = { title: "Nhà cung cấp" };

export default function Page() {
  return <SuppliersView />;
}
