import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign,
} from "node:crypto";

/**
 * Gửi thông báo đẩy theo chuẩn Web Push, chỉ dùng thư viện mã hoá có sẵn của Node:
 *   - RFC 8291 + RFC 8188: mã hoá nội dung bằng khoá của từng trình duyệt (aes128gcm), dịch vụ đẩy không đọc được;
 *   - RFC 8292 (VAPID): ký yêu cầu bằng khoá của máy chủ để dịch vụ đẩy biết ai gửi.
 * Tệp này không đụng tới cơ sở dữ liệu; việc lưu khoá và danh sách thiết bị nằm ở notify.ts.
 */

const b64u = (b: Buffer) => b.toString("base64url");
const bytes = (s: string) => Buffer.from(s, "base64url");

/** Cặp khoá của máy chủ, dạng base64url: điểm công khai 65 byte và số bí mật 32 byte trên đường cong P-256. */
export type VapidKeys = { publicKey: string; privateKey: string };

export function generateVapidKeys(): VapidKeys {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const d = ecdh.getPrivateKey();
  // Số bí mật có byte đầu bằng 0 thì Node trả về ngắn hơn 32 byte; thêm lại cho đủ.
  return {
    publicKey: b64u(ecdh.getPublicKey()),
    privateKey: b64u(Buffer.concat([Buffer.alloc(32 - d.length), d])),
  };
}

/** Thiết bị nhận: địa chỉ của dịch vụ đẩy và hai khoá trình duyệt cấp khi bật thông báo. */
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

/** Dịch vụ đẩy của các trình duyệt. Máy chủ chỉ gửi tới những máy này, không gửi tới địa chỉ tuỳ ý người dùng đưa lên. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge trên Android, Samsung Internet, Opera, Brave
  /^android\.googleapis\.com$/,
  /(^|\.)push\.apple\.com$/, // Safari, ứng dụng web trên màn hình chính iPhone
  /\.push\.services\.mozilla\.com$/, // Firefox
  /\.notify\.windows\.com$/, // Edge trên Windows
];

export function isPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

/** Hai khoá của trình duyệt có đúng dạng không: điểm P-256 không nén (65 byte) và mã xác thực 16 byte. */
export function validKeys(p256dh: unknown, auth: unknown) {
  if (typeof p256dh !== "string" || typeof auth !== "string") return false;
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)) return false;
  const point = bytes(p256dh);
  return point.length === 65 && point[0] === 4 && bytes(auth).length === 16;
}

/** Nội dung dài nhất gửi được: dịch vụ đẩy nhận tối đa 4096 byte kể cả phần đầu và phần mã xác thực. */
export const MAX_PAYLOAD = 3900;

/**
 * Mã hoá `payload` cho một trình duyệt (RFC 8291, kiểu "aes128gcm"). Trả về thân yêu cầu gửi cho dịch vụ đẩy.
 * `salt` và `privateKey` chỉ để kiểm thử với bộ số mẫu của RFC; bình thường mỗi lần gửi sinh ngẫu nhiên.
 */
export function encrypt(
  payload: Buffer,
  p256dh: string,
  auth: string,
  fixed: { salt?: Buffer; privateKey?: Buffer } = {},
): Buffer {
  if (payload.length > MAX_PAYLOAD) throw new Error("Nội dung thông báo đẩy quá dài.");
  const uaPublic = bytes(p256dh);
  const authSecret = bytes(auth);
  const ecdh = createECDH("prime256v1");
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);

  const hmac = (key: Buffer, ...parts: Buffer[]) =>
    createHmac("sha256", key).update(Buffer.concat(parts)).digest();
  const one = Buffer.from([1]);
  // Trộn bí mật chung với mã xác thực của trình duyệt (mục 3.3 và 3.4 của RFC 8291).
  const ikm = hmac(hmac(authSecret, shared), Buffer.from("WebPush: info\0"), uaPublic, asPublic, one);
  const salt = fixed.salt ?? randomBytes(16);
  const prk = hmac(salt, ikm);
  const key = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0"), one).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0"), one).subarray(0, 12);

  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  // Byte 0x02 sau nội dung đánh dấu đây là bản ghi cuối cùng (RFC 8188).
  const sealed = Buffer.concat([
    cipher.update(payload),
    cipher.update(Buffer.from([2])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([salt, recordSize, Buffer.from([asPublic.length]), asPublic, sealed]);
}

/** Tiêu đề Authorization kiểu VAPID: một JWT ký ES256, hạn 12 giờ, kèm khoá công khai của máy chủ. */
export function vapidHeader(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()) {
  const part = (x: unknown) => b64u(Buffer.from(JSON.stringify(x)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: subject,
  })}`;
  const point = bytes(keys.publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: keys.privateKey,
      x: b64u(point.subarray(1, 33)),
      y: b64u(point.subarray(33, 65)),
    },
  });
  const signature = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${b64u(signature)}, k=${keys.publicKey}`;
}

export type PushResult =
  | { ok: true }
  /** `gone`: thiết bị đã tắt thông báo hoặc gỡ ứng dụng, nên xoá khỏi danh sách */
  | { ok: false; gone: boolean; status: number; detail: string };

export type PushOptions = {
  /** Liên hệ của máy chủ trong chữ ký VAPID: "https://…" hoặc "mailto:…" */
  subject: string;
  /** Thiết bị đang tắt máy thì dịch vụ đẩy giữ thông báo trong ngần này giây */
  ttl?: number;
  /** Thông báo cùng chủ đề chưa tới máy thì cái mới thay cái cũ; tối đa 32 ký tự chữ, số, gạch */
  topic?: string;
};

/** Gửi một thông báo đẩy tới một thiết bị. Không bao giờ ném lỗi; kết quả nói rõ đã gửi được hay chưa. */
export async function sendPush(
  target: PushTarget,
  payload: string,
  keys: VapidKeys,
  { subject, ttl = 24 * 3600, topic }: PushOptions,
): Promise<PushResult> {
  try {
    const body = encrypt(Buffer.from(payload, "utf8"), target.p256dh, target.auth);
    const headers: Record<string, string> = {
      Authorization: vapidHeader(target.endpoint, keys, subject),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttl),
      // Việc cần xem ngay: điện thoại đang nghỉ vẫn được đánh thức.
      Urgency: "high",
    };
    if (topic && /^[A-Za-z0-9_-]{1,32}$/.test(topic)) headers.Topic = topic;
    const res = await fetch(target.endpoint, {
      method: "POST",
      headers,
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    return { ok: false, gone: res.status === 404 || res.status === 410, status: res.status, detail };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    const detail =
      name === "TimeoutError" || name === "AbortError"
        ? "Dịch vụ đẩy không trả lời trong 10 giây."
        : e instanceof Error
          ? e.message
          : "Không gửi được.";
    return { ok: false, gone: false, status: 0, detail };
  }
}
