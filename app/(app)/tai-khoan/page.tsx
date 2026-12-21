import type { Metadata } from "next";
import { AccountsView } from "./view";

export const metadata: Metadata = { title: "Tài khoản" };

export default function Page() {
  return <AccountsView />;
}
