import { cn } from "cn";
import { longDate } from "@/lib/format";

const cellBox = "border border-slip px-1 py-1 text-[11px] @sm:px-2 @sm:py-1.5 @sm:text-[13px]";
/**
 * Ô kẻ mực đỏ như phiếu giấy. Phiếu hẹp (điện thoại) thì chữ nhỏ lại, nhờ container query trên <article>.
 * Khi in, ô không bị cắt đôi giữa hai trang. Luật này đặt ở ô chứ không ở cả dòng <tr>: dòng mở đầu một ô gộp
 * mà cấm ngắt thì trình duyệt coi cả nhóm dòng là một khối, nhóm dài hơn một trang sẽ đẩy cả bảng sang trang sau.
 */
export const slipCell = `${cellBox} break-inside-avoid align-top`;
export const slipHead = cn(slipCell, "text-center font-bold text-slip");
/** Nhãn chữ đỏ, ví dụ "Khách hàng:" */
export const slipLabel = "font-bold text-slip";
/** Ô nhãn của hàng tổng ở cuối bảng */
export const slipFootLabel = cn(slipCell, "text-right text-slip");

/** Dòng khách hàng, địa chỉ và ngày như phiếu giấy. */
export function CustomerLines({
  name,
  phone,
  address,
  iso,
}: {
  name: string;
  phone?: string;
  address?: string;
  iso: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p>
          <span className={slipLabel}>Khách hàng:</span> <b>{name}</b>
          {phone && ` · ĐT ${phone}`}
        </p>
        <p className="ml-auto whitespace-nowrap">{longDate(iso)}</p>
      </div>
      {address && (
        <p>
          <span className={slipLabel}>Địa chỉ:</span> {address}
        </p>
      )}
    </div>
  );
}

/** Hai ô ký tên ở cuối phiếu; `hint` thay cho dòng "Ký và ghi họ tên" của bên phải (vd. tên người bán). */
export function Signatures({ who, hint }: { who: string[]; hint?: string | null }) {
  return (
    <footer className="grid break-inside-avoid grid-cols-2 pt-1 pb-12 text-center">
      {who.map((name, i) => (
        <div key={name}>
          <p className={slipLabel}>{name}</p>
          <p className="text-neutral-600">{i === 1 && hint ? hint : "Ký và ghi họ tên"}</p>
        </div>
      ))}
    </footer>
  );
}

/**
 * Ô tên sản phẩm. Các dòng liền nhau cùng một sản phẩm (nhiều màu) dùng chung một ô gộp, tên nằm giữa ô.
 * `rows` lấy từ `sameRuns`: số dòng ô này chiếm, 0 là dòng đã nằm trong ô gộp phía trên nên không vẽ ô.
 * Ô gộp được phép nối sang trang sau khi in, nên không mang luật cấm ngắt của `slipCell`.
 * `note` là dòng ghi chú nhỏ dưới tên, vd. hàng này nằm ở đơn tách nào.
 */
export function ProductCell({ rows, name, note }: { rows: number; name: string; note?: string }) {
  if (rows === 0) return null;
  return (
    <td rowSpan={rows} className={cn(rows > 1 ? `${cellBox} align-middle` : slipCell, "font-bold")}>
      {name}
      {note && <span className="block text-[0.85em] font-normal italic">{note}</span>}
    </td>
  );
}

/** Tên màu trên phiếu, mã màu in đậm đứng trước: "05 Xanh đậu". Dòng chưa ghi màu thì gạch ngang. */
export function SlipColor({ code, name }: { code: string; name: string }) {
  return (
    <>
      {code && name && <b className="tabular-nums">{code} </b>}
      {name || "—"}
    </>
  );
}
