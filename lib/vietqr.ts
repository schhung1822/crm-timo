/** Mã chuyển khoản nhanh VietQR (NAPAS 247) theo chuẩn EMVCo, in trên phiếu để khách quét trả tiền. */

export type Bank = { bin: string; code: string; name: string };

/** Mã BIN các ngân hàng hay dùng. */
export const BANKS: Bank[] = [
  { bin: "970436", code: "VCB", name: "Vietcombank" },
  { bin: "970407", code: "TCB", name: "Techcombank" },
  { bin: "970418", code: "BIDV", name: "BIDV" },
  { bin: "970415", code: "ICB", name: "VietinBank" },
  { bin: "970422", code: "MB", name: "MB Bank" },
  { bin: "970416", code: "ACB", name: "ACB" },
  { bin: "970405", code: "VBA", name: "Agribank" },
  { bin: "970403", code: "STB", name: "Sacombank" },
  { bin: "970432", code: "VPB", name: "VPBank" },
  { bin: "970423", code: "TPB", name: "TPBank" },
  { bin: "970441", code: "VIB", name: "VIB" },
  { bin: "970443", code: "SHB", name: "SHB" },
  { bin: "970437", code: "HDB", name: "HDBank" },
  { bin: "970426", code: "MSB", name: "MSB" },
  { bin: "970448", code: "OCB", name: "OCB" },
  { bin: "970440", code: "SEAB", name: "SeABank" },
  { bin: "970431", code: "EIB", name: "Eximbank" },
  { bin: "970449", code: "LPB", name: "LPBank" },
  { bin: "970428", code: "NAB", name: "Nam A Bank" },
  { bin: "970454", code: "VCCB", name: "BVBank" },
  { bin: "970409", code: "BAB", name: "Bac A Bank" },
  { bin: "970412", code: "PVCB", name: "PVcomBank" },
  { bin: "970419", code: "NCB", name: "NCB" },
  { bin: "970429", code: "SCB", name: "SCB" },
  { bin: "970425", code: "ABB", name: "ABBank" },
  { bin: "970406", code: "DAB", name: "DongA Bank" },
  { bin: "963388", code: "TIMO", name: "Timo" },
  { bin: "546034", code: "CAKE", name: "CAKE by VPBank" },
];

export const bankOf = (bin: string) => BANKS.find((b) => b.bin === bin);

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** CRC-16/CCITT-FALSE, như chuẩn EMVCo yêu cầu. */
function crc16(text: string) {
  let crc = 0xffff;
  for (const ch of new TextEncoder().encode(text)) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Bỏ dấu, giữ chữ và số: nội dung chuyển khoản qua ngân hàng không nhận dấu tiếng Việt. */
export const plainText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 .\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Chuỗi nội dung mã QR. `amount` = 0 thì khách tự gõ số tiền. */
export function vietQrPayload(bin: string, account: string, amount: number, note: string) {
  const info = plainText(note).slice(0, 25);
  const merchant =
    field("00", "A000000727") +
    field("01", field("00", bin) + field("01", account.replace(/\s/g, ""))) +
    field("02", "QRIBFTTA");
  const body =
    field("00", "01") +
    field("01", amount > 0 ? "12" : "11") +
    field("38", merchant) +
    field("53", "704") +
    (amount > 0 ? field("54", String(Math.round(amount))) : "") +
    field("58", "VN") +
    (info ? field("62", field("08", info)) : "") +
    "6304";
  return body + crc16(body);
}
