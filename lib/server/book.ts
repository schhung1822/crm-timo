/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PoolClient } from "pg";
import { COLLECTIONS, type Change, type Commit } from "../sync";
import { canRead, type Reader } from "../docs";
import { hideCosts, restoreCosts, type SavedCosts } from "../costs";
import { onlyMerged, ORDER_LINKED, seesCost } from "../permissions";
import type { Data, Doc, Order, Settings } from "../types";
import { HttpError, pool, q, transaction } from "./db";

/**
 * Đọc và ghi toàn bộ sổ (`Data`) vào các bảng Postgres. Mỗi bảng được mô tả đúng một lần ở `TABLES`;
 * cả đọc lẫn ghi đều sinh SQL từ bản mô tả đó.
 */

type Row = Record<string, any>;
type Col = { c: string; t: string; k: string };

const INT = "integer";
const DBL = "double precision";
const TXT = "text";
const DATE = "date";
const TS = "timestamptz";
const BOOL = "boolean";
const TXTS = "text[]";
const INTS = "integer[]";

const camel = (s: string) => s.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
const col = (c: string, t: string): Col => ({ c, t, k: camel(c) });

type Child = {
  table: string;
  /** Cột trỏ về dòng cha */
  fk: string;
  cols: Col[];
  /** Thứ tự đọc, sau cột `fk` */
  order: string[];
  /** Trải phần tử cha thành các dòng con, khoá theo tên thuộc tính JS */
  rows: (e: Row) => Row[];
  /** Dựng lại phần con trong phần tử cha từ các dòng đã sắp thứ tự */
  fill: (e: Row, rows: Row[]) => void;
};

type Table = { key: string; table: string; cols: Col[]; children: Child[] };

const withoutPosition = (r: Row): Row =>
  Object.fromEntries(Object.entries(r).filter(([k]) => k !== "position"));

/** Mảng con đơn giản: mỗi phần tử một dòng, giữ thứ tự bằng cột `position`. */
function list(table: string, fk: string, prop: string, cols: Col[]): Child {
  return {
    table,
    fk,
    cols: [col("position", INT), ...cols],
    order: ["position"],
    rows: (e) => e[prop].map((x: Row, i: number) => ({ ...x, position: i })),
    fill: (e, rows) => {
      e[prop] = rows.map(withoutPosition);
    },
  };
}

const TABLES: Table[] = [
  {
    key: "customers",
    table: "customers",
    cols: [
      col("id", INT),
      col("name", TXT),
      col("phone", TXT),
      col("address", TXT),
      col("note", TXT),
      col("opening", DBL),
    ],
    children: [],
  },
  {
    key: "suppliers",
    table: "suppliers",
    cols: [col("id", INT), col("name", TXT), col("phone", TXT), col("note", TXT), col("kind", TXT)],
    children: [],
  },
  {
    key: "labels",
    table: "labels",
    cols: [col("id", INT), col("name", TXT), col("hex", TXT)],
    children: [],
  },
  {
    key: "branches",
    table: "branches",
    cols: [col("id", INT), col("name", TXT)],
    children: [],
  },
  {
    key: "warehouses",
    table: "warehouses",
    cols: [col("id", INT), col("name", TXT), col("branch_id", INT)],
    children: [],
  },
  {
    key: "palette",
    table: "palette_colors",
    cols: [col("id", INT), col("code", INT), col("name", TXT), col("hex", TXT)],
    children: [],
  },
  {
    key: "products",
    table: "products",
    cols: [
      col("id", INT),
      col("code", TXT),
      col("fabric", TXT),
      col("width", TXT),
      col("composition", TXT),
      col("weight", TXT),
      col("price", DBL),
      col("per", TXT),
      col("cost_cny", DBL),
      col("supplier_id", INT),
      col("note", TXT),
      col("photos", TXTS),
    ],
    children: [
      list("product_colors", "product_id", "colors", [
        col("name", TXT),
        col("hex", TXT),
        col("code", TXT),
      ]),
      list("product_prices", "product_id", "prices", [
        col("at", TS),
        col("price", DBL),
        col("per", TXT),
        col("author", TXT),
      ]),
    ],
  },
  {
    key: "rolls",
    table: "rolls",
    cols: [
      col("id", INT),
      col("product_id", INT),
      col("color", TXT),
      col("kg", DBL),
      col("lot", TXT),
      col("date", DATE),
      col("slip_id", INT),
      col("order_id", INT),
      col("cost", DBL),
      col("warehouse_id", INT),
    ],
    children: [],
  },
  {
    key: "slips",
    table: "slips",
    cols: [
      col("id", INT),
      col("no", TXT),
      col("customer_id", INT),
      col("date", DATE),
      col("total", DBL),
      col("order_id", INT),
      col("warehouse_id", INT),
    ],
    children: [
      {
        ...list("slip_lines", "slip_id", "lines", [
          col("product_id", INT),
          col("label", TXT),
          col("color", TXT),
          col("price", DBL),
          col("core", DBL),
        ]),
        fill: (e, rows) => {
          e.lines = rows.map((r) => ({ ...withoutPosition(r), rolls: [] }));
        },
      },
      {
        table: "slip_line_rolls",
        fk: "slip_id",
        cols: [col("line", INT), col("position", INT), col("roll_id", INT), col("kg", DBL)],
        order: ["line", "position"],
        rows: (e) =>
          e.lines.flatMap((l: Row, line: number) =>
            l.rolls.map((r: Row, position: number) => ({ line, position, rollId: r.rollId, kg: r.kg })),
          ),
        fill: (e, rows) => {
          for (const r of rows) e.lines[r.line].rolls.push({ rollId: r.rollId, kg: r.kg });
        },
      },
    ],
  },
  {
    key: "receipts",
    table: "receipts",
    cols: [
      col("id", INT),
      col("no", TXT),
      col("customer_id", INT),
      col("date", DATE),
      col("amount", DBL),
      col("method", TXT),
      col("note", TXT),
      col("order_id", INT),
    ],
    children: [],
  },
  {
    key: "returns",
    table: "customer_returns",
    cols: [
      col("id", INT),
      col("no", TXT),
      col("customer_id", INT),
      col("date", DATE),
      col("slip_id", INT),
      col("amount", DBL),
      col("restocked", BOOL),
      col("reason", TXT),
      col("warehouse_id", INT),
      col("note", TXT),
    ],
    children: [
      list("return_items", "return_id", "items", [
        col("line", INT),
        col("roll", INT),
        col("label", TXT),
        col("color", TXT),
        col("kg", DBL),
        col("price", DBL),
        col("roll_id", INT),
      ]),
    ],
  },
  {
    key: "imports",
    table: "imports",
    cols: [
      col("id", INT),
      col("no", TXT),
      col("product_id", INT),
      col("date", DATE),
      col("rolls", INT),
      col("kg", DBL),
      col("note", TXT),
      col("warehouse_id", INT),
    ],
    children: [],
  },
  {
    key: "orders",
    table: "orders",
    cols: [
      col("id", INT),
      col("no", TXT),
      col("customer", TXT),
      col("customer_id", INT),
      col("supplier_id", INT),
      col("payer", TXT),
      col("date", DATE),
      col("stage", TXT),
      col("deposit", DBL),
      col("note", TXT),
      col("photos", TXTS),
      col("staff_id", INT),
      col("fx_rate", DBL),
      col("fx_final", BOOL),
      col("other_cost", DBL),
      col("branch_id", INT),
      col("carrier_id", INT),
      col("split_from", INT),
    ],
    children: [
      list("order_lines", "order_id", "lines", [
        col("product", TXT),
        col("color", TXT),
        col("qty", DBL),
        col("unit", TXT),
        col("price", DBL),
        col("cost", DBL),
        col("cost_cny", DBL),
        col("per", TXT),
        col("actual", DBL),
        col("ship_cny", DBL),
      ]),
      {
        table: "order_labels",
        fk: "order_id",
        cols: [col("position", INT), col("label_id", INT)],
        order: ["position"],
        rows: (e) => e.labels.map((labelId: number, position: number) => ({ position, labelId })),
        fill: (e, rows) => {
          e.labels = rows.map((r) => r.labelId);
        },
      },
      {
        table: "order_log",
        fk: "order_id",
        cols: [
          col("position", INT),
          col("at", TS),
          col("stage", TXT),
          col("text", TXT),
          col("proof", TXT),
          col("photos", TXTS),
          col("author_id", INT),
          col("mentions", INTS),
        ],
        order: ["position"],
        rows: (e) => e.log.map((x: Row, position: number) => ({ ...x, position })),
        // Các trường không có thì bỏ hẳn, đúng như ứng dụng ghi.
        fill: (e, rows) => {
          e.log = rows.map(({ at, stage, text, proof, photos, authorId, mentions }) => ({
            at,
            ...(stage != null && { stage }),
            ...(text != null && { text }),
            ...(proof != null && { proof }),
            ...(photos != null && { photos }),
            ...(authorId != null && { authorId }),
            ...(mentions?.length && { mentions }),
          }));
        },
      },
    ],
  },
  {
    key: "payments",
    table: "payments",
    cols: [
      col("id", INT),
      col("no", TXT),
      col("supplier_id", INT),
      col("order_id", INT),
      col("date", DATE),
      col("amount", DBL),
      col("source", TXT),
      col("method", TXT),
      col("note", TXT),
    ],
    children: [],
  },
  {
    key: "docs",
    table: "docs",
    cols: [
      col("id", INT),
      col("kind", TXT),
      col("name", TXT),
      col("note", TXT),
      col("body", TXT),
      col("file_name", TXT),
      col("type", TXT),
      col("size", INT),
      col("file_id", TXT),
      col("shared", BOOL),
      col("roles", TXTS),
      col("author_id", INT),
      col("viewers", INTS),
      col("edit_roles", TXTS),
      col("editors", INTS),
      col("date", DATE),
    ],
    children: [],
  },
];

// ---------------------------------------------------------------------------
// SQL sinh từ bản mô tả
// ---------------------------------------------------------------------------

/** Cột ngày và giờ đọc ra đúng dạng chuỗi mà ứng dụng dùng: "2026-12-18" và ISO có mili giây. */
function pick(c: Col) {
  const name = q(c.c);
  const expr =
    c.t === DATE
      ? `${name}::text`
      : c.t === TS
        ? `to_char(${name} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
        : name;
  return `${expr} AS ${q(c.k)}`;
}

const names = (cols: Col[]) => cols.map((c) => q(c.c)).join(", ");
const recordset = (cols: Col[]) => cols.map((c) => `${q(c.c)} ${c.t}`).join(", ");
const toRow = (cols: Col[], e: Row): Row => Object.fromEntries(cols.map((c) => [c.c, e[c.k]]));

/** Nhận một mảng JSON làm tham số $1 và chèn từng phần tử thành một dòng. */
const insertSql = (table: string, cols: Col[]) =>
  `INSERT INTO ${q(table)} (${names(cols)}) SELECT ${names(cols)} FROM jsonb_to_recordset($1::jsonb) AS x(${recordset(cols)})`;

const upsertSql = (table: string, cols: Col[]) =>
  `${insertSql(table, cols)} ON CONFLICT (id) DO UPDATE SET ${cols
    .filter((c) => c.c !== "id")
    .map((c) => `${q(c.c)} = EXCLUDED.${q(c.c)}`)
    .join(", ")}`;

// ---------------------------------------------------------------------------
// Cột có thể chưa có
// ---------------------------------------------------------------------------

/**
 * Cột thêm ở migration về sau mà máy chủ bản mới vẫn phải chạy được khi cơ sở dữ liệu chưa kịp migrate:
 * code lên máy chủ ngay khi đẩy, còn `npm run db:migrate` thì người quản trị tự chạy. Thiếu cột nào thì
 * đọc và ghi bỏ qua cột đó, thay vì cả sổ không mở được.
 */
const OPTIONAL: Record<string, string[]> = {
  order_log: ["author_id", "mentions"],
  products: ["supplier_id"],
  product_colors: ["code"],
  docs: ["author_id", "viewers", "edit_roles", "editors"],
  // Kho và chi nhánh (migration 0019)
  rolls: ["warehouse_id"],
  slips: ["warehouse_id"],
  imports: ["warehouse_id"],
  // Chi nhánh (0019), đơn vị vận chuyển (0020) và đơn gốc của đơn tách (0021)
  orders: ["branch_id", "carrier_id", "split_from"],
  // Cước vận chuyển theo mã vải và công nợ vận chuyển (migration 0020)
  suppliers: ["kind"],
  order_lines: ["ship_cny"],
  // Lý do trả hàng, kho nhận lại và cây nhận lại từng món (migration 0023)
  customer_returns: ["reason", "warehouse_id"],
  return_items: ["roll_id"],
};
/**
 * Bảng thêm ở migration về sau (kho và chi nhánh, migration 0019). Chưa có bảng thì danh sách đó đọc ra rỗng,
 * ứng dụng chạy như chỉ có một kho, một chi nhánh; còn ghi vào thì báo cần chạy migration. Trong tập "thiếu",
 * bảng chưa có được ghi là "bảng.*".
 */
const OPTIONAL_TABLES = ["branches", "warehouses"];
const RECHECK_MS = 60_000;
let missing: { at: number; cols: Set<string> } | null = null;

const noTable = (table: string) => `${table}.*`;

/** Những cột trong `OPTIONAL` mà cơ sở dữ liệu chưa có, dạng "bảng.cột"; bảng chưa có thì là "bảng.*". */
async function missingCols(db: PoolClient): Promise<Set<string>> {
  // Đã đủ cột thì không hỏi lại. Còn thiếu thì mỗi phút hỏi lại một lần, để nhận ra lúc vừa migrate xong.
  if (missing && (!missing.cols.size || Date.now() - missing.at < RECHECK_MS)) return missing.cols;
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
    [[...Object.keys(OPTIONAL), ...OPTIONAL_TABLES]],
  );
  const have = new Set(rows.map((r: Row) => `${r.table_name}.${r.column_name}`));
  const tables = new Set(rows.map((r: Row) => r.table_name as string));
  const cols = new Set([
    ...Object.entries(OPTIONAL)
      .flatMap(([table, list]) => list.map((c) => `${table}.${c}`))
      .filter((key) => !have.has(key)),
    ...OPTIONAL_TABLES.filter((t) => !tables.has(t)).map(noTable),
  ]);
  missing = { at: Date.now(), cols };
  return cols;
}

/**
 * Cơ sở dữ liệu đã có các cột phân quyền theo từng tài liệu (migration 0017) hay chưa. Chưa có thì người tạo
 * không được ghi lại, nên nhân viên chưa tạo và sửa được tài liệu (xem lib/server/docs.ts).
 */
export async function docAccessReady(): Promise<boolean> {
  if (missing && !missing.cols.size) return true;
  const db = await pool().connect();
  try {
    return !(await missingCols(db)).has("docs.author_id");
  } finally {
    db.release();
  }
}

/** Các cột của `table` mà cơ sở dữ liệu đang có. */
const live = (table: string, cols: Col[], gone: Set<string>) =>
  gone.size ? cols.filter((c) => !gone.has(`${table}.${c.c}`)) : cols;

// ---------------------------------------------------------------------------
// Đọc
// ---------------------------------------------------------------------------

/** Đọc một bảng cùng các phần con; `ids` thì chỉ đọc những dòng có mã đó. */
async function readTable(db: PoolClient, t: Table, ids?: number[]): Promise<Row[]> {
  const gone = await missingCols(db);
  if (gone.has(noTable(t.table))) return [];
  const cols = live(t.table, t.cols, gone);
  const roots: Row[] = (
    await db.query(
      `SELECT ${cols.map(pick).join(", ")} FROM ${q(t.table)}${ids ? " WHERE id = ANY($1::int[])" : ""} ORDER BY id`,
      ids && [ids],
    )
  ).rows;
  // Cột chưa có trong cơ sở dữ liệu thì trường đó là null, để máy khách luôn nhận đủ trường.
  for (const c of t.cols) if (!cols.includes(c)) for (const e of roots) e[c.k] = null;
  for (const ch of t.children) {
    const { rows } = await db.query(
      `SELECT ${q(ch.fk)} AS "__parent", ${live(ch.table, ch.cols, gone).map(pick).join(", ")} FROM ${q(ch.table)}${ids ? ` WHERE ${q(ch.fk)} = ANY($1::int[])` : ""} ORDER BY ${[ch.fk, ...ch.order].map(q).join(", ")}`,
      ids && [ids],
    );
    const groups = new Map<number, Row[]>();
    for (const { __parent, ...rest } of rows) {
      const group = groups.get(__parent);
      if (group) group.push(rest);
      else groups.set(__parent, [rest]);
    }
    for (const e of roots) ch.fill(e, groups.get(e.id) ?? []);
  }
  return roots;
}

const SEQ = ["id", "slip", "receipt", "ret", "import", "order", "payment"] as const;

/** Cột của bảng settings và tên trường tương ứng trong sổ. */
const SETTING_COLS: [column: string, key: keyof Settings][] = [
  ["shop_name", "shopName"],
  ["phone", "phone"],
  ["address", "address"],
  ["low_rolls", "lowRolls"],
  ["core", "core"],
  ["fx_rate", "fxRate"],
  ["slip_note", "slipNote"],
  ["tagline", "tagline"],
  ["address2", "address2"],
  ["phone2", "phone2"],
  ["logo", "logo"],
  ["bank_bin", "bankBin"],
  ["bank_account", "bankAccount"],
  ["bank_holder", "bankHolder"],
];
const SETTINGS_SELECT = `SELECT ${SETTING_COLS.map(([c, k]) => (c === k ? c : `${c} AS "${k}"`)).join(", ")} FROM settings`;
const SETTINGS_UPSERT = `INSERT INTO settings (${SETTING_COLS.map(([c]) => c).join(", ")})
  VALUES (${SETTING_COLS.map((_, i) => `$${i + 1}`).join(", ")})
  ON CONFLICT (id) DO UPDATE SET ${SETTING_COLS.map(([c]) => `${c} = EXCLUDED.${c}`).join(", ")}`;
/** Các trường chữ của thông tin cơ sở; còn lại là số. */
const SETTING_TEXT = SETTING_COLS.map(([, k]) => k).filter((k) => k !== "lowRolls" && k !== "core" && k !== "fxRate");

type CurrentMeta = {
  rev: number;
  sample: boolean;
  seq: Record<(typeof SEQ)[number], number>;
  settings: Record<string, unknown>;
};

/** Cờ dữ liệu mẫu, các bộ đếm và thông tin cơ sở đang lưu, để biết một lần lưu có đổi chúng không. */
export async function currentMeta(): Promise<CurrentMeta | null> {
  const state = (await pool().query("SELECT * FROM app_state")).rows[0];
  if (!state) return null;
  const settings = (
    await pool().query(
      SETTINGS_SELECT,
    )
  ).rows[0];
  return {
    rev: state.rev,
    sample: state.sample,
    seq: Object.fromEntries(SEQ.map((k) => [k, state[`seq_${k}`]])) as CurrentMeta["seq"],
    settings: settings ?? {},
  };
}

/**
 * Một lần lưu là thay cả sổ (xoá hết, nạp dữ liệu mẫu, khôi phục bản cũ) khi nó đổi cờ dữ liệu mẫu hoặc làm
 * một bộ đếm (mã dòng, số phiếu, số đơn…) lùi lại. Nghiệp vụ thường ngày chỉ làm các bộ đếm tăng lên, nên
 * không bao giờ rơi vào đây. Lần lưu như vậy phải qua bước nhập mật khẩu và chụp sổ (lib/server/backups.ts).
 */
export const replacesBook = (meta: Commit["meta"], now: Pick<CurrentMeta, "sample" | "seq">) =>
  meta.sample !== now.sample || SEQ.some((k) => meta.seq[k] < now.seq[k]);

/** Các cây đang lưu theo mã, để biết một lần lưu đổi gì trên từng cây (xem `rollChanges`). */
export async function currentRolls(ids: number[]): Promise<Map<number, Row>> {
  if (!ids.length) return new Map();
  const t = TABLES.find((x) => x.key === "rolls")!;
  const db = await pool().connect();
  try {
    const cols = live(t.table, t.cols, await missingCols(db));
    const { rows } = await db.query(
      `SELECT ${cols.map(pick).join(", ")} FROM rolls WHERE id = ANY($1::int[])`,
      [ids],
    );
    return new Map(rows.map((r: Row) => [r.id as number, r]));
  } finally {
    db.release();
  }
}

/**
 * Các đơn bị xoá trong lần lưu này vì được gộp vào đơn gốc của nhóm tách (xem `rejoin` trong lib/orders.ts): mã đơn bị
 * gộp → mã đơn gốc. Đơn gốc lấy theo sổ đang lưu, không theo thứ máy khách gửi lên.
 */
export async function mergedOrders({ tables }: Commit): Promise<Map<number, number>> {
  const { upsert = [], remove = [] } = tables.orders ?? {};
  if (!remove.length || !upsert.length) return new Map();
  const db = await pool().connect();
  try {
    if ((await missingCols(db)).has("orders.split_from")) return new Map();
    const { rows } = await db.query(
      "SELECT id, split_from FROM orders WHERE id = ANY($1::int[]) AND split_from = ANY($2::int[])",
      [remove, upsert.map((o) => o.id)],
    );
    return new Map(rows.map((r: Row) => [r.id, r.split_from]));
  } finally {
    db.release();
  }
}

/** Các bảng có thay đổi trong lần lưu này mà thay đổi đó chỉ do gộp đơn tách (xem `onlyMerged`). */
export async function mergeOnlyTables(
  { tables }: Commit,
  merged: Map<number, number>,
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!merged.size) return out;
  const db = await pool().connect();
  try {
    for (const key of ORDER_LINKED) {
      const change = tables[key];
      if (!change) continue;
      const t = TABLES.find((x) => x.key === key)!;
      const rows = await readTable(db, t, [...change.upsert.map((r) => r.id), ...change.remove]);
      const before = new Map(rows.map((r) => [r.id as number, r as { id: number }]));
      if (onlyMerged(key, before, change, merged)) out.add(key);
    }
  } finally {
    db.release();
  }
  return out;
}

/**
 * Lần lưu của người không được xem giá nhập (xem lib/costs.ts): điền lại số thật vào `commit` trước khi kiểm tra quyền
 * và ghi. Sổ đổi trong lúc này thì `commitBook` từ chối vì sai phiên bản, nên số lấy ra luôn khớp với sổ được ghi.
 */
export async function restoreHidden({ tables }: Commit): Promise<void> {
  const rows = (k: keyof Commit["tables"]) => (tables[k]?.upsert ?? []) as Row[];
  const ids = (list: unknown[]) => [...new Set(list.filter(isInt))] as number[];
  const touched = rows("orders");
  if (!touched.length && !rows("rolls").length && !rows("payments").length) return;
  const db = await pool().connect();
  try {
    const gone = await missingCols(db);
    const read = async <K extends keyof SavedCosts>(key: K, wanted: number[]) =>
      (wanted.length
        ? await readTable(db, TABLES.find((t) => t.key === key)!, wanted)
        : []) as unknown as SavedCosts[K];
    // Đơn tách lấy giá của đơn cùng nhóm, nên đọc cả nhóm.
    const near = ids([
      ...touched.flatMap((o) => [o.id, o.splitFrom]),
      ...(tables.orders?.remove ?? []),
      ...rows("rolls").map((r) => r.orderId),
    ]);
    const kin =
      near.length && !gone.has("orders.split_from")
        ? (await db.query("SELECT id FROM orders WHERE split_from = ANY($1::int[])", [near])).rows
        : [];
    const slips = await read("slips", ids(rows("returns").map((r) => r.slipId)));
    const sold = slips.flatMap((s) => s.lines.flatMap((l) => l.rolls.map((r) => r.rollId)));
    restoreCosts(tables, {
      orders: await read("orders", ids([...near, ...kin.map((r: Row) => r.id)])),
      rolls: await read("rolls", ids([...rows("rolls").map((r) => r.id), ...sold])),
      payments: await read("payments", ids(rows("payments").map((p) => p.id))),
      products: await read("products", ids(rows("rolls").map((r) => r.productId))),
      slips,
    });
  } finally {
    db.release();
  }
}

/** Phiên bản hiện tại của sổ; 0 nếu chưa có sổ nào. */
export async function currentRev(): Promise<number> {
  const { rows } = await pool().query("SELECT rev FROM app_state");
  return rows[0]?.rev ?? 0;
}

/**
 * Cả sổ cùng phiên bản, đọc trong một ảnh chụp nhất quán. `data` là null nếu chưa có sổ.
 * Tài liệu chỉ gồm những cái `reader` được đọc (theo vai trò và theo chính tài khoản đó): máy khách không nhận
 * được tài liệu mình không có quyền xem. `docs = false` (vai trò không được vào mục Tài liệu) thì không gửi
 * tài liệu nào.
 * `staffId` khác null (nhân viên chỉ được xem đơn của mình) thì chỉ gửi những đơn người đó phụ trách.
 */
export async function loadBook(
  reader: Reader,
  docs = true,
  staffId: number | null = null,
): Promise<{ rev: number; data: Data | null }> {
  const { role } = reader;
  return transaction(
    async (db) => {
      const state = (await db.query("SELECT * FROM app_state")).rows[0];
      if (!state) return { rev: 0, data: null };
      const settings = (
        await db.query(
          SETTINGS_SELECT,
        )
      ).rows[0];
      const data: Row = {
        version: 1,
        sample: state.sample,
        seq: Object.fromEntries(SEQ.map((k) => [k, state[`seq_${k}`]])),
        settings,
        // Vai trò theo tài khoản đang đăng nhập, không lưu trong sổ.
        role,
      };
      for (const t of TABLES) data[t.key] = await readTable(db, t);
      // Tài liệu có từ trước migration 0017 (hoặc cơ sở dữ liệu chưa có các cột đó) thì chưa cấp riêng cho ai.
      for (const doc of data.docs as Doc[]) {
        doc.authorId ??= null;
        doc.viewers ??= [];
        doc.editRoles ??= [];
        doc.editors ??= [];
      }
      data.docs = docs ? (data.docs as Doc[]).filter((doc) => canRead(doc, reader)) : [];
      if (staffId !== null) data.orders = (data.orders as Order[]).filter((o) => o.staffId === staffId);
      // Giá nhập, cước và các khoản đã chi không rời máy chủ với vai trò không được xem.
      if (!seesCost(role)) hideCosts(data as Data);
      return { rev: state.rev as number, data: data as Data };
    },
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
  );
}

/** Các bảng đủ để tính doanh số và lãi của đơn (lib/profit.ts), kèm kho và chi nhánh để chia số theo nơi. */
const SALES_TABLES = ["orders", "rolls", "slips", "returns", "products", "branches", "warehouses"];

/**
 * Phần sổ đủ để tính doanh số và lãi của mọi đơn: đơn đặt hàng, cây vải, phiếu xuất, hàng trả, mã vải và thông tin cơ sở.
 * Không lọc theo người xem, nên nơi gọi chỉ được trả về số đã cộng gộp, không trả đơn nào.
 */
export async function loadSalesBook(): Promise<Data | null> {
  return transaction(
    async (db) => {
      if (!(await db.query("SELECT 1 FROM app_state")).rowCount) return null;
      const data: Row = { settings: (await db.query(SETTINGS_SELECT)).rows[0] };
      for (const t of TABLES)
        if (SALES_TABLES.includes(t.key)) data[t.key] = await readTable(db, t);
      return data as Data;
    },
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
  );
}

// ---------------------------------------------------------------------------
// Ghi
// ---------------------------------------------------------------------------

const isObject = (x: unknown): x is Row => !!x && typeof x === "object" && !Array.isArray(x);
const isInt = (x: unknown) => Number.isInteger(x);

/** Kiểm tra hình dạng yêu cầu lưu; nội dung từng dòng do các ràng buộc của DB giữ. */
export function parseCommit(x: unknown): Commit {
  const bad = (what: string) => new HttpError(400, `Yêu cầu lưu không hợp lệ: ${what}.`);
  if (!isObject(x) || !isInt(x.base) || x.base < 0) throw bad("thiếu phiên bản");
  const { meta, tables = {} } = x;
  if (
    !isObject(meta) ||
    typeof meta.sample !== "boolean" ||
    !isObject(meta.seq) ||
    !SEQ.every((k) => isInt(meta.seq[k])) ||
    !isObject(meta.settings)
  )
    throw bad("thiếu thông tin chung");
  const s = meta.settings;
  if (
    !SETTING_TEXT.every((k) => typeof s[k] === "string") ||
    !isInt(s.lowRolls) ||
    typeof s.core !== "number" ||
    typeof s.fxRate !== "number"
  )
    throw bad("thông tin cơ sở sai");
  if (!isObject(tables)) throw bad("bảng thay đổi sai");
  for (const [key, change] of Object.entries(tables)) {
    if (!(COLLECTIONS as readonly string[]).includes(key)) throw bad(`không có bảng ${key}`);
    if (
      !isObject(change) ||
      !Array.isArray(change.upsert) ||
      !change.upsert.every((e: unknown) => isObject(e) && isInt(e.id)) ||
      !Array.isArray(change.remove) ||
      !change.remove.every(isInt)
    )
      throw bad(`bảng ${key} sai`);
  }
  return x as unknown as Commit;
}

/**
 * Người không được xem giá nhập tệ và nhà cung cấp của mã vải nhận về 0 và null (xem `loadBook`), nên khi họ
 * lưu một mã vải thì lấy lại hai giá trị đang có trong sổ thay cho thứ họ gửi lên. Bản trình duyệt cũ chưa
 * biết trường nào (không gửi trường đó) thì trường ấy cũng được xử lý như vậy.
 */
async function keepPrivate(db: PoolClient, upsert: Row[], always: boolean, gone: Set<string>) {
  const noCost = (e: Row) => always || typeof e.costCny !== "number";
  const noSupplier = (e: Row) => always || e.supplierId === undefined;
  const blind = upsert.filter((e) => noCost(e) || noSupplier(e));
  if (!blind.length) return;
  const cols = live("products", [col("id", INT), col("cost_cny", DBL), col("supplier_id", INT)], gone);
  const saved = await db.query(`SELECT ${names(cols)} FROM products WHERE id = ANY($1::int[])`, [
    blind.map((e) => e.id),
  ]);
  const old = new Map<number, Row>(saved.rows.map((r: Row) => [r.id, r]));
  for (const e of blind) {
    const was = old.get(e.id);
    if (noCost(e)) e.costCny = was?.cost_cny ?? 0;
    if (noSupplier(e)) e.supplierId = was?.supplier_id ?? null;
  }
}

/**
 * Mã màu riêng của từng vải (migration 0018). Màu gửi lên mà không có trường `code` (bản trình duyệt mở từ trước
 * khi có mã này, hoặc nghiệp vụ không đụng tới mã như nhập kho, đổi tên màu) thì giữ mã đang có trong sổ của màu
 * cùng tên. Muốn bỏ mã thì gửi chuỗi rỗng. Chuỗi rỗng được lưu thành NULL.
 */
async function keepColorCodes(db: PoolClient, upsert: Row[], gone: Set<string>) {
  const colorsOf = (e: Row): Row[] => (Array.isArray(e.colors) ? e.colors : []);
  const blind = upsert.filter((e) => colorsOf(e).some((c) => c.code === undefined));
  if (blind.length && !gone.has("product_colors.code")) {
    const saved = await db.query(
      `SELECT product_id, lower(btrim(name)) AS name, code FROM product_colors
        WHERE product_id = ANY($1::int[]) AND btrim(code) <> ''`,
      [blind.map((e) => e.id)],
    );
    const old = new Map<string, string>(saved.rows.map((r: Row) => [`${r.product_id}:${r.name}`, r.code]));
    for (const e of blind) {
      // Mã đã có màu khác trong lần lưu này dùng thì không lấy lại, để hai màu không trùng mã.
      const taken = new Set(colorsOf(e).map((c) => String(c.code ?? "").trim().toUpperCase()));
      for (const c of colorsOf(e)) {
        if (c.code !== undefined) continue;
        const was = old.get(`${e.id}:${String(c.name).trim().toLowerCase()}`);
        if (was && !taken.has(was.trim().toUpperCase())) c.code = was;
      }
    }
  }
  for (const e of upsert)
    for (const c of colorsOf(e)) c.code = (typeof c.code === "string" && c.code.trim()) || null;
}

const DOC_ACCESS = [col("author_id", INT), col("viewers", INTS), col("edit_roles", TXTS), col("editors", INTS)];

/**
 * Bản trình duyệt cũ (tab mở từ trước khi có phân quyền theo từng tài liệu) không gửi người tạo và các quyền
 * mới. Thiếu trường nào thì giữ thứ đang có trong sổ, để lần lưu đó không xoá mất quyền người khác vừa cấp.
 */
async function keepDocAccess(db: PoolClient, upsert: Row[], gone: Set<string>) {
  const blind = upsert.filter((e) => DOC_ACCESS.some((c) => e[c.k] === undefined));
  if (!blind.length) return;
  const cols = live("docs", DOC_ACCESS, gone);
  const saved = cols.length
    ? await db.query(`SELECT id, ${cols.map(pick).join(", ")} FROM docs WHERE id = ANY($1::int[])`, [
        blind.map((e) => e.id),
      ])
    : { rows: [] };
  const old = new Map<number, Row>(saved.rows.map((r: Row) => [r.id, r]));
  for (const e of blind)
    for (const c of DOC_ACCESS)
      if (e[c.k] === undefined) e[c.k] = old.get(e.id)?.[c.k] ?? (c.k === "authorId" ? null : []);
}

/** Trường kho hoặc chi nhánh của từng bảng (migration 0019). */
const PLACE: Record<string, Col> = {
  rolls: col("warehouse_id", INT),
  slips: col("warehouse_id", INT),
  imports: col("warehouse_id", INT),
  orders: col("branch_id", INT),
};

/**
 * Bản trình duyệt mở từ trước khi có kho và chi nhánh không gửi các trường này. Thiếu thì giữ giá trị đang có
 * trong sổ, để lần lưu đó không xoá mất kho của cây hay chi nhánh của đơn; dòng mới thì để trống, tức là thuộc kho,
 * chi nhánh mặc định (xem lib/places.ts).
 */
async function keepPlace(db: PoolClient, t: Table, upsert: Row[], gone: Set<string>) {
  const c = PLACE[t.key];
  const blind = c ? upsert.filter((e) => e[c.k] === undefined) : [];
  if (!blind.length) return;
  const saved = gone.has(`${t.table}.${c.c}`)
    ? { rows: [] }
    : await db.query(`SELECT id, ${q(c.c)} AS place FROM ${q(t.table)} WHERE id = ANY($1::int[])`, [
        blind.map((e) => e.id),
      ]);
  const old = new Map<number, number | null>(saved.rows.map((r: Row) => [r.id, r.place]));
  for (const e of blind) e[c.k] = old.get(e.id) ?? null;
}

const sameText = (x: unknown) => String(x ?? "").trim().toLowerCase();

/**
 * Loại nhà cung cấp, đơn vị vận chuyển của đơn và cước vận chuyển của từng dòng (migration 0020). Bản trình duyệt
 * mở từ trước khi có các trường này không gửi chúng. Thiếu trường nào thì giữ giá trị đang có trong sổ, để lần lưu
 * đó (vd. nhân viên sửa ghi chú đơn) không xoá mất cước kế toán vừa chốt; dòng mới thì chưa có cước.
 */
async function keepShipping(db: PoolClient, t: Table, upsert: Row[], gone: Set<string>) {
  if (t.key === "suppliers") {
    const blind = upsert.filter((e) => e.kind == null);
    if (!blind.length) return;
    const saved = gone.has("suppliers.kind")
      ? { rows: [] }
      : await db.query("SELECT id, kind FROM suppliers WHERE id = ANY($1::int[])", [blind.map((e) => e.id)]);
    const old = new Map<number, string>(saved.rows.map((r: Row) => [r.id, r.kind]));
    for (const e of blind) e.kind = old.get(e.id) ?? "fabric";
    return;
  }
  if (t.key !== "orders") return;
  const linesOf = (e: Row): Row[] => (Array.isArray(e.lines) ? e.lines : []);
  const blind = upsert.filter(
    (e) => e.carrierId === undefined || linesOf(e).some((l) => l.shipCny == null),
  );
  if (!blind.length) return;
  const ids = blind.map((e) => e.id);
  const carriers = gone.has("orders.carrier_id")
    ? []
    : (await db.query("SELECT id, carrier_id FROM orders WHERE id = ANY($1::int[])", [ids])).rows;
  const rates = gone.has("order_lines.ship_cny")
    ? []
    : (
        await db.query(
          `SELECT order_id, position, product, ship_cny FROM order_lines
            WHERE order_id = ANY($1::int[]) AND ship_cny > 0 ORDER BY order_id, position`,
          [ids],
        )
      ).rows;
  const carrierOf = new Map<number, number | null>(carriers.map((r: Row) => [r.id, r.carrier_id]));
  for (const e of blind) {
    if (e.carrierId === undefined) e.carrierId = carrierOf.get(e.id) ?? null;
    const mine = rates.filter((r: Row) => r.order_id === e.id);
    linesOf(e).forEach((l, i) => {
      if (l.shipCny != null) return;
      // Cước ghi theo mã vải: lấy của dòng cùng vị trí nếu vẫn là mã đó, không thì của dòng bất kỳ cùng mã.
      const code = sameText(l.product);
      const same =
        mine.find((r: Row) => r.position === i && sameText(r.product) === code) ??
        mine.find((r: Row) => sameText(r.product) === code);
      l.shipCny = same?.ship_cny ?? 0;
    });
  }
}

/**
 * Đơn gốc của đơn tách (migration 0021). Bản trình duyệt mở từ trước khi có tách đơn không gửi trường này: giữ giá
 * trị đang có trong sổ, để lần lưu đó (vd. kéo đơn sang cột khác) không cắt mất liên kết giữa đơn tách và đơn gốc.
 */
async function keepSplit(db: PoolClient, t: Table, upsert: Row[], gone: Set<string>) {
  if (t.key !== "orders") return;
  const blind = upsert.filter((e) => e.splitFrom === undefined);
  if (!blind.length) return;
  const saved = gone.has("orders.split_from")
    ? []
    : (
        await db.query("SELECT id, split_from FROM orders WHERE id = ANY($1::int[])", [
          blind.map((e) => e.id),
        ])
      ).rows;
  const old = new Map<number, number | null>(saved.map((r: Row) => [r.id, r.split_from]));
  for (const e of blind) e.splitFrom = old.get(e.id) ?? null;
}

/**
 * Ghi các thay đổi nếu `base` vẫn là phiên bản hiện tại, trả về phiên bản mới.
 * `base = 0` nghĩa là tạo sổ lần đầu. Ai đã lưu trước thì ném 409.
 */
export async function commitBook(
  { base, meta, tables }: Commit,
  /** Người lưu không được xem giá nhập tệ và nhà cung cấp của mã vải: giữ nguyên thứ đang có trong sổ */
  { keepFabricCost = false } = {},
): Promise<number> {
  const conflict = async () => new HttpError(409, "Sổ vừa được lưu từ nơi khác.", { rev: await currentRev() });
  return transaction(async (db) => {
    const seq = SEQ.map((k) => meta.seq[k]);
    let rev: number;
    if (base === 0) {
      const made = await db.query(
        `INSERT INTO app_state (rev, sample, ${SEQ.map((k) => `seq_${k}`).join(", ")})
         VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING RETURNING rev`,
        [meta.sample, ...seq],
      );
      if (!made.rowCount) throw await conflict();
      rev = 1;
    } else {
      // Khoá dòng trạng thái: hai lần lưu cùng lúc sẽ xếp hàng, lần sau thấy phiên bản đã đổi.
      const row = (await db.query("SELECT rev FROM app_state FOR UPDATE")).rows[0];
      if (!row || row.rev !== base) throw await conflict();
      rev = base + 1;
      await db.query(
        `UPDATE app_state SET rev = $1, sample = $2, ${SEQ.map((k, i) => `seq_${k} = $${i + 3}`).join(", ")}, updated_at = now()`,
        [rev, meta.sample, ...seq],
      );
    }

    const s = meta.settings;
    await db.query(SETTINGS_UPSERT, SETTING_COLS.map(([, k]) => s[k]));

    const gone = await missingCols(db);
    for (const t of TABLES) {
      const change = (tables as Record<string, Change | undefined>)[t.key];
      if (!change) continue;
      const upsert = change.upsert as Row[];
      if (gone.has(noTable(t.table))) {
        if (!upsert.length && !change.remove.length) continue;
        throw new HttpError(
          503,
          'Cơ sở dữ liệu chưa được cập nhật lên bản mới nên chưa lưu được kho và chi nhánh. Hãy chạy "npm run db:migrate". Đừng tải lại trang trước khi chạy xong, thay đổi chưa lưu đang giữ trên màn hình.',
          { code: "migrate" },
        );
      }
      // Xoá dòng cha thì dòng con đi theo (ON DELETE CASCADE).
      if (change.remove.length)
        await db.query(`DELETE FROM ${q(t.table)} WHERE id = ANY($1::int[])`, [change.remove]);
      if (!upsert.length) continue;
      if (t.key === "products") {
        await keepPrivate(db, upsert, keepFabricCost, gone);
        await keepColorCodes(db, upsert, gone);
      }
      if (t.key === "docs") await keepDocAccess(db, upsert, gone);
      await keepPlace(db, t, upsert, gone);
      await keepShipping(db, t, upsert, gone);
      await keepSplit(db, t, upsert, gone);
      const own = live(t.table, t.cols, gone);
      await db.query(upsertSql(t.table, own), [JSON.stringify(upsert.map((e) => toRow(own, e)))]);
      // Phần con của dòng đã sửa được ghi lại từ đầu.
      const ids = upsert.map((e) => e.id);
      for (const ch of [...t.children].reverse())
        await db.query(`DELETE FROM ${q(ch.table)} WHERE ${q(ch.fk)} = ANY($1::int[])`, [ids]);
      for (const ch of t.children) {
        const cols = live(ch.table, ch.cols, gone);
        const rows = upsert.flatMap((e) => ch.rows(e).map((r) => ({ ...toRow(cols, r), [ch.fk]: e.id })));
        if (rows.length)
          await db.query(insertSql(ch.table, [col(ch.fk, INT), ...cols]), [JSON.stringify(rows)]);
      }
    }
    // Đổi tên khách thì tên trên mọi đơn của khách đổi theo, kể cả đơn người sửa không được xem.
    const renamed = (tables.customers?.upsert ?? []).map((c) => c.id);
    if (renamed.length)
      await db.query(
        `UPDATE orders o SET customer = c.name FROM customers c
          WHERE o.customer_id = c.id AND c.id = ANY($1::int[]) AND o.customer IS DISTINCT FROM c.name`,
        [renamed],
      );
    return rev;
  });
}
