"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "cn";
import { DownloadIcon, LoaderCircleIcon } from "lucide-react";
import { BrandIcon } from "@/components/app/brand-icon";
import { Button } from "@/components/ui/button";
import type { PdfFile } from "@/lib/pdf";
import { downloadFile, shareFile, ZALO } from "@/lib/share";
import { toast } from "@/lib/toast";

export type Pdf = {
  file: File;
  /** Ký tự phông chữ của tệp không có nên bị bỏ */
  skipped: string[];
};

/** Chờ một nhịp rồi mới dựng: trang hiện xong trước, và sửa liên tiếp thì chỉ dựng lần cuối. */
const DELAY = 300;

/**
 * Dựng sẵn tệp PDF sau khi trang hiện, để bấm gửi là có tệp liền (trình duyệt chỉ cho chia sẻ trong
 * lúc bấm). `key` đại diện cho nội dung: đổi thì dựng lại, null thì không dựng. Phần tạo PDF
 * (lib/pdf.ts) kéo theo thư viện nặng nên chỉ nạp ở đây, lúc cần.
 */
export function usePdfFile(
  name: string,
  key: string | null,
  build: (make: typeof import("@/lib/pdf")) => Promise<PdfFile>,
): Pdf | null {
  const [made, setMade] = useState<{ key: string; pdf: PdfFile } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let gone = false;
    const timer = setTimeout(() => {
      import("@/lib/pdf").then(build).then(
        (pdf) => !gone && setMade({ key, pdf }),
        () => !gone && toast("Không tạo được tệp PDF. Hãy tải lại trang rồi thử lại.", "error"),
      );
    }, DELAY);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // `build` là hàm mới mỗi lần dựng; `key` đã đại diện cho nội dung của nó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const pdf = made?.key === key ? made.pdf : null;
  return useMemo(
    () =>
      pdf && {
        file: new File([pdf.blob], name, { type: "application/pdf" }),
        skipped: pdf.skipped,
      },
    [pdf, name],
  );
}

/** Tên tệp tải về: bỏ các ký tự hệ điều hành không cho đặt. */
export const pdfName = (name: string) =>
  `${name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "tai-lieu"}.pdf`;

type Props = {
  /** null khi tệp chưa dựng xong */
  pdf: Pdf | null;
  /** Không có gì để tải (tài liệu trống): nút khoá hẳn, không báo đang chờ */
  off?: boolean;
};

export function PdfDownload({ pdf, off }: Props) {
  return (
    <Button
      variant="ghost"
      className="h-10"
      disabled={!pdf}
      aria-label="Tải tệp PDF"
      onClick={() => pdf && downloadFile(pdf.file, pdf.file.name)}
    >
      {pdf || off ? <DownloadIcon /> : <LoaderCircleIcon className="animate-spin" />}
      <span className="max-sm:sr-only">Tải PDF</span>
    </Button>
  );
}

export function PdfShare({ pdf }: Props) {
  return (
    <Button
      variant="outline"
      className="h-10 bg-card"
      disabled={!pdf}
      aria-label="Gửi tệp PDF qua Zalo"
      onClick={() => pdf && void shareFile(pdf.file, ZALO)}
    >
      <BrandIcon app={ZALO} className="size-5 rounded-md" />
      <span className="max-sm:sr-only">Gửi Zalo</span>
    </Button>
  );
}

/** Số ký tự bị bỏ được liệt kê ra; nhiều hơn thì chỉ ghi số lượng. */
const LISTED = 12;

/** Dòng báo khi tệp PDF thiếu ký tự so với bản trên web (phông của tệp không có chữ Hán, biểu tượng cảm xúc…). */
export function PdfNotice({ pdf, className }: { pdf: Pdf | null; className?: string }) {
  if (!pdf?.skipped.length) return null;
  const { skipped } = pdf;
  return (
    <p
      className={cn(
        "rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm",
        className,
      )}
    >
      Tệp PDF sẽ thiếu {skipped.length} ký tự mà phông chữ của tệp không có:{" "}
      <span className="font-medium">{skipped.slice(0, LISTED).join(" ")}</span>
      {skipped.length > LISTED && " …"}. Trên web vẫn hiện đủ.
    </p>
  );
}
