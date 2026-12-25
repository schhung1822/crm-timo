"use client";

import { useSyncExternalStore } from "react";
import { ApiError, asJson, call } from "./api";
import { isAppPath, type Notice, type NoticePage } from "./notices";
import { toast } from "./toast";

/**
 * Phía trình duyệt của thông báo: con số chưa đọc trên chuông và trên biểu tượng ứng dụng, danh sách thông báo,
 * và việc bật thông báo đẩy cho thiết bị này.
 *
 * Con số chưa đọc đi nhờ lần hỏi sổ định kỳ (lib/store.ts gọi `noteUnread`), nên không có vòng hỏi riêng.
 * Danh sách chỉ tải khi mở chuông hoặc khi có thông báo mới tới.
 */

/** Thiết bị này với thông báo đẩy. */
export type PushStatus =
  /** Chưa xem xong */
  | "checking"
  /** Trình duyệt không nhận được thông báo đẩy */
  | "unsupported"
  /** iPhone, iPad mở bằng Safari: phải thêm ứng dụng vào Màn hình chính trước */
  | "install"
  /** Người dùng đã chặn thông báo của trang trong trình duyệt */
  | "denied"
  | "off"
  | "on";

type State = {
  unread: number;
  /** null khi chưa tải lần nào */
  items: Notice[] | null;
  loading: boolean;
  /** Câu báo khi không tải được danh sách */
  error: string;
  /** Những thông báo còn chưa đọc lúc vừa mở chuông, để vẫn tô nổi sau khi đã đánh dấu đã đọc */
  fresh: number[];
  push: PushStatus;
};

const initial: State = { unread: 0, items: null, loading: false, error: "", fresh: [], push: "checking" };
let state = initial;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export const useNotices = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
    () => initial,
  );

const messageOf = (e: unknown) =>
  e instanceof ApiError
    ? e.message
    : e instanceof TypeError
      ? "Không nối được máy chủ. Hãy kiểm tra mạng rồi thử lại."
      : e instanceof Error
        ? e.message
        : "Có lỗi xảy ra. Hãy thử lại.";

// ---------------------------------------------------------------------------
// Con số trên biểu tượng ứng dụng
// ---------------------------------------------------------------------------

type BadgeNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/**
 * Đặt con số trên biểu tượng ứng dụng ở màn hình chính (iPhone, iPad đã cho phép thông báo; Chrome, Edge trên máy tính).
 * Android không có con số riêng: máy tự hiện chấm khi còn thông báo đẩy chưa xem.
 */
function badge(count: number) {
  if (typeof navigator === "undefined") return;
  const nav = navigator as BadgeNavigator;
  try {
    const done = count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.();
    done?.catch(() => {});
  } catch {
    // Trình duyệt không cho đặt: bỏ qua, chuông trong ứng dụng vẫn đúng.
  }
  if (count <= 0) clearShown();
}

/**
 * Gỡ các thông báo của ứng dụng còn nằm trên thanh thông báo của máy. Đã xem hết trong ứng dụng thì chấm báo
 * trên biểu tượng (Android) cũng phải tắt, và người đăng nhập sau không thấy thông báo của người trước.
 */
function clearShown() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker
    .getRegistration("/")
    .then(async (reg) => {
      const shown = (await reg?.getNotifications?.()) ?? [];
      for (const n of shown) n.close();
    })
    .catch(() => {});
}

/** Xoá con số trên biểu tượng, gọi lúc đăng xuất để người sau không thấy số của người trước. */
export const clearBadge = () => badge(0);

// ---------------------------------------------------------------------------
// Danh sách và số chưa đọc
// ---------------------------------------------------------------------------

let known = false;
let request = 0;

/** Tải danh sách thông báo. `announce`: có thông báo mới tới lúc đang mở ứng dụng thì hiện một dòng báo. */
export async function loadNotices({ announce = false } = {}): Promise<NoticePage | null> {
  const mine = ++request;
  set({ loading: true });
  try {
    const page = (await (await call("/api/notifications")).json()) as NoticePage;
    if (mine !== request) return page;
    known = true;
    set({ items: page.items, unread: page.unread, loading: false, error: "" });
    badge(page.unread);
    // Thiết bị đã bật thông báo đẩy thì máy tự hiện thông báo, không báo hai lần.
    const newest = page.items.find((n) => !n.read);
    if (announce && newest && state.push !== "on") toast(`Thông báo mới: ${newest.title}`);
    return page;
  } catch (e) {
    if (mine === request) set({ loading: false, error: messageOf(e) });
    return null;
  }
}

/**
 * Số chưa đọc máy chủ gửi kèm mỗi lần hỏi sổ. Tăng lên nghĩa là vừa có thông báo mới: tải lại danh sách
 * và báo một dòng. Máy chủ bản cũ không gửi số này thì bỏ qua.
 */
export function noteUnread(count: unknown) {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) return;
  const before = state.unread;
  const first = !known;
  known = true;
  if (count === before && !first) return;
  set({ unread: count });
  badge(count);
  // Lần đầu sau khi mở trang chỉ lấy mốc, không coi là "vừa có thông báo mới".
  if (!first && count > before) void loadNotices({ announce: true });
  else if (!first && state.items) void loadNotices();
}

/** Đánh dấu đã đọc mọi thông báo đang có trong danh sách. */
async function markAllRead() {
  const upTo = state.items?.[0]?.id;
  if (!upTo || !state.unread) return;
  try {
    const res = await call("/api/notifications", { method: "POST", ...asJson({ action: "read", upTo }) });
    const { unread } = (await res.json()) as { unread: number };
    set({
      unread,
      items: state.items?.map((n) => (n.id <= upTo ? { ...n, read: true } : n)) ?? null,
    });
    badge(unread);
  } catch {
    // Chưa đánh dấu được thì lần mở chuông sau làm lại.
  }
}

/** Mở chuông: tải danh sách, nhớ những cái còn mới để tô nổi, rồi đánh dấu đã đọc. */
export async function showNotices() {
  const page = await loadNotices();
  if (!page) return;
  set({ fresh: page.items.filter((n) => !n.read).map((n) => n.id) });
  await markAllRead();
}

/** Đóng chuông: lần mở sau không còn tô nổi những cái đã xem. */
export const hideNotices = () => set({ fresh: [] });

// ---------------------------------------------------------------------------
// Thông báo đẩy trên thiết bị này
// ---------------------------------------------------------------------------

/** Mã tài khoản đã bật thông báo đẩy trên trình duyệt này, để đăng nhập lại thì tự nối lại, người khác thì không. */
const FLAG = "timo.push";

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  // iPad đời mới tự nhận là máy Mac, nhưng có màn hình cảm ứng.
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const installed = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Cài service worker (public/sw.js), phần chạy nền nhận thông báo đẩy. Không cài được thì trả null. */
function worker() {
  registration ??= supported()
    ? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        registration = null;
        return null;
      })
    : Promise.resolve(null);
  return registration;
}

function keyBytes(base64url: string) {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

let me: number | null = null;

const flagged = () => {
  try {
    return me !== null && localStorage.getItem(FLAG) === String(me);
  } catch {
    return false;
  }
};

/** Đăng ký nhận với dịch vụ đẩy của trình duyệt bằng khoá của máy chủ, rồi báo địa chỉ nhận cho máy chủ. */
async function subscribe(reg: ServiceWorkerRegistration) {
  const { publicKey } = (await (await call("/api/push")).json()) as { publicKey: string };
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  // Máy chủ đổi khoá (ví dụ dựng lại cơ sở dữ liệu) thì đăng ký cũ không dùng được nữa.
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call("/api/push", { method: "POST", ...asJson({ subscription: sub.toJSON() }) });
  try {
    if (me !== null) localStorage.setItem(FLAG, String(me));
  } catch {
    // Không ghi nhớ được (chế độ riêng tư): lần mở sau phải bật lại.
  }
}

async function pushStatus(): Promise<PushStatus> {
  if (!supported()) return isIOS() && !installed() ? "install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await worker();
  if (!reg) return "unsupported";
  if (Notification.permission !== "granted" || !flagged()) return "off";
  return (await reg.pushManager.getSubscription()) ? "on" : "off";
}

/**
 * Bật thông báo đẩy cho thiết bị này. Phải gọi thẳng từ một lần bấm nút, vì trình duyệt (nhất là iPhone)
 * chỉ hiện hộp hỏi quyền khi người dùng vừa bấm. Trả về câu báo lỗi, hoặc null nếu đã bật.
 */
export async function enablePush(): Promise<string | null> {
  if (!supported()) return "Trình duyệt này không nhận được thông báo đẩy.";
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      set({ push: permission === "denied" ? "denied" : "off" });
      return "Bạn chưa cho phép thông báo nên chưa bật được.";
    }
    if (!(await worker())) return "Trình duyệt chưa cài được phần nhận thông báo. Hãy tải lại trang rồi thử lại.";
    // Chỉ đăng ký được khi service worker đã chạy.
    await subscribe(await navigator.serviceWorker.ready);
    set({ push: "on" });
    return null;
  } catch (e) {
    set({ push: await pushStatus().catch(() => "off" as const) });
    return `Chưa bật được thông báo: ${messageOf(e)}`;
  }
}

/** Thiết bị này thôi nhận thông báo đẩy. Chuông trong ứng dụng vẫn hoạt động. */
export async function disablePush(): Promise<string | null> {
  try {
    const reg = await worker();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await call("/api/push", { method: "DELETE", ...asJson({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
    try {
      localStorage.removeItem(FLAG);
    } catch {
      // Không có gì để xoá.
    }
    set({ push: "off" });
    return null;
  } catch (e) {
    return `Chưa tắt được thông báo: ${messageOf(e)}`;
  }
}

/** Gửi một thông báo thử cho chính mình. Trả về câu báo kết quả và có thành công không. */
export async function testPush(): Promise<{ ok: boolean; text: string }> {
  try {
    const res = await call("/api/push", { method: "POST", ...asJson({ action: "test" }) });
    const { sent, failed } = (await res.json()) as { sent: number; failed: number };
    void loadNotices();
    if (sent > 0)
      return {
        ok: true,
        text:
          sent > 1
            ? `Đã gửi thông báo thử tới ${sent} thiết bị của bạn.`
            : "Đã gửi thông báo thử. Nó sẽ hiện trên thiết bị sau vài giây.",
      };
    return {
      ok: false,
      text: failed
        ? "Dịch vụ thông báo của trình duyệt từ chối. Hãy tắt rồi bật lại thông báo trên thiết bị này."
        : "Chưa có thiết bị nào của bạn đang bật thông báo đẩy.",
    };
  } catch (e) {
    return { ok: false, text: messageOf(e) };
  }
}

/**
 * Gọi một lần khi đã biết ai đang đăng nhập: cài service worker, nối lại thông báo đẩy nếu người này đã bật
 * trên thiết bị này, và nghe tin từ service worker. `open` được gọi với đường dẫn cần mở khi người dùng bấm
 * vào một thông báo của hệ điều hành trong lúc ứng dụng đang mở. Trả về hàm gỡ.
 */
export function startNotices(userId: number, open: (path: string) => void) {
  me = userId;
  let stopped = false;
  void (async () => {
    let status = await pushStatus().catch(() => "unsupported" as const);
    if (status === "on") {
      // Phiên đăng nhập mới: báo lại địa chỉ nhận để máy chủ gắn thiết bị với phiên này.
      const reg = await worker();
      if (reg) await subscribe(reg).catch(() => {});
      status = await pushStatus().catch(() => "off" as const);
    }
    if (!stopped) set({ push: status });
  })();
  if (!supported()) return () => {};
  const onMessage = (e: MessageEvent) => {
    const data = e.data as { type?: unknown; url?: unknown } | null;
    if (data?.type === "timo:push") void loadNotices();
    if (data?.type === "timo:open" && typeof data.url === "string") {
      try {
        const url = new URL(data.url, location.origin);
        const path = url.pathname + url.search;
        if (url.origin === location.origin && isAppPath(path)) open(path);
      } catch {
        // Địa chỉ hỏng: bỏ qua.
      }
    }
  };
  navigator.serviceWorker.addEventListener("message", onMessage);
  return () => {
    stopped = true;
    navigator.serviceWorker.removeEventListener("message", onMessage);
  };
}
