import type { StaffMember } from "./account";
import { ROLE_LABEL } from "./docs";
import { fold } from "./format";

/**
 * Nhắc tên người khác trong nhật ký đơn bằng cách gõ @. Tệp này dùng chung cho trình duyệt và máy chủ:
 * ai được nhắc trong một đơn, và tìm các lần nhắc tên trong một câu ghi chú.
 *
 * Ghi chú lưu nguyên câu chữ ("@Trần Thị Mai xem giúp giá") kèm mã tài khoản của những người được nhắc,
 * nên đổi tên tài khoản về sau không làm sai người nhận.
 */

/** Một người có thể nhắc tới trong đơn đang mở. */
export type Mentionable = {
  id: number;
  name: string;
  /** Dòng phụ dưới tên: vai trò, và có phải người phụ trách đơn không */
  hint: string;
};

/**
 * Người thấy được một đơn: được vào mục Đặt hàng, và nếu là nhân viên chỉ thấy đơn của mình thì phải là
 * người phụ trách đơn đó. Nhắc người không mở được đơn thì họ bấm vào thông báo cũng không thấy gì.
 */
export const seesOrder = (
  who: { id: number; seesOrders: boolean; ownOrdersOnly: boolean },
  staffId: number | null,
) => who.seesOrders && (!who.ownOrdersOnly || who.id === staffId);

/**
 * Những người nhắc được trong đơn do `staffId` phụ trách, trừ chính người đang ghi (`me`).
 * Người phụ trách đơn đứng đầu, rồi tới chủ xưởng, rồi những người còn lại theo tên.
 */
export function mentionable(staff: StaffMember[], staffId: number | null, me: number | null): Mentionable[] {
  const rank = (s: StaffMember) => (s.id === staffId ? 0 : s.role === "owner" ? 1 : 2);
  return staff
    .filter((s) => s.active && s.id !== me && s.displayName.trim() && seesOrder(s, staffId))
    .sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName, "vi"))
    .map((s) => ({
      id: s.id,
      name: s.displayName.trim(),
      hint: s.id === staffId ? `Phụ trách đơn này, ${ROLE_LABEL[s.role]}` : ROLE_LABEL[s.role],
    }));
}

const WORD = /[\p{L}\p{N}_]/u;

/** Một lần nhắc tên trong câu: đoạn chữ từ `start` tới `end`, và những tài khoản mang tên đó. */
export type MentionSpan = { start: number; end: number; ids: number[] };

/**
 * Tìm các lần nhắc tên trong `text`. "@" phải đứng đầu câu hoặc sau một ký tự không phải chữ, số (để không
 * bắt nhầm địa chỉ thư), ngay sau là đúng tên một người và sau tên không còn chữ nào dính liền.
 * Tên dài được khớp trước ("@Mai Anh" không bị hiểu là "@Mai"); không phân biệt hoa thường.
 * Hai tài khoản trùng tên thì cả hai cùng được nhắc, để không ai bị sót.
 */
export function findMentions(text: string, people: { id: number; name: string }[]): MentionSpan[] {
  const byName = new Map<string, { length: number; ids: number[] }>();
  for (const p of people) {
    const name = p.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const seen = byName.get(key);
    if (seen) seen.ids.push(p.id);
    else byName.set(key, { length: name.length, ids: [p.id] });
  }
  const names = [...byName].sort((a, b) => b[1].length - a[1].length);
  const out: MentionSpan[] = [];
  if (!names.length) return out;
  let i = text.indexOf("@");
  while (i !== -1) {
    const from = i + 1;
    const hit =
      i > 0 && WORD.test(text[i - 1])
        ? undefined
        : names.find(
            ([key, { length }]) =>
              text.slice(from, from + length).toLowerCase() === key && !WORD.test(text[from + length] ?? ""),
          );
    if (hit) out.push({ start: i, end: from + hit[1].length, ids: hit[1].ids });
    i = text.indexOf("@", hit ? from + hit[1].length : from);
  }
  return out;
}

/** Mã những người được nhắc trong `text`, mỗi người một lần. */
export const mentionedIds = (text: string, people: { id: number; name: string }[]) => [
  ...new Set(findMentions(text, people).flatMap((m) => m.ids)),
];

/** Phần đang gõ dở sau một dấu "@", để hiện danh sách gợi ý. */
export type MentionQuery = {
  /** Vị trí dấu "@" trong câu */
  start: number;
  /** Chữ đã gõ sau "@" tới con trỏ */
  query: string;
};

/**
 * Người dùng có đang gõ dở một lần nhắc tên ngay trước con trỏ không: dấu "@" gần nhất phải đứng đầu câu
 * hoặc sau một ký tự không phải chữ, số (cùng quy tắc với `findMentions`), và phần sau nó còn ngắn.
 */
export function mentionQuery(text: string, caret: number): MentionQuery | null {
  const upto = text.slice(0, caret);
  const start = upto.lastIndexOf("@");
  if (start < 0 || (start > 0 && WORD.test(upto[start - 1]))) return null;
  const query = upto.slice(start + 1);
  return query.length > 40 ? null : { start, query };
}

/** Những người khớp phần đang gõ: tìm theo tên hoặc vai trò, không cần gõ dấu ("chu" ra "Chủ xưởng"). */
export function matchMentions(people: Mentionable[], query: string): Mentionable[] {
  const q = fold(query).trim();
  if (!q) return people;
  // Đã gõ xong đúng tên một người rồi gõ tiếp dấu cách: coi như xong, không gợi ý lại.
  if (/\s$/.test(query) && people.some((p) => fold(p.name) === q)) return [];
  return people.filter((p) => fold(p.name).includes(q) || fold(p.hint).includes(q));
}
