import type { Metadata } from "next";
import { FabricsView } from "./view";

export const metadata: Metadata = { title: "Bảng thông tin vải" };

export default function Page() {
  return <FabricsView />;
}
