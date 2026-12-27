const int = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

// `|| 0` để số âm không (-0) không hiện thành "-0".
export const num = (n: number) => int.format(n || 0);
export const money = (n: number) => `${num(n)} đ`;
const short = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const shorter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

/** Tách số tiền lớn thành phần số và đơn vị gọn: 128,5 tr; 1,28 tỷ. Dưới một triệu thì giữ nguyên. */
export function compactParts(n: number): { value: number; digits: number; unit: string } {
  const a = Math.abs(n);
  if (a >= 1e9) return { value: n / 1e9, digits: 2, unit: "tỷ" };
  if (a >= 1e6) return { value: n / 1e6, digits: 1, unit: "tr" };
  return { value: n || 0, digits: 0, unit: "" };
}

/** Số tiền viết gọn cho nhãn trục biểu đồ: 0; 500.000; 60 tr; 1,2 tỷ. */
export function compactMoney(n: number) {
  const { value, digits, unit } = compactParts(n);
  if (!unit) return num(value);
  return `${(digits === 2 ? shorter : short).format(value)} ${unit}`;
}

export const kg = (n: number) => `${dec.format(n)} kg`;
export const kgNum = (n: number) => dec.format(n);

/** Cộng số ký mà không bị lệch số lẻ của dấu phẩy động. */
export const sumKg = (values: number[]) =>
  Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;

export function toISODate(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const today = () => toISODate(new Date());

export function date(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** "23/12/2026 15:40" theo giờ của máy, từ một mốc thời gian ISO có giờ. */
export function dateTime(iso: string) {
  const t = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date(toISODate(t))} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

/** "Ngày 9 tháng 12 năm 2026", như dòng ngày trên phiếu giấy. */
export function longDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `Ngày ${Number(d)} tháng ${Number(m)} năm ${y}`;
}

export const month = (ym: string) => `Tháng ${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`;

/** Cộng `by` tháng vào chuỗi "YYYY-MM". */
export function addMonths(ym: string, by: number) {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** Số ngày của tháng "YYYY-MM". */
export const daysInMonth = (ym: string) =>
  new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();

/** Bỏ dấu tiếng Việt để tìm "do man" cũng ra "Đỏ mận". */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

/**
 * Gộp ô cho các dòng liền nhau cùng tên (không kể hoa thường và dấu): dòng đầu của nhóm mang số dòng của cả
 * nhóm, các dòng sau là 0 vì đã nằm trong ô gộp phía trên. ["A", "a", "B"] → [2, 0, 1]. Dòng chưa ghi tên
 * thì không gộp với dòng nào.
 */
export function sameRuns(names: string[]): number[] {
  const rows: number[] = [];
  let head = 0;
  names.forEach((name, i) => {
    if (i > 0 && name.trim() && fold(names[i - 1].trim()) === fold(name.trim())) {
      rows[head]++;
      rows.push(0);
    } else {
      head = i;
      rows.push(1);
    }
  });
  return rows;
}

/** Chỉ giữ chữ số, để so số điện thoại gõ có hay không có dấu cách. */
export const digits = (s: string) => s.replace(/\D/g, "");

export const matches = (query: string, ...fields: string[]) => {
  const haystack = fold(fields.join(" "));
  return fold(query)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
};

const MAX_ROLL_KG = 200;

/**
 * Đọc số cân gõ liền tay: "190-192-198" → 19 / 19,2 / 19,8.
 * Số nguyên thì chữ số cuối là phần lẻ; có dấu phẩy thì lấy đúng số đã gõ.
 */
export function parseKg(text: string): { values: number[]; bad: string[] } {
  const values: number[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/[\s\-+*#/;]+/)) {
    const token = raw.replace(/[.,]+$/, "");
    if (!token) continue;
    let value = NaN;
    if (/^\d+$/.test(token)) value = Number(token) / 10;
    else if (/^\d+[.,]\d{1,2}$/.test(token)) value = Number(token.replace(",", "."));
    if (value > 0 && value <= MAX_ROLL_KG) values.push(value);
    else bad.push(token);
  }
  return { values, bad };
}

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const SCALES = ["", " nghìn", " triệu"];

function readTriple(n: number, padded: boolean) {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const out: string[] = [];
  if (h || padded) out.push(DIGITS[h], "trăm");
  if (t === 1) out.push("mười");
  else if (t > 1) out.push(DIGITS[t], "mươi");
  else if (u && out.length) out.push("lẻ");
  if (u === 1 && t > 1) out.push("mốt");
  else if (u === 5 && t > 0) out.push("lăm");
  else if (u) out.push(DIGITS[u]);
  return out.join(" ");
}

function readBelowBillion(n: number, padded: boolean) {
  const parts: string[] = [];
  for (let i = 2; i >= 0; i--) {
    const group = Math.floor(n / 1000 ** i) % 1000;
    if (group) parts.push(readTriple(group, padded || parts.length > 0) + SCALES[i]);
  }
  return parts.join(" ");
}

/** Số tiền bằng chữ, dùng trên phiếu in. */
export function moneyInWords(amount: number) {
  const n = Math.abs(Math.round(amount));
  if (n === 0) return "Không đồng";
  const billions = Math.floor(n / 1e9);
  const rest = n % 1e9;
  const words = [
    amount < 0 ? "âm" : "",
    billions ? `${readBelowBillion(billions, false)} tỷ` : "",
    rest ? readBelowBillion(rest, billions > 0) : "",
    "đồng",
  ]
    .filter(Boolean)
    .join(" ");
  return words[0].toUpperCase() + words.slice(1);
}
