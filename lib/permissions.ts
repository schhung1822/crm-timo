import type { Collection } from "./sync";
import type { Role } from "./types";

/**
 * Phân quyền theo mục: mỗi vai trò (trừ chủ xưởng, luôn toàn quyền) có một mức cho từng mục của ứng dụng.
 *   - "none": không thấy mục trong menu, mở trang thì báo không có quyền
 *   - "view": xem được, không thêm/sửa/xoá được gì ở trang đó
 *   - "edit": làm được các việc của mục đó
 *
 * Dùng chung cho trình duyệt và máy chủ. Máy chủ kiểm tra lại mỗi lần lưu: phần sổ bị thay đổi phải nằm
 * trong các bảng mà vai trò được ghi (xem WRITES), nên sửa giao diện hay gọi thẳng API cũng không vượt quyền.
 */

export type Level = "none" | "view" | "edit";
export const LEVELS: Level[] = ["none", "view", "edit"];
export const LEVEL_LABEL: Record<Level, string> = {
  none: "Không",
  view: "Xem",
  edit: "Sửa",
};

export type Section =
  | "today"
  | "orders"
  | "stock"
  | "export"
  | "import"
  | "debt"
  | "leads"
  | "customers"
  | "suppliers"
  | "colors"
  | "docs"
  | "reports"
  | "settings";

type SectionInfo = {
  key: Section;
  label: string;
  href: string;
  /** Mô tả ngắn cho trang cài đặt quyền */
  hint: string;
  /** Mục chỉ để xem (không có thao tác ghi riêng) thì không có mức "Sửa" */
  editable: boolean;
};

export const SECTIONS: SectionInfo[] = [
  {
    key: "today",
    label: "Tổng quan",
    href: "/",
    hint: "Số liệu chính và việc cần làm trong ngày.",
    editable: false,
  },
  {
    key: "orders",
    label: "Đặt hàng",
    href: "/dat-hang",
    hint: "Lên đơn, chuyển bước, nhận hàng về kho, thu cọc, ảnh xác minh, nhãn.",
    editable: true,
  },
  {
    key: "stock",
    label: "Tồn kho",
    href: "/ton-kho",
    hint: "Sửa ký, lô, xoá cây, ảnh mã hàng.",
    editable: true,
  },
  {
    key: "export",
    label: "Xuất kho",
    href: "/xuat-kho",
    hint: "Lập phiếu xuất (kể cả xuất theo đơn), thêm khách mới ngay lúc xuất.",
    editable: true,
  },
  {
    key: "import",
    label: "Nhập kho",
    href: "/nhap-kho",
    hint: "Nhập cây mới vào kho.",
    editable: true,
  },
  {
    key: "debt",
    label: "Công nợ",
    href: "/cong-no",
    hint: "Thu tiền khách, nhận trả hàng. Hai phần Nhà cung cấp và Vận chuyển trong trang này theo quyền của mục Nhà cung cấp.",
    editable: true,
  },
  {
    key: "leads",
    label: "Lead",
    href: "/lead",
    hint: "Lead quét từ hội nhóm Facebook: nhận lead, ghi trạng thái và ghi chú. Hội nhóm theo dõi và lịch quét luôn chỉ chủ xưởng.",
    editable: true,
  },
  {
    key: "customers",
    label: "Khách hàng",
    href: "/khach-hang",
    hint: "Thêm, sửa, xoá khách.",
    editable: true,
  },
  {
    key: "suppliers",
    label: "Nhà cung cấp",
    href: "/nha-cung-cap",
    hint: "Thêm, sửa nhà cung cấp và đơn vị vận chuyển; chốt giá nhập, cước vận chuyển của đơn; trả tiền vải và trả cước. Chỉ chủ xưởng và kế toán vào được.",
    editable: true,
  },
  {
    // Khoá vẫn là "colors" như lúc mục này còn là trang Màu sắc, để quyền đã lưu không mất.
    key: "colors",
    label: "Bảng thông tin vải",
    href: "/tai-lieu/bang-vai",
    hint: "Nằm trong mục Tài liệu. Thêm, sửa thông tin và bảng màu của từng vải; thêm, sửa, gộp, xoá màu trong danh sách màu dùng chung.",
    editable: true,
  },
  {
    key: "docs",
    label: "Tài liệu",
    href: "/tai-lieu",
    hint: "Xem tài liệu được chia sẻ, tự soạn và tải lên tài liệu của mình. Quyền xem, sửa đặt riêng trên từng tài liệu; chủ xưởng luôn toàn quyền với mọi tài liệu.",
    editable: false,
  },
  {
    key: "reports",
    label: "Báo cáo",
    href: "/bao-cao",
    hint: "Doanh thu, biểu đồ. Phần lãi và giá nhập chỉ chủ xưởng và kế toán thấy.",
    editable: false,
  },
  {
    key: "settings",
    label: "Cài đặt",
    href: "/cai-dat",
    hint: "Thông tin cơ sở in trên phiếu, mức báo sắp hết, trừ lõi. Sao lưu/khôi phục luôn chỉ chủ xưởng.",
    editable: true,
  },
];

export const SECTION_KEYS = SECTIONS.map((s) => s.key);
const INFO = Object.fromEntries(SECTIONS.map((s) => [s.key, s])) as Record<Section, SectionInfo>;
export const sectionInfo = (s: Section) => INFO[s];

export type Permissions = Record<Section, Level>;
/** Các vai trò cài được quyền; chủ xưởng luôn toàn quyền. */
export type ManagedRole = Exclude<Role, "owner">;
export const MANAGED_ROLES: ManagedRole[] = ["accountant", "warehouse", "sales"];

const all = (level: Level) =>
  Object.fromEntries(SECTION_KEYS.map((k) => [k, level])) as Permissions;
export const FULL: Permissions = all("edit");

/** Mặc định khi chủ xưởng chưa chỉnh gì. */
export const DEFAULTS: Record<ManagedRole, Permissions> = {
  accountant: {
    today: "view",
    orders: "view",
    stock: "view",
    export: "view",
    import: "view",
    debt: "edit",
    leads: "none",
    customers: "edit",
    suppliers: "edit",
    colors: "view",
    docs: "view",
    reports: "view",
    settings: "view",
  },
  warehouse: {
    today: "view",
    orders: "view",
    stock: "edit",
    export: "edit",
    import: "edit",
    debt: "none",
    leads: "none",
    customers: "view",
    suppliers: "none",
    colors: "edit",
    docs: "view",
    reports: "none",
    settings: "view",
  },
  sales: {
    today: "view",
    orders: "edit",
    stock: "view",
    export: "edit",
    import: "none",
    debt: "view",
    leads: "edit",
    customers: "edit",
    suppliers: "none",
    colors: "view",
    docs: "view",
    reports: "view",
    settings: "view",
  },
};

const isLevel = (x: unknown): x is Level => LEVELS.includes(x as Level);

/** Mức hợp lệ cho mục: mục chỉ để xem thì "edit" hạ thành "view". */
const clamp = (s: Section, level: Level): Level =>
  level === "edit" && !INFO[s].editable ? "view" : level;

/**
 * Mục mà vai trò không bao giờ được vào, dù chủ xưởng cài gì: trang Nhà cung cấp toàn tiền vải và cước, chỉ dành cho
 * người được xem giá nhập (xem `seesCost`).
 */
export const lockedSection = (role: Role, s: Section) => s === "suppliers" && !seesCost(role);

/** Ghép quyền đã lưu (có thể thiếu mục, có giá trị lạ) với mặc định của vai trò. */
export function permissionsFor(role: Role, saved?: Record<string, unknown> | null): Permissions {
  if (role === "owner") return FULL;
  const base = DEFAULTS[role];
  const out = {} as Permissions;
  for (const k of SECTION_KEYS) {
    const v = saved?.[k];
    out[k] = lockedSection(role, k) ? "none" : clamp(k, isLevel(v) ? v : base[k]);
  }
  return out;
}

/** Mục ứng với đường dẫn trang; null với trang không thuộc mục nào (Tài khoản, đăng nhập…). */
export function sectionOfPath(pathname: string): Section | null {
  if (pathname === "/") return "today";
  // Mục nằm trong mục khác (Bảng thông tin vải trong Tài liệu) thì đường dẫn dài hơn thắng.
  const hit = SECTIONS.filter(
    (s) => s.href !== "/" && (pathname === s.href || pathname.startsWith(`${s.href}/`)),
  ).sort((a, b) => b.href.length - a.href.length)[0];
  return hit?.key ?? null;
}

/** Trang đầu tiên vai trò được xem, để đưa về khi trang chủ bị ẩn. */
export function firstAllowedHref(p: Permissions): string | null {
  return SECTIONS.find((s) => p[s.key] !== "none")?.href ?? null;
}

/**
 * Giá nhập, cước vận chuyển và lãi chỉ quản lý (chủ xưởng) và kế toán được xem, ở mọi nơi: đơn hàng, cây vải, Bảng
 * thông tin vải, báo cáo. Theo vai trò chứ không theo mức quyền của mục: nhân viên bán hàng sửa được đơn, thủ kho sửa
 * được bảng vải nhưng vẫn không thấy. Máy chủ không gửi các số này cho vai trò khác (xem lib/costs.ts), nên ẩn ở giao
 * diện không phải lớp chắn duy nhất.
 */
export const seesCost = (role: Role) => role === "owner" || role === "accountant";

// ---------------------------------------------------------------------------
// Quyền ghi theo bảng
// ---------------------------------------------------------------------------

/**
 * Các bảng mà việc của từng mục được ghi vào. Ví dụ nhận hàng về ở Đặt hàng tạo cây mới trong kho,
 * nên "Sửa Đặt hàng" được ghi rolls, products, imports. Tài liệu (docs) không có ở đây: ai vào được mục Tài liệu
 * cũng ghi được bảng này, còn được đụng tới tài liệu nào thì kiểm theo quyền của từng tài liệu (lib/docs.ts).
 */
export const WRITES: Partial<Record<Section, Collection[]>> = {
  orders: [
    "orders",
    "labels",
    "customers",
    "suppliers",
    "receipts",
    "rolls",
    "products",
    "imports",
  ],
  stock: ["products", "rolls"],
  export: ["slips", "rolls", "orders", "customers"],
  import: ["imports", "rolls", "products"],
  debt: ["receipts", "returns", "rolls"],
  customers: ["customers", "orders"],
  // Chốt giá nhập, cước vận chuyển, tỷ giá và nhà cung cấp là ghi vào đơn hàng. Đơn vị vận chuyển nằm chung bảng
  // suppliers, phiếu trả cước nằm chung bảng payments.
  suppliers: ["suppliers", "payments", "orders"],
  // Đổi tên màu thì đổi theo ở mọi nơi đang dùng tên đó; đổi mã vải thì các dòng đơn ghi mã đó đổi theo.
  colors: ["palette", "products", "rolls", "slips", "returns", "orders"],
  // Danh sách kho và chi nhánh khai báo ở Cài đặt.
  settings: ["branches", "warehouses"],
};

/** Mục "chủ" của mỗi bảng, để câu báo lỗi nói rõ cần quyền gì. */
const HOME: Record<Collection, Section> = {
  orders: "orders",
  labels: "orders",
  palette: "colors",
  customers: "customers",
  suppliers: "suppliers",
  receipts: "debt",
  returns: "debt",
  payments: "suppliers",
  rolls: "stock",
  products: "stock",
  imports: "import",
  slips: "export",
  docs: "docs",
  branches: "settings",
  warehouses: "settings",
};

/**
 * Bảng cây vải bị năm mục cùng ghi, nên kiểm thêm theo kiểu thay đổi trên từng cây:
 * thêm cây mới, xoá cây, sửa ký/lô (cân lại), gắn hoặc gỡ phiếu xuất, giữ hoặc nhả cho đơn, chuyển kho,
 * đổi trường khác.
 */
export type RollChange = "add" | "remove" | "weigh" | "ship" | "hold" | "move" | "other";

/** Mục nào được làm kiểu thay đổi cây nào (đối chiếu với các nghiệp vụ trong lib/actions.ts, lib/orders.ts). */
export const ROLL_WRITES: Record<RollChange, Section[]> = {
  add: ["import", "orders"], // nhập kho; nhận hàng về cho đơn
  remove: ["stock"], // xoá cây nhập nhầm
  weigh: ["stock"], // cân lại, sửa mẻ nhuộm
  ship: ["export", "debt"], // xuất cho khách; khách trả cây về kho
  hold: ["orders", "export"], // giữ cây cho đơn, nhả khi đơn xong
  move: ["stock"], // chuyển cây sang kho khác
  other: ["stock", "colors"], // đổi tên màu thì cây mang màu đó đổi theo
};

const ROLL_LABEL: Record<RollChange, string> = {
  add: "thêm cây vào kho",
  remove: "xoá cây",
  weigh: "sửa số ký, mẻ nhuộm",
  ship: "xuất hoặc nhận trả cây",
  hold: "giữ cây cho đơn",
  move: "chuyển cây sang kho khác",
  other: "sửa thông tin cây",
};

type RollLike = {
  id: number;
  kg: number;
  lot: string;
  slipId: number | null;
  orderId: number | null;
};

/**
 * Các kiểu thay đổi cây giữa bản cũ (`before`, theo mã) và các cây gửi lên. `returns` là các phiếu trả hàng ghi cùng
 * lúc: nhận trả một cây còn làm cây đó hết thuộc đơn, có khi sang kho khác, và phần cắt lẻ về kho thành cây mới; các
 * việc đó đều tính là nhận trả ("ship"), để người ghi công nợ không cần thêm quyền ở Đặt hàng hay Tồn kho.
 */
export function rollChanges(
  before: Map<number, RollLike>,
  upsert: RollLike[],
  removed: number,
  returns: { items?: { rollId?: number | null }[] }[] = [],
): RollChange[] {
  const out = new Set<RollChange>();
  const back = new Set(returns.flatMap((r) => (r.items ?? []).map((i) => i.rollId)));
  if (removed) out.add("remove");
  for (const r of upsert) {
    const old = before.get(r.id) as Record<string, unknown> | undefined;
    const returned = back.has(r.id) && r.slipId === null && r.orderId === null;
    if (!old) {
      out.add(returned ? "ship" : "add");
      continue;
    }
    const received = returned && old.slipId != null;
    for (const [k, v] of Object.entries(r)) {
      if (received && (k === "orderId" || k === "warehouseId")) continue;
      if (k === "id" || JSON.stringify(v ?? null) === JSON.stringify(old[k] ?? null)) continue;
      out.add(
        k === "kg" || k === "lot"
          ? "weigh"
          : k === "slipId"
            ? "ship"
            : k === "orderId"
              ? "hold"
              : k === "warehouseId"
                ? "move"
                : "other",
      );
    }
  }
  return [...out];
}

/** Các bảng có dòng gắn với đơn, phải dồn về đơn gốc khi các đơn tách tự gộp lại. */
export const ORDER_LINKED = ["slips", "payments", "receipts"] as const;
export type OrderLinked = (typeof ORDER_LINKED)[number];
type LinkedRow = { id: number; orderId?: number | null; amount?: number };

/** Dạng chuỗi không phụ thuộc thứ tự khoá, để so một dòng trong sổ với dòng máy khách gửi lên. */
const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join()}]`
    : v && typeof v === "object"
      ? `{${Object.entries(v)
          .filter(([, x]) => x != null)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([k, x]) => `${k}:${canon(x)}`)
          .join()}}`
      : JSON.stringify(v ?? null);

/**
 * Thay đổi ở một bảng có phải chỉ do các đơn tách tự gộp lại (xem `rejoin` trong lib/orders.ts) hay không: mọi dòng
 * chỉ đổi từ đơn tách sang đơn gốc, còn phiếu thu cọc thì dồn làm một mà tổng tiền không đổi. Người chuyển bước đơn
 * không cần có quyền ở các bảng đó mới gộp được. `before` là các dòng đang có trong sổ, `merged` là đơn bị gộp (đã
 * xoá) → đơn gốc.
 */
export function onlyMerged(
  table: OrderLinked,
  before: Map<number, LinkedRow>,
  change: { upsert: LinkedRow[]; remove: number[] },
  merged: Map<number, number>,
): boolean {
  const roots = new Set(merged.values());
  const sums = table === "receipts";
  const rootOf = (r: LinkedRow | undefined) => {
    const to = r?.orderId == null ? undefined : (merged.get(r.orderId) ?? r.orderId);
    return to !== undefined && roots.has(to) ? to : undefined;
  };
  // Số tiền mỗi đơn gốc bị lệch đi sau thay đổi; gộp đúng thì bằng 0.
  const drift = new Map<number, number>();
  const add = (root: number, n: number) => drift.set(root, (drift.get(root) ?? 0) + n);
  for (const id of change.remove) {
    const old = before.get(id);
    const root = rootOf(old);
    if (!sums || root === undefined || !merged.has(old!.orderId!)) return false;
    add(root, old!.amount ?? 0);
  }
  for (const r of change.upsert) {
    const old = before.get(r.id);
    const root = rootOf(old);
    if (root === undefined || r.orderId !== root) return false;
    const rest = (x: LinkedRow) => canon({ ...x, orderId: null, ...(sums && { amount: null }) });
    if (rest(old!) !== rest(r)) return false;
    if (sums) add(root, (old!.amount ?? 0) - Number(r.amount));
  }
  return [...drift.values()].every((n) => Math.abs(n) < 0.5);
}

export type ChangeSummary = {
  /** Các bảng có dòng thêm, sửa hoặc xoá */
  tables: Collection[];
  settings: boolean;
  /** Cờ "đang dùng dữ liệu mẫu" đổi (chỉ có khi nạp/xoá sổ ở Cài đặt) */
  sample: boolean;
  /** Kiểu thay đổi trên bảng cây vải (xem `rollChanges`) */
  rolls?: RollChange[];
};

/** Câu báo lỗi nếu vai trò không được ghi thay đổi này, hoặc null nếu được. */
export function forbiddenChange(role: Role, p: Permissions, change: ChangeSummary): string | null {
  if (role === "owner") return null;
  if (change.sample) return "Chỉ chủ xưởng được nạp, khôi phục hoặc xoá sổ.";
  if (change.tables.includes("docs") && p.docs === "none")
    return `Tài khoản của bạn chưa được vào mục ${INFO.docs.label}.`;
  // Được đụng tới tài liệu nào thì kiểm riêng theo quyền của từng tài liệu.
  const allowed = new Set<Collection>(["docs"]);
  for (const s of SECTION_KEYS)
    if (p[s] === "edit") for (const c of WRITES[s] ?? []) allowed.add(c);
  const missing = new Set<string>();
  for (const t of change.tables) if (!allowed.has(t)) missing.add(INFO[HOME[t]].label);
  if (change.settings && p.settings !== "edit") missing.add(INFO.settings.label);
  if (missing.size)
    return `Tài khoản của bạn chưa được cấp quyền Sửa ở mục: ${[...missing].join(", ")}.`;
  for (const kind of change.rolls ?? [])
    if (!ROLL_WRITES[kind].some((s) => p[s] === "edit"))
      return `Tài khoản của bạn chưa được ${ROLL_LABEL[kind]} (cần quyền Sửa ở mục ${ROLL_WRITES[
        kind
      ]
        .map((s) => INFO[s].label)
        .join(" hoặc ")}).`;
  return null;
}
