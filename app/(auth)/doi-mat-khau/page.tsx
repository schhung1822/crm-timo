import type { Metadata } from "next";
import { ForcedPasswordChange } from "./view";

export const metadata: Metadata = { title: "Đổi mật khẩu" };

export default function Page() {
  return <ForcedPasswordChange />;
}
