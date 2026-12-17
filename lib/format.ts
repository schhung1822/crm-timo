const int = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

// `|| 0` để số âm không (-0) không hiện thành "-0".
export const num = (n: number) => int.format(n || 0);
export const money = (n: number) => `${num(n)} đ`;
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

export const month = (ym: string) => `Tháng ${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`;

/** Bỏ dấu tiếng Việt để tìm "do man" cũng ra "Đỏ mận". */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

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
