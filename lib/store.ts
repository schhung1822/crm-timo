"use client";

import { useSyncExternalStore } from "react";
import type { SessionUser } from "./account";
import { ApiError, asJson, call } from "./api";
import { addSampleDocs } from "./docs";
import { listColors } from "./colors";
import { readLegacy, retireLegacy, uploadLegacyMedia } from "./legacy";
import { noteUnread } from "./notify";
import { upgradeOrder } from "./orders";
import { carryPlaces } from "./places";
import {
  forbiddenChange,
  onlyMerged,
  ORDER_LINKED,
  rollChanges,
  sectionInfo,
  sectionOfPath,
} from "./permissions";
import { addSampleOrders, emptyData, sampleData, seedPalette } from "./sample";
import { installAuthRedirects } from "./session";
import { diff, emptySnapshot, snapshotOf, type Collection, type Snapshot } from "./sync";
import { toast } from "./toast";
import type { Data } from "./types";

/**
 * Sổ nằm trong Postgres, nhưng mọi nghiệp vụ vẫn chạy ngay trong trình duyệt trên một bản nháp của
 * `Data` (xem lib/actions.ts). Mỗi lần `mutate`, màn hình đổi ngay, rồi phần thay đổi được gửi lên máy
 * chủ trong nền. Máy chủ chỉ nhận nếu sổ chưa bị ai khác sửa (so theo phiên bản `rev`).
 *
 * `role` lấy từ tài khoản đang đăng nhập (máy chủ gửi kèm mỗi lần đọc sổ), không nằm trong sổ.
 */

const POLL_MS = 15_000;

export function isData(x: unknown): x is Data {
  const d = x as Data | null;
  return (
    !!d &&
    typeof d === "object" &&
    d.version === 1 &&
    typeof d.seq?.id === "number" &&
    typeof d.settings?.lowRolls === "number" &&
    [d.products, d.rolls, d.customers, d.slips, d.receipts, d.returns, d.imports].every(
      Array.isArray,
    )
  );
}

/**
 * Bổ sung các phần mới thêm cho sổ lưu từ bản trước. `places`: danh sách kho và chi nhánh dùng cho sổ chưa có
 * (bản sao lưu cũ khôi phục vào sổ đang mở thì giữ các kho, chi nhánh đang khai báo); không truyền thì lấy danh
 * sách mặc định.
 */
export function upgrade(old: Data, places?: Pick<Data, "branches" | "warehouses">): Data {
  const empty = emptyData();
  const d: Data = {
    ...empty,
    ...old,
    seq: { ...empty.seq, ...old.seq },
    settings: { ...empty.settings, ...old.settings },
  };
  if (!old.palette) {
    // Sổ cũ: lập danh sách màu từ các màu đang dùng để không mất gì.
    d.palette = [];
    if (d.sample) seedPalette(d);
    listColors(d);
  }
  if (!old.labels) d.seq.id += empty.labels.length;
  if (!old.labels) d.labels = empty.labels.map((l, i) => ({ ...l, id: d.seq.id - i }));
  // Sổ cũ chưa có kho và chi nhánh: mã của hai danh sách nối tiếp bộ đếm của chính sổ đó.
  if (!old.branches && !old.warehouses) carryPlaces(d, places ?? empty);
  else {
    d.branches = old.branches ?? [];
    d.warehouses = old.warehouses ?? [];
  }
  // `??=` vì sổ lưu từ bản trước chưa có các trường này.
  for (const p of d.products) {
    p.photos ??= [];
    p.composition ??= "";
    p.weight ??= "";
    p.price ??= 0;
    p.per ??= "kg";
    p.costCny ??= 0;
    p.supplierId ??= null;
    p.prices ??= [];
    p.note ??= "";
  }
  for (const r of d.rolls) {
    r.orderId ??= null;
    r.cost ??= 0;
    r.warehouseId ??= null;
  }
  for (const s of d.slips) {
    s.orderId ??= null;
    s.warehouseId ??= null;
    for (const l of s.lines) l.core ??= 0;
  }
  for (const i of d.imports) i.warehouseId ??= null;
  // Phiếu trả ghi trước khi theo dõi từng món về kho nào: cây nguyên theo cờ chung của phiếu, ký lẻ không nhập kho.
  for (const r of d.returns) {
    r.reason ??= "";
    r.warehouseId ??= null;
    for (const i of r.items)
      if (i.rollId === undefined)
        i.rollId =
          (r.restocked && i.roll !== null
            ? d.slips.find((s) => s.id === r.slipId)?.lines[i.line]?.rolls[i.roll]?.rollId
            : null) ?? null;
  }
  for (const r of d.receipts) r.orderId ??= null;
  // Trước khi có đơn vị vận chuyển, cả danh sách đều là nhà cung cấp vải.
  for (const s of d.suppliers) s.kind ??= "fabric";
  for (const o of d.orders) upgradeOrder(d, o);
  if (!old.orders && d.sample) addSampleOrders(d);
  if (!old.docs && d.sample) addSampleDocs(d);
  for (const x of d.docs) {
    x.shared ??= false;
    x.kind ??= "file";
    x.body ??= "";
    x.authorId ??= null;
    x.viewers ??= [];
    x.editRoles ??= [];
    x.editors ??= [];
  }
  return d;
}

// ---------------------------------------------------------------------------
// Trạng thái
// ---------------------------------------------------------------------------

type Phase = { status: "loading" | "ready" | "error"; error: string };

let cache: Data | null = null;
/** Những gì máy chủ đang có, để biết phải gửi gì */
let synced = emptySnapshot();
/** Phiên bản của sổ trên máy chủ mà `synced` tương ứng */
let rev = 0;
let phase: Phase = { status: "loading", error: "" };
/** Người đang đăng nhập, theo lần đọc sổ gần nhất */
let user: SessionUser | null = null;
/** Có thay đổi chưa lên máy chủ */
let pending = false;
let offline = false;
let started = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((fn) => fn());

function setPhase(status: Phase["status"], error = "") {
  phase = { status, error };
  emit();
}

/** Ghi nhận người dùng máy chủ báo về; vai trò đổi thì màn hình đổi theo. */
function setUser(next: SessionUser | undefined) {
  if (!next) return;
  const changed = JSON.stringify(user) !== JSON.stringify(next);
  user = next;
  if (cache && cache.role !== next.role) cache = { ...cache, role: next.role };
  if (changed) emit();
}

/** Dùng bản sổ từ máy chủ làm bản hiện tại. */
function adopt(nextRev: number, data: Data) {
  cache = {
    ...data,
    // Máy chủ bản cũ hơn (đang cập nhật dở) chưa gửi hai danh sách này.
    branches: data.branches ?? [],
    warehouses: data.warehouses ?? [],
    role: user?.role ?? data.role,
  };
  synced = snapshotOf(cache);
  rev = nextRev;
  pending = false;
}

// ---------------------------------------------------------------------------
// Nói chuyện với máy chủ
// ---------------------------------------------------------------------------

type Book = {
  rev: number;
  data?: Data | null;
  unchanged?: boolean;
  user?: SessionUser;
  /** Số thông báo chưa đọc của người này, cho cái chuông (xem lib/notify.ts) */
  unread?: number;
};

const fetchBook = async (since = 0): Promise<Book> =>
  (await call(since ? `/api/data?since=${since}` : "/api/data")).json();

/** Gửi phần thay đổi của `d` so với máy chủ. Trả về false nếu không có gì để gửi; ném lỗi nếu máy chủ từ chối. */
async function send(d: Data) {
  const next = snapshotOf(d);
  const change = diff(synced, next, d);
  if (!change) return false;
  const res = await call("/api/data", { method: "POST", ...asJson({ base: rev, ...change }) });
  rev = (await res.json()).rev;
  synced = next;
  return true;
}

let flushing: Promise<void> | null = null;
let again = false;
let scheduled = false;

/** Gom các lần `mutate` liền nhau trong cùng một lượt chạy thành một lần gửi. */
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    void flush();
  });
}

function flush(): Promise<void> {
  if (flushing) {
    again = true;
    return flushing;
  }
  flushing = (async () => {
    try {
      do {
        again = false;
        if (cache) await send(cache);
      } while (again);
      // Không có chữ `await` nào giữa vòng lặp trên và dòng này, nên chưa có thay đổi nào lọt vào giữa.
      pending = false;
      offline = false;
    } catch (e) {
      await onSendFailed(e);
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

async function onSendFailed(e: unknown) {
  // Máy chủ đã xem và từ chối: bản trên màn hình sai lệch với sổ thật, nên bỏ nó và tải lại sổ.
  if (e instanceof ApiError && [400, 403, 409, 413, 422].includes(e.status)) {
    toast(
      e.status === 409
        ? "Sổ vừa được sửa từ nơi khác nên thao tác vừa rồi chưa được lưu. Đã tải lại sổ mới, hãy làm lại."
        : `Không lưu được: ${e.message} Đã tải lại sổ từ máy chủ.`,
      "error",
    );
    pending = false;
    await load();
    return;
  }
  // Mất mạng hay máy chủ lỗi tạm: giữ thay đổi trên màn hình và thử lại sau.
  pending = true;
  if (!offline) {
    offline = true;
    // Máy chủ nói rõ vì sao (vd. chưa chạy migration) thì báo đúng câu đó.
    toast(
      e instanceof ApiError && e.body.code === "migrate"
        ? e.message
        : "Chưa lưu được lên máy chủ. Thay đổi vẫn còn trên màn hình và sẽ được thử lại.",
      "error",
    );
  }
}

/** Sổ trên máy chủ chưa có: chuyển sổ cũ trong trình duyệt lên, hoặc bắt đầu bằng dữ liệu mẫu. */
async function bootstrap() {
  // Chỉ chủ xưởng được tạo sổ; người khác đăng nhập trước thì chờ, tránh đưa dữ liệu mẫu đè lên sổ thật chưa kịp chuyển.
  if (user?.role !== "owner")
    throw new Error(
      "Sổ chưa có dữ liệu. Hãy nhờ chủ xưởng đăng nhập trước để khởi tạo, rồi bấm Thử lại.",
    );
  const raw = readLegacy();
  let old: Data | null = null;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isData(parsed)) old = upgrade(parsed);
  } catch {
    // Sổ cũ hỏng: bỏ qua, không đụng tới bản gốc.
  }
  const first = old ?? sampleData();
  synced = emptySnapshot();
  rev = 0;
  try {
    // Ảnh và tệp lên trước để sổ không bao giờ trỏ vào ảnh chưa có.
    if (old) await uploadLegacyMedia();
    await send(first);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      // Máy khác vừa tạo sổ trước ta một chút: dùng sổ đó.
      const book = await fetchBook();
      if (book.data) return adopt(book.rev, book.data);
    }
    throw e;
  }
  // Chỉ đưa sổ ra màn hình khi máy chủ đã nhận, để mọi thao tác sau đó đều dựa trên sổ đã có ở máy chủ.
  cache = { ...first, role: user.role };
  if (old && raw) retireLegacy(raw);
}

async function load() {
  try {
    const book = await fetchBook();
    setUser(book.user);
    noteUnread(book.unread);
    if (book.data) adopt(book.rev, book.data);
    else await bootstrap();
    offline = false;
    setPhase("ready");
  } catch (e) {
    // Hết phiên hoặc bị buộc đổi mật khẩu: trang đang được chuyển đi (xem installAuthRedirects), không báo lỗi.
    if (e instanceof ApiError && (e.status === 401 || e.body.code === "must_change_password"))
      return;
    const message = e instanceof Error ? e.message : "Không đọc được sổ từ máy chủ.";
    // Đang dùng dở thì giữ nguyên màn hình, chỉ báo lỗi.
    if (cache) toast(message, "error");
    else setPhase("error", message);
  }
}

/** Những gì quyết định máy chủ gửi phần nào của sổ cho người này. */
const scopeOf = (u: SessionUser | null) =>
  u ? `${u.role}|${u.permissions.docs !== "none"}|${u.ownOrdersOnly}` : "";

/** Hỏi nhẹ xem máy khác có sửa sổ không, có thì lấy bản mới. */
async function refresh() {
  if (phase.status !== "ready" || pending || flushing) return;
  try {
    const scopeBefore = scopeOf(user);
    let book = await fetchBook(rev);
    setUser(book.user);
    noteUnread(book.unread);
    // Máy chủ gửi phần sổ tuỳ người xem (tài liệu theo vai trò, đơn của riêng mình…): phạm vi đó đổi
    // thì sổ gửi về khác đi dù phiên bản không đổi, nên lấy lại cả sổ.
    if (book.unchanged && scopeBefore && scopeOf(user) !== scopeBefore) book = await fetchBook();
    // Trong lúc chờ mà người dùng đã sửa thì giữ bản của họ.
    if (pending || flushing) return;
    if (book.data) {
      adopt(book.rev, book.data);
      emit();
    } else if (!book.unchanged) {
      // Sổ trên máy chủ đã bị xoá (ví dụ db:reset): làm lại từ đầu.
      await load();
    }
  } catch {
    // Mạng chập chờn: lần hỏi sau sẽ lấy.
  }
}

function start() {
  if (started) return;
  started = true;
  installAuthRedirects();
  void load();
  const tick = () => {
    if (pending) schedule();
    else if (document.visibilityState === "visible") void refresh();
  };
  setInterval(tick, POLL_MS);
  window.addEventListener("focus", tick);
  window.addEventListener("online", tick);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("beforeunload", (e) => {
    if (!pending) return;
    e.preventDefault();
    e.returnValue = "";
  });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  start();
  return () => {
    listeners.delete(fn);
  };
}

// ---------------------------------------------------------------------------
// Giao diện cho phần còn lại của ứng dụng
// ---------------------------------------------------------------------------

export function replaceData(next: Data) {
  // Vai trò do tài khoản quyết định, không thay được từ bản sao lưu hay từ màn hình.
  cache = user && next.role !== user.role ? { ...next, role: user.role } : next;
  pending = true;
  emit();
  schedule();
}

/**
 * Thay cả sổ (xoá hết, nạp dữ liệu mẫu, khôi phục) rồi chờ máy chủ trả lời. Trả về true khi máy chủ đã nhận.
 * Máy chủ từ chối thì sổ cũ được tải lại và câu báo lỗi đã hiện; mất mạng thì thay đổi còn chờ gửi. Cả hai
 * trường hợp đều trả về false, để nơi gọi chưa dọn ảnh và tệp của sổ cũ.
 */
export async function replaceBook(next: Data): Promise<boolean> {
  replaceData(next);
  const mine = cache;
  await flush();
  return !pending && cache === mine;
}

/**
 * Chờ thay đổi vừa làm lên tới máy chủ. Trả về true khi máy chủ đã nhận; false nếu máy chủ từ chối (sổ đã được
 * tải lại) hoặc đang mất mạng. Dùng trước khi dọn ảnh, tệp mà thay đổi đó vừa bỏ, để không xoá thứ sổ còn dùng.
 */
export async function whenSaved(): Promise<boolean> {
  const mine = cache;
  await flush();
  return !pending && cache === mine;
}

// Ảnh chụp của bản đang hiện, để so nhanh xem một nghiệp vụ đổi những bảng nào.
const snapshots = new WeakMap<Data, Snapshot>();
function snapshotFor(d: Data) {
  let s = snapshots.get(d);
  if (!s) snapshots.set(d, (s = snapshotOf(d)));
  return s;
}

/**
 * Chặn ngay trên màn hình những thay đổi vượt quyền (máy chủ cũng kiểm lại y như vậy):
 * ở trang chỉ được xem thì không đổi được gì; ở đâu cũng chỉ được ghi vào phần mình có quyền "Sửa".
 */
function checkPermission(before: Data, after: Data) {
  if (!user || user.role === "owner") return;
  const change = diff(snapshotFor(before), snapshotOf(after), after);
  if (!change) return;
  const section = sectionOfPath(location.pathname);
  if (section && sectionInfo(section).editable && user.permissions[section] !== "edit")
    throw new Error(`Bạn chỉ có quyền xem mục ${sectionInfo(section).label}.`);
  // Đơn bị gộp vào đơn gốc trong lần này: phiếu gắn với nó dồn về đơn gốc, không tính là sửa các bảng đó.
  const gone = new Set(change.tables.orders?.remove);
  const merged = new Map(
    before.orders.flatMap((o) =>
      gone.has(o.id) && o.splitFrom !== null && !gone.has(o.splitFrom) ? [[o.id, o.splitFrom]] : [],
    ),
  );
  const byMerge = (table: Collection) =>
    merged.size > 0 &&
    ORDER_LINKED.some(
      (t) =>
        t === table &&
        onlyMerged(t, new Map(before[t].map((r) => [r.id, r])), change.tables[t]!, merged),
    );
  const problem = forbiddenChange(user.role, user.permissions, {
    tables: (Object.keys(change.tables) as Collection[]).filter((t) => !byMerge(t)),
    settings: JSON.stringify(before.settings) !== JSON.stringify(after.settings),
    sample: before.sample !== after.sample,
    rolls: change.tables.rolls
      ? rollChanges(
          new Map(before.rolls.map((r) => [r.id, r])),
          change.tables.rolls.upsert as Data["rolls"],
          change.tables.rolls.remove.length,
          change.tables.returns?.upsert as Data["returns"] | undefined,
        )
      : [],
  });
  if (problem) throw new Error(problem);
}

/** Chạy một nghiệp vụ trên bản sao; có lỗi (kể cả không đủ quyền) thì dữ liệu giữ nguyên. */
export function mutate<T>(fn: (draft: Data) => T): T {
  if (!cache) throw new Error("Sổ chưa tải xong.");
  const draft = structuredClone(cache);
  const result = fn(draft);
  checkPermission(cache, draft);
  replaceData(draft);
  return result;
}

/** Như `mutate`, nhưng báo lỗi bằng toast. Trả về undefined nếu không ghi được. */
export function attempt<T>(fn: (draft: Data) => T): T | undefined {
  try {
    return mutate(fn);
  } catch (e) {
    toast(e instanceof Error ? e.message : "Có lỗi xảy ra.", "error");
  }
}

/** null khi dựng trên máy chủ hoặc khi chưa tải xong sổ. */
export const useMaybeData = () =>
  useSyncExternalStore(
    subscribe,
    () => cache,
    () => null,
  );

export function useData(): Data {
  const d = useMaybeData();
  if (!d) throw new Error("useData chỉ dùng được bên trong AppShell");
  return d;
}

/** Tình trạng tải sổ lần đầu, để màn hình báo lỗi khi không nối được máy chủ. */
export const useStoreStatus = () =>
  useSyncExternalStore(
    subscribe,
    () => phase,
    () => phase,
  );

/** Người đang đăng nhập; null khi chưa đọc được. */
export const useSessionUser = () =>
  useSyncExternalStore(
    subscribe,
    () => user,
    () => null,
  );

export function reloadData() {
  setPhase("loading");
  void load();
}
