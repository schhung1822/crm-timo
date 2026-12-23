"use client";

import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { useCanSee } from "@/components/app/access";

/** Dòng dẫn về trang Tài liệu ở đầu các trang con (một tài liệu, Bảng thông tin vải). */
export function Crumbs({ title, children }: { title: string; children?: React.ReactNode }) {
  const canSeeDocs = useCanSee()("docs");
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <nav aria-label="Đường dẫn" className="flex min-w-0 items-center gap-1.5 text-sm">
        {canSeeDocs && (
          <>
            <Link
              href="/tai-lieu"
              className="shrink-0 rounded-sm font-medium text-primary underline-offset-3 outline-none hover:underline focus-visible:underline"
            >
              Tài liệu
            </Link>
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </>
        )}
        <span aria-current="page" className="truncate text-muted-foreground">
          {title}
        </span>
      </nav>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
