import { STAGES, stageLabel } from "./orders";
import type { Role, Stage } from "./types";

/**
 * Thông báo trong ứng dụng (cái chuông) và thông báo đẩy. Tệp này dùng chung cho trình duyệt và máy chủ:
 * hình dạng dữ liệu, ai được báo việc gì và câu chữ của từng thông báo. Việc lưu và gửi nằm ở lib/server/notify.ts.
 */

export type NoticeKind = "lead" | "order" | "mention" | "test";
const KINDS: NoticeKind[] = ["lead", "order", "mention", "test"];
export const noticeKind = (x: unknown): NoticeKind =>
  KINDS.includes(x as NoticeKind) ? (x as NoticeKind) : "order";

/** Một thông báo của người đang đăng nhập, như máy chủ trả về. */
export type Notice = {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  /** Trang mở ra khi bấm vào */
  url: string;
  at: string;
  read: boolean;
};

export type NoticePage = { items: Notice[]; unread: number };

/** Số thông báo gần nhất gửi về cho cái chuông. */
export const NOTICE_LIMIT = 50;
/** Thông báo cũ hơn ngần này ngày thì máy chủ dọn đi. */
export const NOTICE_KEEP_DAYS = 60;

/** Một thông báo sắp gửi cho một người. */
export type Draft = {
  userId: number;
  kind: NoticeKind;
  title: string;
  body: string;
  url: string;
  /** Thông báo đẩy cùng nhãn thay thế nhau trên điện thoại, để không dồn thành một chồng */
  tag: string;
};

/** Người có thể nhận thông báo, kèm những gì quyết định họ được báo việc gì. */
export type Person = {
  id: number;
  role: Role;
  /** Được xem mục Đặt hàng */
  orders: boolean;
  /** Chỉ thấy đơn mình phụ trách (nhân viên Bán hàng, khi chủ xưởng bật quy tắc này) */
  ownOrdersOnly: boolean;
  /** Được xem mục Lead */
  leads: boolean;
};

/** Chỉ nhận đường dẫn trong ứng dụng, để bấm vào thông báo không bị đưa sang trang lạ. */
export const isAppPath = (url: unknown): url is string =>
  typeof url === "string" &&
  url.startsWith("/") &&
  !url.startsWith("//") &&
  !url.includes("\\") &&
  url.length <= 200;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

// ---------------------------------------------------------------------------
// Lead
// ---------------------------------------------------------------------------

/** Số lead vừa về tay từng người; `staffId` null là số lead chưa giao cho ai. */
export type LeadShare = { staffId: number | null; count: number };

/**
 * Thông báo sau khi lead về tay nhân viên. Cố ý không kèm link bài viết, số điện thoại hay nội dung bài,
 * giống thông báo vào nhóm Zalo: muốn xem thì mở mục Lead.
 *
 * - Mỗi nhân viên được báo số lead vừa nhận, trừ khi chính họ là người làm (`actorId`).
 * - `summary` (lượt quét vừa xong): chủ xưởng được báo tổng số lead mới và đã chia hay chưa.
 */
export function leadNotices(
  shares: LeadShare[],
  people: Person[],
  { actorId = null, summary = false }: { actorId?: number | null; summary?: boolean } = {},
): Draft[] {
  const out: Draft[] = [];
  const can = new Map(people.map((p) => [p.id, p]));
  const given = shares.filter((s) => s.staffId !== null && s.count > 0);
  for (const s of given) {
    const who = can.get(s.staffId!);
    if (!who?.leads || who.id === actorId) continue;
    out.push({
      userId: who.id,
      kind: "lead",
      title: `Bạn có ${s.count} lead mới`,
      body: "Mở mục Lead để xem và liên hệ khách.",
      url: "/lead",
      tag: "lead",
    });
  }
  if (!summary) return out;
  const total = shares.reduce((n, s) => n + Math.max(0, s.count), 0);
  if (!total) return out;
  const free = shares.find((s) => s.staffId === null)?.count ?? 0;
  const body =
    free >= total
      ? "Chưa giao cho ai. Mở mục Lead để chia."
      : free > 0
        ? `Đã chia ${total - free} lead cho ${given.length} nhân viên, còn ${free} lead chưa giao.`
        : `Đã chia cho ${given.length} nhân viên.`;
  const told = new Set(out.map((d) => d.userId));
  for (const p of people) {
    if (p.role !== "owner" || p.id === actorId || told.has(p.id)) continue;
    out.push({
      userId: p.id,
      kind: "lead",
      title: `Quét được ${total} lead mới`,
      body,
      url: "/lead",
      tag: "lead",
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Đơn đặt hàng
// ---------------------------------------------------------------------------

/** Một ghi chú trong nhật ký đơn có nhắc tên người khác (gõ @). */
export type OrderNote = {
  /** Vị trí trong nhật ký, để biết ghi chú nào vừa thêm */
  index: number;
  text: string;
  /** Mã tài khoản những người được nhắc */
  ids: number[];
};

/** Phần của một đơn đủ để biết nó vừa đổi gì. */
export type OrderHead = {
  id: number;
  no: string;
  customer: string;
  stage: Stage;
  staffId: number | null;
  /** Số mục đang có trong nhật ký */
  logCount: number;
  /** Các ghi chú có nhắc tên người khác */
  notes: OrderNote[];
};

const isStage = (x: unknown): x is Stage => STAGES.some((s) => s.id === x);

/** Một ghi chú nhắc tối đa ngần này người; nhiều hơn là dữ liệu hỏng. */
const MAX_MENTIONS = 20;

/** Các ghi chú có nhắc tên trong nhật ký trình duyệt gửi lên; mục sai hình dạng thì bỏ qua. */
function orderNotes(log: unknown[]): OrderNote[] {
  const out: OrderNote[] = [];
  log.forEach((entry, index) => {
    const x = entry as { text?: unknown; mentions?: unknown } | null;
    if (!x || !Array.isArray(x.mentions)) return;
    const ids = [...new Set(x.mentions.filter((id): id is number => Number.isSafeInteger(id)))];
    if (ids.length && ids.length <= MAX_MENTIONS)
      out.push({ index, text: clip(String(x.text ?? "").replace(/\s+/g, " ").trim(), 300), ids });
  });
  return out;
}

/**
 * Đọc phần đầu của một đơn từ dữ liệu trình duyệt gửi lên; sai hình dạng thì bỏ qua đơn đó.
 * Đơn đọc từ cơ sở dữ liệu thì không kèm nhật ký, chỉ có `logCount`.
 */
export function orderHead(x: unknown): OrderHead | null {
  const o = x as (Partial<OrderHead> & { log?: unknown }) | null;
  if (!o || !Number.isSafeInteger(o.id) || typeof o.no !== "string" || !isStage(o.stage)) return null;
  const staffId = o.staffId === null || o.staffId === undefined ? null : Number(o.staffId);
  if (staffId !== null && !Number.isSafeInteger(staffId)) return null;
  const log = Array.isArray(o.log) ? o.log : [];
  return {
    id: o.id!,
    no: clip(o.no.trim(), 20),
    customer: clip(String(o.customer ?? "").trim(), 60) || "khách chưa có tên",
    stage: o.stage,
    staffId,
    logCount: Number.isSafeInteger(o.logCount) ? o.logCount! : log.length,
    notes: orderNotes(log),
  };
}

/** Các ghi chú nhắc tên vừa được thêm vào đơn trong lần lưu này: nằm sau những mục nhật ký đã có trước đó. */
export const newNotes = (o: OrderHead, prev: OrderHead | undefined) =>
  o.notes.filter((n) => n.index >= (prev?.logCount ?? 0));

/**
 * Ngoài chủ xưởng và người phụ trách đơn, vai trò nào được báo khi đơn sang từng bước:
 * thủ kho biết hàng đã gom và sắp về, kế toán biết đơn chờ thanh toán và đơn đã thanh toán xong.
 */
export const STAGE_ROLES: Record<Stage, Role[]> = {
  new: [],
  reported: [],
  gathered: ["warehouse"],
  arrived: ["accountant"],
  done: ["accountant"],
};

/** Một lần lưu đổi quá ngần này đơn thì coi là nạp dữ liệu hàng loạt (dữ liệu mẫu, khôi phục sổ) và không báo. */
export const ORDER_BULK = 5;

/**
 * Thông báo cho một lần lưu sổ có đụng tới đơn đặt hàng:
 *   - đơn mới: báo chủ xưởng;
 *   - đơn sang bước khác: báo chủ xưởng, người phụ trách đơn và vai trò ở `STAGE_ROLES`;
 *   - đơn đổi người phụ trách: báo người vừa được giao;
 *   - ghi chú mới trong nhật ký có nhắc tên (gõ @): báo từng người được nhắc, kèm câu ghi chú.
 * Người làm ra thay đổi (`actor`) không tự nhận thông báo; ai không được xem mục Đặt hàng cũng không nhận,
 * và nhân viên chỉ thấy đơn của mình thì chỉ nhận về đơn mình phụ trách.
 * Mỗi người chỉ nhận một thông báo cho mỗi đơn trong một lần lưu; được nhắc tên thì nhận câu nhắc tên.
 */
export function orderNotices(
  actor: { id: number; name: string },
  before: Map<number, OrderHead>,
  after: OrderHead[],
  people: Person[],
): Draft[] {
  const drafts: Draft[] = [];
  let touched = 0;
  for (const o of after) {
    const prev = before.get(o.id);
    const moved = !!prev && prev.stage !== o.stage;
    const handed = o.staffId !== null && o.staffId !== (prev ? prev.staffId : actor.id);
    const notes = newNotes(o, prev);
    if (prev && !moved && !handed && !notes.length) continue;
    touched += 1;
    const url = `/dat-hang?don=${o.id}`;
    const told = new Set<number>([actor.id]);
    const tell = (p: Person | undefined, title: string, body: string, kind: NoticeKind = "order") => {
      if (!p || !p.orders || (p.ownOrdersOnly && p.id !== o.staffId) || told.has(p.id)) return;
      told.add(p.id);
      // Nhắc tên dùng nhãn riêng, để trên điện thoại không bị thông báo đổi bước của cùng đơn thay mất.
      drafts.push({ userId: p.id, kind, title, body, url, tag: `${kind}-${o.id}` });
    };
    // Được nhắc tên là việc cần người đó trả lời, nên câu này đi trước các câu báo chung bên dưới.
    for (const note of notes)
      for (const id of note.ids)
        tell(
          people.find((p) => p.id === id),
          `${actor.name} nhắc bạn ở đơn ${o.no}`,
          `Khách ${o.customer}: ${clip(note.text, 160)}`,
          "mention",
        );
    // Người vừa được giao đơn nhận câu riêng, không nhận thêm câu "đơn mới" hay "đơn sang bước".
    if (handed)
      tell(
        people.find((p) => p.id === o.staffId),
        `Bạn được giao đơn ${o.no}`,
        `Khách ${o.customer}, đang ở bước ${stageLabel(o.stage)}. ${actor.name} vừa giao cho bạn.`,
      );
    if (!prev) {
      for (const p of people)
        if (p.role === "owner")
          tell(p, `Đơn mới ${o.no}`, `${actor.name} vừa lên đơn cho khách ${o.customer}.`);
    } else if (moved) {
      const roles = STAGE_ROLES[o.stage];
      for (const p of people)
        if (p.role === "owner" || p.id === o.staffId || roles.includes(p.role))
          tell(
            p,
            `${o.no}: ${stageLabel(o.stage)}`,
            `Khách ${o.customer}. ${actor.name} vừa chuyển đơn sang bước này.`,
          );
    }
  }
  return touched > ORDER_BULK ? [] : drafts;
}

// ---------------------------------------------------------------------------
// Hiển thị
// ---------------------------------------------------------------------------

/** "vừa xong", "5 phút trước", "3 giờ trước", "hôm qua", rồi tới ngày tháng. */
export function ago(iso: string, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const minutes = Math.floor((now - t) / 60_000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "hôm qua";
  if (days < 7) return `${days} ngày trước`;
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Con số trên chuông: quá 99 thì ghi "99+". */
export const badgeText = (n: number) => (n > 99 ? "99+" : String(n));
