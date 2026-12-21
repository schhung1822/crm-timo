import type { Metadata } from "next";
import { DocsView } from "./view";

export const metadata: Metadata = { title: "Tài liệu" };

export default function Page() {
  return <DocsView />;
}
