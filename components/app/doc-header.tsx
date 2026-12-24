"use client";

import { Fragment, useMemo } from "react";
import { cn } from "cn";
import { Photo } from "@/app/(app)/dat-hang/photos";
import { money } from "@/lib/format";
import { qrMatrix, qrPath } from "@/lib/qr";
import { headerLines } from "@/lib/slip-image";
import { useData } from "@/lib/store";
import { bankOf, plainText, vietQrPayload } from "@/lib/vietqr";
import mark from "@/public/img/logo/timo-mark-red.png";

/** Logo in trên phiếu: logo cơ sở tải lên ở Cài đặt, chưa có thì chữ M của TIMO bằng mực đỏ. */
export function DocLogo({ className }: { className?: string }) {
  const id = useData().settings.logo;
  if (id) return <Photo id={id} size="thumb" alt="" className={cn("object-contain", className)} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={mark.src} alt="" className={cn("object-contain", className)} />;
}

/**
 * Đầu phiếu bố cục như phiếu giấy của xưởng: logo và tên cơ sở bên trái, dòng giới thiệu, địa chỉ,
 * điện thoại canh giữa bằng mực đỏ; dưới gạch đỏ là tên chứng từ ở giữa trang.
 */
export function DocHeader({ title, lines }: { title: string; lines: string[] }) {
  const { settings } = useData();
  const { tagline, branches } = headerLines(settings);
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-start gap-3 border-b-2 border-slip pb-2">
        <div className="flex w-20 shrink-0 flex-col items-center gap-0.5 @sm:w-28">
          <DocLogo className="h-12 w-full @sm:h-14" />
          <p className="text-center text-[12px] leading-tight font-bold text-slip uppercase @sm:text-[14px]">
            {settings.shopName}
          </p>
        </div>
        <div className="min-w-0 flex-1 text-center text-slip">
          {tagline.map((t, i) => (
            <p key={i} className="text-[11px] leading-tight font-bold uppercase @sm:text-[13px]">
              {t}
            </p>
          ))}
          {branches.map((b, i) => (
            <Fragment key={i}>
              {b.address && (
                <p className="text-[10px] leading-snug font-semibold @sm:text-[11.5px]">
                  {b.label && `${b.label}: `}
                  {b.address}
                </p>
              )}
              {b.phone && (
                <p className="text-[13px] leading-tight font-bold @sm:text-[15px]">{b.phone}</p>
              )}
            </Fragment>
          ))}
        </div>
      </div>
      <div data-slip-title className="text-center">
        <p className="text-lg leading-tight font-bold text-slip uppercase">{title}</p>
        {lines.length > 0 && <p className="text-[12px] text-neutral-600">{lines.join(" · ")}</p>}
      </div>
    </header>
  );
}

/** Mã QR chuyển khoản vào tài khoản của cơ sở; chưa khai báo tài khoản ở Cài đặt thì không in. */
export function PayQr({
  amount,
  note,
  label = "Số tiền",
}: {
  amount: number;
  note: string;
  /** Tên của số tiền trên mã, vd. "Số tiền còn lại" */
  label?: string;
}) {
  const { bankBin, bankAccount, bankHolder } = useData().settings;
  const payload = bankBin && bankAccount ? vietQrPayload(bankBin, bankAccount, amount, note) : "";
  const grid = useMemo(() => (payload ? qrMatrix(payload) : null), [payload]);
  if (!grid) return null;
  const n = grid.length;
  const bank = bankOf(bankBin);
  return (
    <div className="flex items-center gap-3 rounded-md border border-neutral-300 p-2">
      <svg
        viewBox={`-3 -3 ${n + 6} ${n + 6}`}
        shapeRendering="crispEdges"
        className="size-24 shrink-0 bg-white"
        role="img"
        aria-label="Mã QR chuyển khoản"
      >
        <path d={qrPath(grid)} fill="#000" />
      </svg>
      <div className="min-w-0 text-[12px] leading-snug">
        <p className="font-bold">Quét mã để chuyển khoản</p>
        <p>
          {bank?.name ?? `Ngân hàng ${bankBin}`}, STK {bankAccount}
        </p>
        {bankHolder && <p className="uppercase">{bankHolder}</p>}
        {amount > 0 && (
          <p>
            {label}: <b>{money(amount)}</b>
          </p>
        )}
        <p className="text-neutral-600">Nội dung: {plainText(note).slice(0, 25)}</p>
      </div>
    </div>
  );
}
