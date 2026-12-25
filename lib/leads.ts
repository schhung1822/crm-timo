/**
 * Thu thập lead từ hội nhóm Facebook. Tệp này dùng chung cho trình duyệt và máy chủ:
 * hình dạng dữ liệu, tách số điện thoại, đọc link hội nhóm và tính các mốc quét trong ngày.
 */

export type LeadStatus = "new" | "contacted" | "won" | "lost";
export const LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "won", "lost"];
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: "Mới",
  contacted: "Đã liên hệ",
  won: "Thành khách",
  lost: "Bỏ qua",
};
export const isLeadStatus = (x: unknown): x is LeadStatus =>
  LEAD_STATUSES.includes(x as LeadStatus);

export type Lead = {
  id: number;
  sourceId: number | null;
  groupName: string;
  postUrl: string;
  author: string;
  authorUrl: string;
  content: string;
  /** AI tóm tắt khách cần gì */
  summary: string;
  phones: string[];
  postedAt: string | null;
  createdAt: string;
  status: LeadStatus;
  staffId: number | null;
  note: string;
};

export type LeadSource = {
  id: number;
  url: string;
  name: string;
  active: boolean;
  lastScannedAt: string | null;
  lastError: string | null;
  lastFound: number | null;
  lastKept: number | null;
};

export type LeadSettings = {
  enabled: boolean;
  /** Giờ bắt đầu và kết thúc quét trong ngày (giờ Việt Nam) */
  startHour: number;
  endHour: number;
  intervalMinutes: number;
  postsPerGroup: number;
  autoAssign: boolean;
  /** Tài khoản được chia lead; rỗng = mọi tài khoản Bán hàng đang hoạt động */
  assignTo: number[];
  /** Tên model trên kie.ai */
  model: string;
  /** Mô tả cơ sở bán gì, để AI biết bài nào đúng là khách cần mua */
  criteria: string;
  /** Có báo lead mới vào nhóm Zalo không (qua Zalo Bot) */
  zaloNotify: boolean;
  /** Mã cuộc trò chuyện (chat_id) của nhóm Zalo nhận thông báo; rỗng = chưa chọn */
  zaloChatId: string;
};

export type LeadRun = {
  id: number;
  trigger: "schedule" | "manual";
  startedAt: string;
  finishedAt: string | null;
  groups: number;
  scanned: number;
  fresh: number;
  kept: number;
  error: string | null;
};

/** Tình trạng quét hiện ở đầu trang lead. */
export type ScanState = {
  enabled: boolean;
  running: boolean;
  lastRun: LeadRun | null;
  /** Mốc quét kế tiếp theo lịch, null nếu chưa bật */
  nextAt: string | null;
};

export type LeadPage = {
  leads: Lead[];
  total: number;
  page: number;
  pages: number;
  /** Số lead theo trạng thái trong phạm vi người xem được thấy */
  counts: Record<LeadStatus, number>;
  /** Lead mới chưa giao cho ai (trong phạm vi được thấy) */
  unassigned: number;
  /** "own": chỉ thấy lead của mình và lead chưa giao; "all": thấy hết */
  scope: "own" | "all";
  scan: ScanState;
};

/** Kết quả hỏi hạn mức một dịch vụ; `null` ở `LeadQuota` nghĩa là chưa điền khoá. */
export type QuotaResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export type LeadQuota = {
  /** Mức đã dùng và trần sử dụng của chu kỳ tháng trên Apify, tính bằng USD */
  apify: QuotaResult<{ usedUsd: number; limitUsd: number; resetAt: string | null }> | null;
  /** Số credit còn lại trên kie.ai */
  kie: QuotaResult<{ credits: number }> | null;
  checkedAt: string;
};

/** Giá quy đổi kie.ai công bố (xấp xỉ, nạp gói lớn thì được tặng thêm). */
export const KIE_USD_PER_CREDIT = 0.005;

export type LeadConfig = {
  settings: LeadSettings;
  sources: LeadSource[];
  runs: LeadRun[];
  /** Đã có khoá API trong .env chưa (không bao giờ gửi chính khoá ra trình duyệt) */
  keys: { apify: boolean; kie: boolean; zalo: boolean };
  scan: ScanState;
};

export const DEFAULT_CRITERIA =
  "Xưởng bán sỉ vải các loại (vải cây, vải ký, thun, cotton, kate, kaki, nỉ, lụa...) cho xưởng may và người kinh doanh quần áo.";

export const DEFAULT_SETTINGS: LeadSettings = {
  enabled: false,
  startHour: 9,
  endHour: 22,
  intervalMinutes: 120,
  postsPerGroup: 20,
  autoAssign: false,
  assignTo: [],
  model: "gpt-5-2",
  criteria: DEFAULT_CRITERIA,
  zaloNotify: false,
  zaloChatId: "",
};

export const LEADS_PER_PAGE = 30;

/**
 * Bảng giá (USD) của actor quét hội nhóm dami_studio/facebook-groups-scraper trên Apify, xem ngày 23/12/2026:
 * mỗi lượt chạy actor và mỗi bài lấy về. Dùng để ước tính chi phí và đặt trần chi phí cho lượt chạy.
 */
export const APIFY_PRICE = { run: 0.002, post: 0.0007 };

// ---------------------------------------------------------------------------
// Số điện thoại
// ---------------------------------------------------------------------------

/** Chuẩn hoá về dạng 0xxxxxxxxx; null nếu không phải số điện thoại Việt Nam. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("84") && d.length >= 11) d = `0${d.slice(2)}`;
  // Di động 10 số (đầu 03, 05, 07, 08, 09); cố định 11 số (đầu 02).
  return /^0[35789]\d{8}$/.test(d) || /^02\d{9}$/.test(d) ? d : null;
}

/**
 * Các số điện thoại trong một đoạn chữ, kể cả viết cách bằng dấu chấm, gạch hay khoảng trắng
 * ("0987.654.321", "+84 987 654 321"). Không lấy nhầm số tiền kiểu "500.000".
 */
export function extractPhones(text: string): string[] {
  const out = new Set<string>();
  // Bắt đầu bằng +84, 84 hoặc 0 và không dính liền sau một chữ số khác.
  const re = /(?<![\d.,])(?:\+?84|0)(?:[\s.\-]{0,2}\d){8,11}/g;
  for (const m of text.matchAll(re)) {
    let d = m[0].replace(/\D/g, "");
    if (d.startsWith("84")) d = `0${d.slice(2)}`;
    // Cụm chữ số có thể dính thêm số phía sau: thử cắt đúng độ dài của di động rồi cố định.
    const hit = (/^0[35789]\d{8}/.exec(d) ?? /^02\d{9}/.exec(d))?.[0];
    if (hit) out.add(hit);
  }
  return [...out];
}

/** "0987654321" → "0987 654 321" cho dễ đọc. */
export function phoneLabel(p: string) {
  return p.length === 10 ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p;
}

// ---------------------------------------------------------------------------
// Link Facebook
// ---------------------------------------------------------------------------

const FB_HOST = /^(?:[a-z0-9-]+\.)*(?:facebook\.com|fb\.com)$/;

/** Đọc link hội nhóm người dùng dán vào; null nếu không phải link nhóm Facebook. */
export function parseGroupUrl(input: string): { url: string; key: string } | null {
  const s = input.trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!FB_HOST.test(u.hostname.toLowerCase())) return null;
  const m = u.pathname.match(/^\/groups\/([A-Za-z0-9._-]+)/);
  if (!m) return null;
  return { url: `https://www.facebook.com/groups/${m[1]}`, key: m[1].toLowerCase() };
}

/** Chỉ nhận link https của Facebook, để link lấy từ bên ngoài không dẫn người dùng sang trang lạ. */
export function safeFacebookUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !FB_HOST.test(u.hostname.toLowerCase())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Lịch quét (giờ Việt Nam, UTC+7, không đổi giờ mùa)
// ---------------------------------------------------------------------------

const VN_OFFSET_MS = 7 * 3600 * 1000;
/** Mốc cuối cùng trong ngày còn được chạy bù trong ngần này phút, sau đó nghỉ tới hôm sau. */
const LAST_SLOT_GRACE_MIN = 15;

type Schedule = Pick<LeadSettings, "startHour" | "endHour" | "intervalMinutes">;

/** Các mốc quét trong ngày, tính bằng phút kể từ 0 giờ. Ví dụ 9h tới 22h, 2 tiếng một lần: 9h, 11h, ..., 21h. */
export function scanSlots(s: Schedule): number[] {
  const out: number[] = [];
  const step = Math.max(15, s.intervalMinutes);
  for (let m = s.startHour * 60; m <= s.endHour * 60 && m < 24 * 60; m += step) out.push(m);
  return out;
}

function vnClock(now: Date) {
  const t = new Date(now.getTime() + VN_OFFSET_MS);
  const dayStart =
    Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - VN_OFFSET_MS;
  return { dayStart, minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

/** 0 giờ hôm nay theo giờ Việt Nam. */
export const vnDayStart = (now: Date) => new Date(vnClock(now).dayStart);

/** Mốc quét đang tới lượt (mốc gần nhất đã qua trong khung giờ), hoặc null nếu đang ngoài khung giờ. */
export function currentSlot(s: Schedule, now: Date): Date | null {
  const { dayStart, minutes } = vnClock(now);
  const slots = scanSlots(s);
  const slot = slots.filter((m) => m <= minutes).pop();
  if (slot === undefined) return null;
  const isLast = slot === slots[slots.length - 1];
  if (isLast && minutes > Math.max(slot, s.endHour * 60) + LAST_SLOT_GRACE_MIN) return null;
  return new Date(dayStart + slot * 60_000);
}

/** Mốc quét kế tiếp sau thời điểm `now` (có thể là sáng hôm sau). */
export function nextSlot(s: Schedule, now: Date): Date {
  const { dayStart, minutes } = vnClock(now);
  const slots = scanSlots(s);
  const later = slots.find((m) => m > minutes);
  if (later !== undefined) return new Date(dayStart + later * 60_000);
  return new Date(dayStart + 24 * 3600 * 1000 + (slots[0] ?? s.startHour * 60) * 60_000);
}

/** Câu báo lỗi nếu cài đặt quét không hợp lệ, hoặc null. */
export function settingsProblem(s: LeadSettings): string | null {
  const int = (n: number) => Number.isInteger(n);
  if (!int(s.startHour) || s.startHour < 0 || s.startHour > 23) return "Giờ bắt đầu phải từ 0 đến 23.";
  if (!int(s.endHour) || s.endHour < 1 || s.endHour > 24) return "Giờ kết thúc phải từ 1 đến 24.";
  if (s.endHour <= s.startHour) return "Giờ kết thúc phải sau giờ bắt đầu.";
  if (!int(s.intervalMinutes) || s.intervalMinutes < 15 || s.intervalMinutes > 720)
    return "Khoảng cách giữa hai lần quét phải từ 15 phút đến 12 tiếng.";
  if (!int(s.postsPerGroup) || s.postsPerGroup < 1 || s.postsPerGroup > 100)
    return "Số bài lấy ở mỗi nhóm phải từ 1 đến 100.";
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(s.model))
    return "Tên model chỉ gồm chữ, số, dấu chấm và gạch nối, ví dụ gpt-5-2.";
  if (s.criteria.length > 1000) return "Phần mô tả mặt hàng dài quá 1.000 ký tự.";
  if (s.zaloChatId && !ZALO_CHAT_ID.test(s.zaloChatId))
    return "Mã nhóm Zalo chỉ gồm chữ và số, không có khoảng trắng.";
  if (s.zaloNotify && !s.zaloChatId)
    return "Chưa có mã nhóm Zalo nhận thông báo. Bấm Tìm nhóm, hoặc tắt thông báo Zalo.";
  return null;
}

// ---------------------------------------------------------------------------
// Thông báo lead mới vào nhóm Zalo
// ---------------------------------------------------------------------------

/** Mã cuộc trò chuyện Zalo trả về là một chuỗi chữ và số, ví dụ "6ede9afa66b88fe6d6a9". */
export const ZALO_CHAT_ID = /^[A-Za-z0-9._:-]{1,64}$/;

/** Cuộc trò chuyện vừa nhắn tới bot, tìm được khi bấm "Tìm nhóm". */
export type ZaloChat = {
  chatId: string;
  /** false = trò chuyện riêng giữa một người với bot */
  group: boolean;
  /** Tên người gửi tin nhắn mà bot nhận được */
  from: string;
};

/** Zalo nhận mỗi tin tối đa 2.000 ký tự. */
const ZALO_TEXT_MAX = 2000;
const NOTICE_HEAD = "Thông báo Lead mới";
const NOTICE_FOOT = "Vui lòng mở CRM để xem chi tiết";

/**
 * Nội dung thông báo lead mới gửi vào nhóm Zalo: mỗi người phụ trách một dòng kèm số lead, không có link
 * bài viết hay số điện thoại. `unassigned`: số lead chưa giao cho ai.
 */
export function leadNotice(shares: { name: string; count: number }[], unassigned = 0): string {
  const lines = [...shares]
    .filter((s) => s.count > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "vi"))
    .map((s) => `- ${s.name.replace(/\s+/g, " ").trim()}: ${s.count} lead mới`);
  if (unassigned > 0) lines.push(`- Chưa giao: ${unassigned} lead mới`);
  // Quá nhiều người thì cắt bớt cho vừa một tin, để Zalo không từ chối cả thông báo.
  const wrap = (body: string[]) => `${NOTICE_HEAD}\n${body.join("\n")}\n\n${NOTICE_FOOT}`;
  let kept = lines;
  const body = () =>
    kept.length < lines.length ? [...kept, `- … và ${lines.length - kept.length} dòng nữa`] : kept;
  while (kept.length > 1 && wrap(body()).length > ZALO_TEXT_MAX) kept = kept.slice(0, -1);
  return wrap(body());
}
