"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { DownloadIcon, PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandIcon } from "@/components/app/brand-icon";
import { date, kgNum, money, moneyInWords, num } from "@/lib/format";
import {
  balanceOf,
  ledger,
  lineKg,
  lineNet,
  lotsOf,
  METHOD_LABEL,
  lineTotal,
  slipKg,
  slipNet,
  slipRolls,
  type DocKind,
} from "@/lib/queries";
import { downloadFile, shareFile, ZALO } from "@/lib/share";
import { documentImage, type DocImage } from "@/lib/slip-image";
import { useData } from "@/lib/store";
import type { Data, Slip } from "@/lib/types";
import { useLast } from "./bits";
import { useImageFile } from "./use-image-file";

export type DocRef = { kind: DocKind; id: number } | { kind: "draft"; slip: Slip };

const TITLES = {
  draft: "Phiếu xuất kho",
  slip: "Phiếu xuất kho",
  receipt: "Phiếu thu tiền",
  return: "Phiếu trả hàng",
};

/** Hai bên ký ở cuối phiếu */
const SIGNERS = {
  draft: ["Người giao hàng", "Người nhận hàng"],
  slip: ["Người giao hàng", "Người nhận hàng"],
  receipt: ["Người nộp tiền", "Người thu tiền"],
  return: ["Người trả hàng", "Người nhận hàng"],
};

export function DocumentDialog({ doc, onClose }: { doc: DocRef | null; onClose: () => void }) {
  const shown = useLast(doc);
  return (
    <Dialog open={doc !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl" bodyClassName="grid-rows-[auto_minmax(0,1fr)_auto]">
        {shown && <Preview doc={shown} />}
      </DialogContent>
    </Dialog>
  );
}

function Preview({ doc }: { doc: DocRef }) {
  const data = useData();
  const [hide, setHide] = useState(false);
  const paper = <Paper data={data} doc={doc} hide={hide} />;
  const isSlip = doc.kind === "slip" || doc.kind === "draft";
  const info = docInfo(data, doc);
  const no = info?.record.no ?? "";
  const image = useImageFile(
    `${no || "phieu"}.png`,
    `${doc.kind}-${no}-${info?.delta}-${info?.after}-${hide}`,
    async () => {
      if (!info) throw new Error("Không có phiếu");
      const source = { kind: doc.kind, record: info.record } as DocImage;
      return documentImage(data, source, info.customer, info, isSlip && hide);
    },
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{TITLES[doc.kind]}</DialogTitle>
      </DialogHeader>
      <div className="overflow-auto rounded-lg border bg-white p-5">{paper}</div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isSlip ? (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={hide} onCheckedChange={setHide} />
            Ẩn giá và công nợ
          </label>
        ) : (
          <span />
        )}
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            size="lg"
            disabled={!image}
            aria-label="Tải ảnh phiếu"
            onClick={() => image && downloadFile(image, image.name)}
          >
            <DownloadIcon />
            <span className="max-sm:sr-only">Tải ảnh</span>
          </Button>
          <Button variant="outline" size="lg" onClick={() => window.print()}>
            <PrinterIcon />
            In phiếu
          </Button>
          <Button size="lg" disabled={!image} onClick={() => image && void shareFile(image, ZALO)}>
            <BrandIcon app={ZALO} className="size-5 rounded-md" />
            Gửi Zalo
          </Button>
        </div>
      </div>
      {createPortal(<div className="print-root">{paper}</div>, document.body)}
    </>
  );
}

const cell = "border-b border-neutral-300 py-1.5 align-top";

/** Chứng từ, khách và số nợ trước/sau, dùng chung cho bản in và ảnh gửi khách. */
function docInfo(data: Data, doc: DocRef) {
  const record =
    doc.kind === "draft"
      ? doc.slip
      : doc.kind === "slip"
        ? data.slips.find((x) => x.id === doc.id)
        : doc.kind === "receipt"
          ? data.receipts.find((x) => x.id === doc.id)
          : data.returns.find((x) => x.id === doc.id);
  const customer = data.customers.find((c) => c.id === record?.customerId);
  if (!record || !customer) return null;
  const entry =
    doc.kind === "draft"
      ? undefined
      : ledger(data, customer).find((e) => e.kind === doc.kind && e.id === doc.id);
  const delta = entry?.delta ?? (doc.kind === "draft" ? doc.slip.total : 0);
  const after = entry?.balance ?? balanceOf(data, customer) + delta;
  return { record, customer, delta, after };
}

function Paper({ data, doc, hide }: { data: Data; doc: DocRef; hide: boolean }) {
  const info = docInfo(data, doc);
  if (!info) return null;
  const { record, customer, delta, after } = info;
  const { shopName, phone, address } = data.settings;

  return (
    <article className="flex flex-col gap-4 text-[13px] leading-snug text-black">
      <header className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
        <div>
          <p className="text-base font-bold">{shopName}</p>
          {address && <p>{address}</p>}
          {phone && <p>ĐT: {phone}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-base font-bold">{TITLES[doc.kind]}</p>
          <p>Số {record.no}</p>
          <p>Ngày {date(record.date)}</p>
        </div>
      </header>

      <div>
        <p>
          Khách hàng: <b>{customer.name}</b>
        </p>
        {(customer.phone || customer.address) && (
          <p>{[customer.phone, customer.address].filter(Boolean).join(", ")}</p>
        )}
      </div>

      {"lines" in record && <SlipTable data={data} slip={record} hide={hide} />}
      {"items" in record && record.items.length > 0 && (
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-left">
              <th className={cell}>Hàng trả lại</th>
              <th className={`${cell} text-right`}>Số ký</th>
              <th className={`${cell} text-right`}>Đơn giá</th>
            </tr>
          </thead>
          <tbody>
            {record.items.map((i) => (
              <tr key={`${i.line}-${i.roll}`}>
                <td className={cell}>
                  {[i.label, i.color].filter(Boolean).join(", ")}
                  {i.roll === null && " (cắt ký lẻ)"}
                </td>
                <td className={`${cell} text-right`}>{kgNum(i.kg)}</td>
                <td className={`${cell} text-right`}>{num(i.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {"method" in record && <p>Hình thức: {METHOD_LABEL[record.method]}</p>}
      {"restocked" in record && record.slipId !== null && (
        <p>
          Trả từ phiếu {data.slips.find((s) => s.id === record.slipId)?.no}.{" "}
          {record.restocked ? "Hàng đã nhập lại kho." : "Hàng không nhập lại kho."}
        </p>
      )}
      {"note" in record && record.note && <p>Ghi chú: {record.note}</p>}

      {!hide && (
        <>
          <dl className="ml-auto grid w-full max-w-72 grid-cols-[1fr_auto] gap-y-1">
            <dt>Nợ trước đó</dt>
            <dd className="text-right">{money(after - delta)}</dd>
            <dt className="font-bold">
              {doc.kind === "receipt" ? "Đã thu" : doc.kind === "return" ? "Giảm trừ" : "Tiền hàng"}
            </dt>
            <dd className="text-right font-bold">{money(Math.abs(delta))}</dd>
            <dt className="border-t border-black pt-1 font-bold">Còn nợ</dt>
            <dd className="border-t border-black pt-1 text-right font-bold">{money(after)}</dd>
          </dl>
          <p>
            Bằng chữ: <i>{moneyInWords(Math.abs(delta))}</i>
          </p>
        </>
      )}

      {hide && <p>Phiếu giao hàng không ghi giá. Nhờ quý khách đếm cây và đối chiếu số ký.</p>}
      {doc.kind !== "receipt" && data.settings.slipNote && (
        <p className="border-t border-neutral-300 pt-2 whitespace-pre-line text-neutral-700">
          {data.settings.slipNote}
        </p>
      )}

      <footer className="grid break-inside-avoid grid-cols-2 pb-14 text-center">
        {SIGNERS[doc.kind].map((who) => (
          <div key={who}>
            <p className="font-bold">{who}</p>
            <p className="text-neutral-600">Ký và ghi họ tên</p>
          </div>
        ))}
      </footer>
    </article>
  );
}

function SlipTable({ data, slip, hide }: { data: Data; slip: Slip; hide: boolean }) {
  // Phiếu không trừ lõi thì giữ bảng gọn như cũ.
  const cored = slip.lines.some((l) => l.core > 0);
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="text-left">
          <th className={cell}>Mặt hàng</th>
          <th className={`${cell} text-right`}>Cây</th>
          <th className={`${cell} pl-3 text-right`}>{cored ? "Ký cân" : "Ký"}</th>
          {cored && <th className={`${cell} pl-3 text-right`}>Trừ lõi</th>}
          {cored && <th className={`${cell} pl-3 text-right`}>Ký tính tiền</th>}
          {!hide && <th className={`${cell} pl-3 text-right`}>Đơn giá</th>}
          {!hide && <th className={`${cell} pl-3 text-right`}>Thành tiền</th>}
        </tr>
      </thead>
      <tbody>
        {slip.lines.map((l, i) => (
          <tr key={i} className="break-inside-avoid">
            <td className={`${cell} pr-3`}>
              <b>{l.label}</b>
              {l.color && `, ${l.color}`}
              <div className="text-neutral-600">
                {l.rolls.map((r) => kgNum(r.kg)).join(" · ")}
                {lotsOf(data, l).length > 0 && ` (mẻ ${lotsOf(data, l).join(", ")})`}
              </div>
            </td>
            <td className={`${cell} text-right`}>{l.rolls.length}</td>
            <td className={`${cell} pl-3 text-right`}>{kgNum(lineKg(l))}</td>
            {cored && (
              <td className={`${cell} pl-3 text-right`}>
                {l.core > 0 ? `${l.rolls.length} × ${kgNum(l.core)}` : "0"}
              </td>
            )}
            {cored && <td className={`${cell} pl-3 text-right`}>{kgNum(lineNet(l))}</td>}
            {!hide && <td className={`${cell} pl-3 text-right`}>{num(l.price)}</td>}
            {!hide && <td className={`${cell} pl-3 text-right`}>{num(lineTotal(l))}</td>}
          </tr>
        ))}
        <tr className="font-bold">
          <td className="pt-2">Tổng cộng</td>
          <td className="pt-2 text-right">{slipRolls(slip)}</td>
          <td className="pt-2 pl-3 text-right">{kgNum(slipKg(slip))}</td>
          {cored && <td />}
          {cored && <td className="pt-2 pl-3 text-right">{kgNum(slipNet(slip))}</td>}
          {!hide && <td />}
          {!hide && <td className="pt-2 pl-3 text-right">{num(slip.total)}</td>}
        </tr>
      </tbody>
    </table>
  );
}
