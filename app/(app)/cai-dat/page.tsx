import type { Metadata } from "next";
import { SettingsView } from "./view";

export const metadata: Metadata = { title: "Cài đặt" };

export default function Page() {
  return <SettingsView />;
}
