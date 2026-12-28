"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { DownloadIcon, PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandIcon } from "@/components/app/brand-icon";
import { DocHeader, PayQr } from "@/components/app/doc-header";
import {
  CustomerLines,
  ProductCell,
  Signatures,
  slipCell,
  SlipColor,
  slipFootLabel,
  slipHead,
} from "@/components/app/slip-paper";
import { returnItemColorCode, slipLineColorCode } from "@/lib/fabrics";
import { kgNum, money, moneyInWords, num, sameRuns } from "@/lib/format";
import { slipWarehouseName } from "@/lib/places";
import {
  balanceOf,
  ledger,
  lineKg,
  lineNet,
  lotsOf,
  METHOD_LABEL,
  lineTotal,
  returnNote,
  returnRows,
  slipNet,
  slipRolls,
  type DocKind,
} from "@/lib/queries";
import { downloadFile, shareFile, ZALO } from "@/lib/share";
import { DOC_BLANKS, documentImage, SIGNERS, type DocImage } from "@/lib/slip-image";
import { useData } from "@/lib/store";
import type { Data, Return, Slip } from "@/lib/types";
import { useLast } from "./bits";
import { useImageFile } from "./use-image-file";

export type DocRef = { kind: DocKind; id: number } | { kind: "draft"; slip: Slip };

const TITLES = {
  draft: "Phiếu xuất kho",
  slip: "Phiếu xuất kho",
  receipt: "Phiếu thu tiền",
  return: "Phiếu trả hàng",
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
  // Mã màu in trên phiếu lấy từ Bảng thông tin vải: mã đổi thì vẽ lại ảnh.
  const record = info?.record;
  const codes = !record
    ? ""
    : "lines" in record
      ? record.lines.map((l) => slipLineColorCode(data, l)).join()
      : "items" in record
        ? record.items.map((i) => returnItemColorCode(data, record, i)).join()
        : "";
  const image = useImageFile(
    `${no || "phieu"}.png`,
    `${doc.kind}-${no}-${info?.delta}-${info?.after}-${hide}-${codes}-${
      record && "lines" in record
        ? slipWarehouseName(data, record)
        : record && "items" in record
          ? returnNote(data, record)
          : ""
    }`,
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

const cell = slipCell;

function Paper({ data, doc, hide }: { data: Data; doc: DocRef; hide: boolean }) {
  const info = docInfo(data, doc);
  if (!info) return null;
  const { record, customer, delta, after } = info;
  const label = doc.kind === "receipt" ? "Đã thu" : doc.kind === "return" ? "Giảm trừ" : "Tiền hàng";

  return (
    <article className="@container flex flex-col gap-3 text-[13px] leading-snug text-black">
      <DocHeader
        title={TITLES[doc.kind]}
        lines={[
          `Số ${record.no}`,
          ...("lines" in record && slipWarehouseName(data, record)
            ? [`Kho xuất: ${slipWarehouseName(data, record)}`]
            : []),
        ]}
      />

      <CustomerLines
        name={customer.name}
        phone={customer.phone}
        address={customer.address}
        iso={record.date}
      />

      {"lines" in record && <SlipTable data={data} slip={record} hide={hide} />}
      {"items" in record && record.items.length > 0 && <ReturnTable data={data} ret={record} />}
      {"method" in record && <p>Hình thức: {METHOD_LABEL[record.method]}</p>}
      {"items" in record && returnNote(data, record) && <p>{returnNote(data, record)}</p>}
      {"note" in record && record.note && <p>Ghi chú: {record.note}</p>}

      {!hide && (
        <>
          <table className="ml-auto w-full max-w-72 border-collapse">
            <tbody>
              <tr>
                <th scope="row" className={`${slipFootLabel} text-left`}>
                  Nợ trước đó:
                </th>
                <td className={`${cell} text-right`}>{money(after - delta)}</td>
              </tr>
              <tr>
                <th scope="row" className={`${slipFootLabel} text-left`}>
                  {label}:
                </th>
                <td className={`${cell} text-right font-bold`}>{money(Math.abs(delta))}</td>
              </tr>
              <tr>
                <th scope="row" className={`${slipFootLabel} text-left`}>
                  {after < 0 ? "Khách trả trước:" : "Còn nợ:"}
                </th>
                <td className={`${cell} text-right font-bold`}>{money(Math.abs(after))}</td>
              </tr>
            </tbody>
          </table>
          <p>
            Bằng chữ: <i>{moneyInWords(Math.abs(delta))}</i>
          </p>
          {/* Phiếu xuất có QR để khách chuyển đúng tiền hàng của phiếu này. */}
          {"lines" in record && delta > 0 && (
            <PayQr amount={delta} note={`${record.no} ${customer.name}`} />
          )}
        </>
      )}

      {hide && <p>Phiếu giao hàng không ghi giá. Nhờ quý khách đếm cây và đối chiếu số ký.</p>}
      {doc.kind !== "receipt" && data.settings.slipNote && (
        <p className="whitespace-pre-line text-neutral-700">{data.settings.slipNote}</p>
      )}

      <Signatures who={SIGNERS[doc.kind]} />
    </article>
  );
}

/** Hàng trống kẻ thêm cho giống phiếu giấy. */
function Blanks({ rows, cols }: { rows: number; cols: number }) {
  return Array.from({ length: Math.max(0, DOC_BLANKS - rows) }, (_, i) => (
    <tr key={`blank-${i}`} aria-hidden>
      {Array.from({ length: cols }, (_, c) => (
        <td key={c} className={`${cell} h-7`} />
      ))}
    </tr>
  ));
}

/** Hàng trả gộp theo từng màu như phiếu xuất: các cây trả nguyên, phần cắt lẻ, số ký và tiền. */
function ReturnTable({ data, ret }: { data: Data; ret: Return }) {
  const rows = returnRows(ret);
  const spans = sameRuns(rows.map((r) => r.item.label));
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-[#fff6f6]">
          <th className={slipHead}>Hàng trả lại</th>
          <th className={slipHead}>Mầu sắc</th>
          <th className={slipHead}>Cây</th>
          <th className={slipHead}>Số ký</th>
          <th className={slipHead}>Đơn giá</th>
          <th className={slipHead}>Thành tiền</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.item.line} className="break-inside-avoid">
            <ProductCell rows={spans[i]} name={r.item.label} />
            <td className={cell}>
              <SlipColor code={returnItemColorCode(data, ret, r.item)} name={r.item.color} />
              <div className="text-[0.85em] text-neutral-600">
                {[r.rolls.map((n) => kgNum(n)).join(" · "), r.cut > 0 && `cắt lẻ ${kgNum(r.cut)}`]
                  .filter(Boolean)
                  .join(", ")}
              </div>
            </td>
            <td className={`${cell} text-right`}>{r.rolls.length || "—"}</td>
            <td className={`${cell} text-right`}>{kgNum(r.kg)}</td>
            <td className={`${cell} text-right`}>{num(r.item.price)}</td>
            <td className={`${cell} text-right`}>{money(r.total)}</td>
          </tr>
        ))}
        <Blanks rows={rows.length} cols={6} />
      </tbody>
    </table>
  );
}

function SlipTable({ data, slip, hide }: { data: Data; slip: Slip; hide: boolean }) {
  const cols = hide ? 4 : 6;
  // Một sản phẩm xuất nhiều màu: các dòng liền nhau gộp chung một ô tên sản phẩm.
  const spans = sameRuns(slip.lines.map((l) => l.label));
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-[#fff6f6]">
          <th className={slipHead}>Sản phẩm</th>
          <th className={slipHead}>Mầu sắc</th>
          <th className={slipHead}>Cây</th>
          <th className={slipHead}>Số ký</th>
          {!hide && <th className={slipHead}>Đơn giá</th>}
          {!hide && <th className={slipHead}>Thành tiền</th>}
        </tr>
      </thead>
      <tbody>
        {slip.lines.map((l, i) => {
          const lots = lotsOf(data, l);
          return (
            <tr key={i}>
              <ProductCell rows={spans[i]} name={l.label} />
              <td className={cell}>
                <SlipColor code={slipLineColorCode(data, l)} name={l.color} />
                <div className="text-[0.85em] text-neutral-600">
                  {l.rolls.map((r) => kgNum(r.kg)).join(" · ")}
                  {lots.length > 0 && ` (mẻ ${lots.join(", ")})`}
                </div>
              </td>
              <td className={`${cell} text-right`}>{l.rolls.length}</td>
              <td className={`${cell} text-right whitespace-nowrap`}>
                {kgNum(lineNet(l))}
                {l.core > 0 && (
                  <div className="text-[0.85em] whitespace-normal text-neutral-600">
                    cân {kgNum(lineKg(l))}, lõi {l.rolls.length}×{kgNum(l.core)}
                  </div>
                )}
              </td>
              {!hide && <td className={`${cell} text-right whitespace-nowrap`}>{num(l.price)} đ/kg</td>}
              {!hide && <td className={`${cell} text-right whitespace-nowrap`}>{money(lineTotal(l))}</td>}
            </tr>
          );
        })}
        <Blanks rows={slip.lines.length} cols={cols} />
      </tbody>
      <tfoot>
        <tr className="font-bold">
          <th scope="row" colSpan={2} className={`${slipFootLabel} text-left`}>
            Tổng cộng
          </th>
          <td className={`${cell} text-right`}>{slipRolls(slip)}</td>
          <td className={`${cell} text-right whitespace-nowrap`}>{kgNum(slipNet(slip))}</td>
          {!hide && <td className={cell} />}
          {!hide && <td className={`${cell} text-right whitespace-nowrap`}>{money(slip.total)}</td>}
        </tr>
      </tfoot>
    </table>
  );
}
