import type { Metadata } from "next";
import { Suspense } from "react";
import { TextDocView } from "./view";

export const metadata: Metadata = { title: "Tài liệu" };

export default function Page() {
  // Mã tài liệu trên đường dẫn chỉ biết lúc mở trang, nên phần đọc nó nằm trong Suspense.
  return (
    <Suspense>
      <TextDocView />
    </Suspense>
  );
}
