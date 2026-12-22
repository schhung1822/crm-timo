import type { Metadata } from "next";
import { ColorsView } from "./view";

export const metadata: Metadata = { title: "Màu sắc" };

export default function Page() {
  return <ColorsView />;
}
