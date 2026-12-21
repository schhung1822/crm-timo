// Băm và kiểm tra mật khẩu bằng scrypt có sẵn trong Node, không cần thêm thư viện.
// Tệp này cố ý không import gì ngoài node:crypto để cả script (scripts/*.mjs) lẫn Route Handler dùng chung.
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// Tham số theo khuyến nghị của OWASP cho scrypt (N=2^17, r=8, p=1) cần ~128 MB; chọn N=2^15 cho máy chủ nhỏ
// (~32 MB, vài chục ms). Tham số được ghi kèm trong chuỗi băm nên đổi sau này vẫn kiểm tra được mật khẩu cũ.
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LEN = 32;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

function derive(password: string, salt: Buffer, n: number, r: number, p: number, len: number) {
  const opts: ScryptOptions = { N: n, r, p, maxmem: 256 * n * r };
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, len, opts, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P, KEY_LEN);
  return ["scrypt", N, R, P, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, key] = stored.split("$");
  if (alg !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  try {
    const actual = await derive(password, Buffer.from(salt, "base64url"), +n, +r, +p, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    // Chuỗi băm hỏng (tham số không hợp lệ): coi như sai mật khẩu thay vì làm sập yêu cầu.
    return false;
  }
}

// Băm giả để kiểm tra "tên không tồn tại" tốn thời gian y như "sai mật khẩu", không lộ tài khoản nào có thật.
let dummy: Promise<string> | undefined;
export function verifyDummy(password: string) {
  dummy ??= hashPassword("khong-ai-dung-mat-khau-nay");
  return dummy.then((h) => verifyPassword(password, h)).then(() => false);
}

/** Chuẩn hoá tên đăng nhập: bỏ khoảng trắng hai đầu, chữ thường. */
export const normalizeUsername = (s: string) => s.trim().toLowerCase();

/** Trả về câu báo lỗi, hoặc null nếu tên đăng nhập hợp lệ (đã chuẩn hoá). */
export function usernameProblem(username: string): string | null {
  if (!/^[a-z0-9._-]{3,32}$/.test(username))
    return "Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.";
  return null;
}

/** Trả về câu báo lỗi, hoặc null nếu mật khẩu đạt yêu cầu. */
export function passwordProblem(password: string, username?: string): string | null {
  if (password.length < PASSWORD_MIN) return `Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự.`;
  if (password.length > PASSWORD_MAX) return `Mật khẩu dài tối đa ${PASSWORD_MAX} ký tự.`;
  if (username && password.toLowerCase() === username.toLowerCase())
    return "Mật khẩu không được trùng với tên đăng nhập.";
  if (/^(.)\1+$/.test(password)) return "Mật khẩu quá dễ đoán (chỉ lặp một ký tự).";
  return null;
}

/** Mật khẩu ngẫu nhiên dễ đọc (bỏ các ký tự dễ nhầm như 0/O, 1/l/I) để quản trị viên đọc cho nhân viên. */
export function generatePassword(length = 12): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  // Loại bỏ độ lệch khi chia dư: chỉ nhận byte nhỏ hơn bội số lớn nhất của độ dài bảng ký tự.
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < limit && out.length < length) out += alphabet[byte % alphabet.length];
    }
  }
  return out;
}
