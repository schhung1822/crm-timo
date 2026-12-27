import { importRolls, saveCustomer } from "./actions";
import { findColor, GRAY, saveColor } from "./colors";
import { guard, parseCsv, toCsv, unguard, type CsvRow } from "./csv";
import { blankFabric, fabricInput, saveFabric } from "./fabrics";
import { date as dmy, fold, today } from "./format";
import {
  orderCost,
  orderLineTotal,
  orderShipping,
  orderTotal,
  PAYER_LABEL,
  stageLabel,
  UNIT_LABEL,
} from "./orders";
import { branchName, warehouseName } from "./places";
import { saveSupplier } from "./suppliers";
import type { Data, PartyKind } from "./types";
import type { BookSheet, ColumnKind } from "./xlsx";

/**
 * Nhập và xuất sổ bằng tệp Excel hoặc CSV (Cài đặt → Dữ liệu), cho người quen làm việc trên Excel. Mỗi loại
 * dữ liệu một bảng, tiêu đề cột bằng tiếng Việt: một tệp CSV cho mỗi loại, hoặc một tệp Excel mà mỗi loại là
 * một trang tính. Dùng khi bàn giao: tải tệp mẫu, điền dữ liệu đang có của xưởng, nhập lại.
 *
 * Nhập chạy qua đúng các nghiệp vụ mà màn hình dùng (`saveCustomer`, `saveFabric`, `importRolls`…), nên mọi
 * quy tắc của sổ vẫn được giữ. Đơn đặt hàng chỉ xuất ra để xem và đối chiếu; đơn, phiếu xuất và công nợ phát
 * sinh không nhập bằng tệp, chúng nằm trong bản sao lưu JSON.
 */

/** Loại dữ liệu nhập được từ tệp. */
export type CsvKind = "customers" | "suppliers" | "colors" | "fabrics" | "stock";
/** Loại chỉ xuất ra để xem, không nhập lại. */
export type ViewKind = "orders" | "orderLines";
export type SheetKind = CsvKind | ViewKind;

type Column = {
  key: string;
  /** Tiêu đề cột trong tệp */
  title: string;
  /** Cách viết khác của tiêu đề (đã bỏ dấu, chữ thường) mà tệp của người dùng có thể mang */
  also?: string[];
  /** Cột số hay tiền; không ghi là cột chữ. Quyết định định dạng ô trong tệp Excel. */
  as?: Exclude<ColumnKind, "text">;
  /** Bề rộng cột trong tệp Excel, khi khác mặc định */
  width?: number;
};

type KindInfo<K extends SheetKind = CsvKind> = {
  key: K;
  label: string;
  /** Tên tệp, không dấu */
  file: string;
  columns: Column[];
  /** Các cột phải có thì mới nhận ra đây là loại này */
  needs: string[];
  /** Dòng ví dụ của tệp mẫu; ô đầu bắt đầu bằng "(ví dụ)" nên khi nhập sẽ bị bỏ qua */
  examples: string[][];
  /** Lời dặn riêng của loại này, hiện ở Cài đặt */
  hint: string;
};

/** Dòng có một ô bắt đầu bằng chữ này là dòng ví dụ của tệp mẫu: bỏ qua khi nhập. */
const EXAMPLE = "(ví dụ)";

export const CSV_KINDS: KindInfo[] = [
  {
    key: "customers",
    label: "Khách hàng",
    file: "khach-hang",
    needs: ["name"],
    columns: [
      { key: "name", title: "Tên khách hàng", also: ["ten khach", "khach hang", "khach"] },
      { key: "phone", title: "Số điện thoại", also: ["sdt", "dien thoai", "so dt", "dt"] },
      { key: "address", title: "Địa chỉ", width: 36 },
      { key: "note", title: "Ghi chú", width: 30 },
      { key: "opening", title: "Nợ đầu kỳ (đ)", also: ["cong no dau ky", "no cu", "no dau"], as: "money" },
    ],
    examples: [
      [`${EXAMPLE} Chị Lan vải Tân Bình`, "0903123456", "12 Phú Thọ Hoà, Tân Phú", "Lấy hàng thứ 7", "15000000"],
      [`${EXAMPLE} Anh Hùng xưởng may`, "0912000111", "", "", "0"],
    ],
    hint: "Trùng tên khách thì cập nhật thông tin của khách đó.",
  },
  {
    key: "suppliers",
    label: "Nhà cung cấp",
    file: "nha-cung-cap",
    needs: ["name"],
    columns: [
      { key: "name", title: "Tên nhà cung cấp", also: ["nha cung cap", "ncc", "ten ncc"] },
      { key: "phone", title: "Số điện thoại", also: ["sdt", "dien thoai", "so dt", "dt"] },
      { key: "note", title: "Ghi chú", width: 30 },
      { key: "kind", title: "Loại (vải hoặc vận chuyển)", also: ["loai", "phan loai"], width: 24 },
    ],
    examples: [
      [`${EXAMPLE} Xưởng dệt A Phát`, "", "Wechat: aphat88", "vải"],
      [`${EXAMPLE} Vận tải Bằng Tường`, "", "Đường bộ, 5 đến 7 ngày", "vận chuyển"],
    ],
    hint: 'Gồm cả nhà cung cấp vải và đơn vị vận chuyển: cột Loại ghi "vận chuyển" cho đơn vị vận chuyển, để trống là nhà cung cấp vải. Trùng tên trong cùng một loại thì cập nhật thông tin của dòng đó.',
  },
  {
    key: "colors",
    label: "Bảng màu",
    file: "bang-mau",
    needs: ["name"],
    columns: [
      { key: "code", title: "Mã màu (số)", also: ["ma mau", "ma", "so"], as: "number" },
      { key: "name", title: "Tên màu" },
      { key: "hex", title: "Màu hiển thị (#rrggbb)", also: ["mau hien thi", "ma hex", "hex"] },
    ],
    examples: [
      ["", `${EXAMPLE} Trắng sữa`, "#f5f0e6"],
      ["", `${EXAMPLE} Đen tuyền`, "#1a1a1a"],
    ],
    hint: "Mã màu để trống thì tự đánh số tiếp. Màu hiển thị để trống thì là màu xám, sửa sau ở Bảng màu.",
  },
  {
    key: "fabrics",
    label: "Bảng thông tin vải",
    file: "bang-thong-tin-vai",
    needs: ["code", "fabric"],
    columns: [
      { key: "code", title: "Mã vải", also: ["ma hang", "ma"] },
      { key: "fabric", title: "Tên vải", also: ["ten hang", "ten"] },
      { key: "width", title: "Khổ", also: ["kho vai"] },
      { key: "composition", title: "Thành phần" },
      { key: "weight", title: "Định lượng", width: 14 },
      { key: "price", title: "Giá bán (đ)", also: ["gia ban", "gia"], as: "money" },
      { key: "per", title: "Tính theo (kg hoặc m)", also: ["tinh theo", "don vi", "dvt"], width: 20 },
      { key: "costCny", title: "Giá nhập (¥)", also: ["gia nhap", "gia nhap te"], as: "number" },
      { key: "supplier", title: "Nhà cung cấp", also: ["ncc"] },
      {
        key: "colors",
        title: "Bảng màu (cách nhau bằng dấu ;)",
        also: ["bang mau", "mau", "cac mau"],
        width: 40,
      },
      { key: "note", title: "Ghi chú", width: 30 },
    ],
    examples: [
      [
        `${EXAMPLE} CT-210`,
        "Cotton 4 chiều",
        "1m70",
        "95% cotton, 5% spandex",
        "180 gsm",
        "125000",
        "kg",
        "25",
        "Xưởng dệt A Phát",
        "Trắng sữa; Đen tuyền; Xanh chàm",
        "",
      ],
    ],
    hint: "Trùng mã vải thì cập nhật vải đó. Màu và nhà cung cấp chưa có sẽ được thêm mới; màu trong tệp được thêm vào bảng màu của vải, không bỏ màu đang có.",
  },
  {
    key: "stock",
    label: "Tồn kho",
    file: "ton-kho",
    needs: ["code", "kg"],
    columns: [
      { key: "code", title: "Mã vải", also: ["ma hang", "ma"] },
      { key: "color", title: "Màu", also: ["ten mau", "mau sac"] },
      { key: "kg", title: "Số ký", also: ["so kg", "kg", "can nang", "trong luong", "so can"], as: "number" },
      { key: "lot", title: "Lô (mẻ nhuộm)", also: ["lo", "me nhuom", "me", "so lo"], width: 16 },
      { key: "date", title: "Ngày nhập", also: ["ngay"], width: 14 },
      { key: "cost", title: "Giá nhập (đ/kg)", also: ["gia nhap", "gia von"], as: "money" },
      { key: "warehouse", title: "Kho", also: ["ten kho", "kho hang", "kho nhap"], width: 16 },
    ],
    examples: [
      [`${EXAMPLE} CT-210`, "Trắng sữa", "20", "L01", "25/12/2026", "92000", "Kho 1"],
      [`${EXAMPLE} CT-210`, "Trắng sữa", "21", "L01", "25/12/2026", "92000", "Kho 1"],
    ],
    hint: "Mỗi dòng là một cây vải. Nhập là thêm cây mới vào kho, nên nhập một tệp hai lần sẽ trùng cây. Cột Kho ghi đúng tên kho ở Cài đặt; để trống thì cây vào kho mặc định (kho đầu danh sách).",
  },
];

/** Loại chỉ xuất: đơn đặt hàng (mỗi dòng một đơn) và chi tiết đơn (mỗi dòng một mã vải của một đơn). */
export const VIEW_KINDS: KindInfo<ViewKind>[] = [
  {
    key: "orders",
    label: "Đơn đặt hàng",
    file: "don-dat-hang",
    needs: [],
    columns: [
      { key: "no", title: "Số đơn", width: 12 },
      { key: "splitFrom", title: "Tách từ đơn", width: 12 },
      { key: "date", title: "Ngày đặt", width: 14 },
      { key: "customer", title: "Khách hàng" },
      { key: "phone", title: "Số điện thoại", width: 16 },
      { key: "stage", title: "Trạng thái" },
      { key: "branch", title: "Chi nhánh" },
      { key: "staff", title: "Người phụ trách" },
      { key: "lines", title: "Số dòng hàng", as: "number" },
      { key: "total", title: "Thành tiền (đ)", as: "money" },
      { key: "deposit", title: "Tiền cọc (đ)", as: "money" },
      { key: "due", title: "Còn lại sau cọc (đ)", as: "money", width: 18 },
      { key: "supplier", title: "Nhà cung cấp" },
      { key: "payer", title: "Trả tiền nhà cung cấp" },
      { key: "cost", title: "Tiền vải nhập (đ)", as: "money" },
      { key: "carrier", title: "Đơn vị vận chuyển" },
      { key: "shipping", title: "Cước vận chuyển (đ)", as: "money", width: 18 },
      { key: "otherCost", title: "Chi phí khác (đ)", as: "money" },
      { key: "labels", title: "Nhãn" },
      { key: "note", title: "Ghi chú", width: 30 },
    ],
    examples: [],
    hint: "Mỗi dòng một đơn. Chỉ xuất để xem và đối chiếu, không nhập lại.",
  },
  {
    key: "orderLines",
    label: "Chi tiết đơn",
    file: "chi-tiet-don",
    needs: [],
    columns: [
      { key: "no", title: "Số đơn", width: 12 },
      { key: "date", title: "Ngày đặt", width: 14 },
      { key: "customer", title: "Khách hàng" },
      { key: "stage", title: "Trạng thái" },
      { key: "branch", title: "Chi nhánh" },
      { key: "product", title: "Mã vải", width: 16 },
      { key: "color", title: "Màu", width: 18 },
      { key: "qty", title: "Số lượng đặt", as: "number" },
      { key: "unit", title: "Đơn vị", width: 10 },
      { key: "actual", title: "Số thực về", as: "number" },
      { key: "per", title: "Tính theo", width: 10 },
      { key: "price", title: "Đơn giá (đ)", as: "money" },
      { key: "total", title: "Thành tiền (đ)", as: "money" },
      { key: "cost", title: "Giá nhập (đ)", as: "money" },
      { key: "costCny", title: "Giá nhập (¥)", as: "number" },
      { key: "shipCny", title: "Cước vận chuyển (¥)", as: "number", width: 18 },
    ],
    examples: [],
    hint: "Mỗi dòng một mã vải của một đơn. Chỉ xuất để xem, không nhập lại.",
  },
];

/** Mọi loại có trong tệp xuất, theo thứ tự trang tính. */
export const ALL_KINDS: KindInfo<SheetKind>[] = [...CSV_KINDS, ...VIEW_KINDS];

const INFO = Object.fromEntries(ALL_KINDS.map((k) => [k.key, k])) as Record<SheetKind, KindInfo<SheetKind>>;
export const csvKind = (kind: SheetKind) => INFO[kind];
export const isViewKind = (kind: SheetKind): kind is ViewKind => kind === "orders" || kind === "orderLines";

/** Thứ tự nhập khi chọn nhiều tệp một lượt: thứ được nhắc tới phải có trước. */
const ORDER: CsvKind[] = ["suppliers", "customers", "colors", "fabrics", "stock"];

// ---------------------------------------------------------------------------
// Xuất
// ---------------------------------------------------------------------------

/** Tên các tài khoản, để ghi người phụ trách đơn. null khi chưa tải được danh sách. */
export type StaffNames = { id: number; displayName: string }[] | null;

const header = (kind: SheetKind) => INFO[kind].columns.map((c) => c.title);

/** Chữ ghi ở cột Loại của trang Nhà cung cấp. */
const KIND_TEXT: Record<PartyKind, string> = { fabric: "vải", shipping: "vận chuyển" };

const byDate = (d: Data) => [...d.orders].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

/** Các dòng dữ liệu đang có trong sổ của một loại, theo đúng thứ tự cột của tệp. Ô trống là chuỗi rỗng. */
function rowsOf(d: Data, kind: SheetKind, staff: StaffNames = null): (string | number)[][] {
  switch (kind) {
    case "customers":
      return d.customers.map((c) => [c.name, c.phone, c.address, c.note, c.opening]);
    case "suppliers":
      return d.suppliers.map((s) => [s.name, s.phone, s.note, KIND_TEXT[s.kind]]);
    case "colors":
      return [...d.palette].sort((a, b) => a.code - b.code).map((c) => [c.code, c.name, c.hex]);
    case "fabrics":
      return d.products.map((p) => [
        p.code,
        p.fabric,
        p.width,
        p.composition,
        p.weight,
        p.price,
        p.per,
        p.costCny,
        d.suppliers.find((s) => s.id === p.supplierId)?.name ?? "",
        p.colors.map((c) => c.name).join("; "),
        p.note,
      ]);
    case "stock": {
      const code = new Map(d.products.map((p) => [p.id, p.code]));
      return d.rolls
        .filter((r) => r.slipId === null)
        .map((r) => ({ r, code: code.get(r.productId) ?? "" }))
        .sort(
          (a, b) =>
            a.code.localeCompare(b.code) ||
            a.r.color.localeCompare(b.r.color, "vi") ||
            a.r.date.localeCompare(b.r.date) ||
            a.r.id - b.r.id,
        )
        // Ngày ghi kiểu 25/12/2026: Excel bản nào mở rồi lưu lại thì đọc vào vẫn đúng ngày đó.
        .map(({ r, code }) => [
          code,
          r.color,
          r.kg,
          r.lot,
          dmy(r.date),
          r.cost,
          warehouseName(d, r.warehouseId),
        ]);
    }
    case "orders": {
      const phone = new Map(d.customers.map((c) => [c.id, c.phone]));
      const supplier = new Map(d.suppliers.map((s) => [s.id, s.name]));
      const label = new Map(d.labels.map((l) => [l.id, l.name]));
      const orderNo = new Map(d.orders.map((o) => [o.id, o.no]));
      return byDate(d).map((o) => {
        const total = orderTotal(o);
        return [
          o.no,
          o.splitFrom === null ? "" : (orderNo.get(o.splitFrom) ?? ""),
          dmy(o.date),
          o.customer,
          phone.get(o.customerId) ?? "",
          stageLabel(o.stage),
          branchName(d, o.branchId),
          o.staffId === null
            ? "Chưa giao"
            : (staff?.find((s) => s.id === o.staffId)?.displayName ?? ""),
          o.lines.length,
          total ?? "",
          o.deposit,
          total === null ? "" : Math.max(0, total - o.deposit),
          o.supplierId === null ? "" : (supplier.get(o.supplierId) ?? ""),
          o.supplierId === null ? "" : PAYER_LABEL[o.payer],
          orderCost(o) ?? "",
          o.carrierId === null ? "" : (supplier.get(o.carrierId) ?? ""),
          o.carrierId === null ? "" : (orderShipping(d, o) ?? ""),
          o.otherCost,
          o.labels.map((id) => label.get(id)).filter(Boolean).join("; "),
          o.note,
        ];
      });
    }
    case "orderLines":
      return byDate(d).flatMap((o) =>
        o.lines.map((l) => [
          o.no,
          dmy(o.date),
          o.customer,
          stageLabel(o.stage),
          branchName(d, o.branchId),
          l.product,
          l.color,
          l.qty,
          UNIT_LABEL[l.unit],
          l.unit === l.per ? "" : l.actual || "",
          l.per,
          l.price,
          orderLineTotal(l) ?? "",
          l.cost,
          l.costCny,
          l.shipCny,
        ]),
      );
  }
}

/** Số dòng sẽ có trong tệp xuất của một loại. */
export function csvCount(d: Data, kind: SheetKind) {
  switch (kind) {
    case "customers":
      return d.customers.length;
    case "suppliers":
      return d.suppliers.length;
    case "colors":
      return d.palette.length;
    case "fabrics":
      return d.products.length;
    case "stock":
      return d.rolls.filter((r) => r.slipId === null).length;
    case "orders":
      return d.orders.length;
    case "orderLines":
      return d.orders.reduce((n, o) => n + o.lines.length, 0);
  }
}

/** Tệp CSV chứa dữ liệu đang có của một loại. Chữ bắt đầu bằng = + - @ được bọc lại để Excel không coi là công thức. */
export const exportCsv = (d: Data, kind: SheetKind, staff: StaffNames = null) =>
  toCsv([
    header(kind),
    ...rowsOf(d, kind, staff).map((row) => row.map((v) => (typeof v === "string" ? guard(v) : v))),
  ]);

/** Tệp mẫu của một loại: dòng tiêu đề và vài dòng ví dụ (bị bỏ qua khi nhập). */
export const templateCsv = (kind: CsvKind) => toCsv([header(kind), ...INFO[kind].examples]);

const bookColumns = (k: KindInfo<SheetKind>) =>
  k.columns.map((c) => ({ title: c.title, kind: c.as ?? ("text" as const), width: c.width }));

/** Cả sổ trong một tệp Excel: mỗi loại dữ liệu một trang tính, kèm hai trang đơn đặt hàng chỉ để xem. */
export const exportBook = (d: Data, staff: StaffNames = null): BookSheet[] =>
  ALL_KINDS.map((k) => ({ name: k.label, columns: bookColumns(k), rows: rowsOf(d, k.key, staff) }));

/** Tên trang hướng dẫn trong tệp Excel mẫu; khi nhập, trang này được bỏ qua. */
const GUIDE_SHEET = "Hướng dẫn";
const GUIDE = [
  "Hướng dẫn nhập dữ liệu vào CRM TIMO",
  "",
  "1. Mỗi trang tính bên cạnh là một loại dữ liệu: Khách hàng, Nhà cung cấp, Bảng màu, Bảng thông tin vải, Tồn kho.",
  "2. Giữ nguyên dòng tiêu đề (dòng 1) của từng trang. Mỗi dòng bên dưới là một mục.",
  "3. Dòng có chữ (ví dụ) là dòng mẫu, sẽ được bỏ qua khi nhập. Có thể xoá hoặc để nguyên.",
  "4. Trang nào chưa dùng thì để trống.",
  "5. Khách hàng, Nhà cung cấp, Bảng màu, Bảng thông tin vải: trùng tên hoặc trùng mã với mục đang có thì cập nhật mục đó.",
  "6. Tồn kho: mỗi dòng là một cây vải và luôn được thêm mới, nên chỉ nhập mỗi tệp một lần.",
  "7. Số lẻ gõ dấu chấm hay dấu phẩy đều được. Ngày ghi kiểu 25/12/2026.",
  "8. Điền xong, lưu tệp rồi vào Cài đặt → Dữ liệu → Nhập từ tệp Excel hoặc CSV và chọn tệp này. Ứng dụng cho xem trước rồi mới ghi vào sổ.",
];

/** Tệp Excel mẫu: trang hướng dẫn, rồi mỗi loại nhập được một trang có dòng tiêu đề và vài dòng ví dụ. */
export const templateBook = (): BookSheet[] => [
  { name: GUIDE_SHEET, plain: true, columns: [{ title: "", width: 120 }], rows: GUIDE.map((line) => [line]) },
  ...CSV_KINDS.map((k) => ({
    name: k.label,
    columns: bookColumns(k),
    // Ô ví dụ của cột số được ghi là số, như ô người dùng sẽ gõ.
    rows: k.examples.map((row) =>
      row.map((v, i) => (k.columns[i]?.as && v !== "" && Number.isFinite(Number(v)) ? Number(v) : v)),
    ),
  })),
];

// ---------------------------------------------------------------------------
// Đọc tệp
// ---------------------------------------------------------------------------

/** Tiêu đề cột đã chuẩn hoá để so: bỏ dấu, bỏ phần trong ngoặc, chỉ giữ chữ và số. */
const norm = (s: string) =>
  fold(s)
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const columnOf = (kind: CsvKind, title: string) => {
  const h = norm(title);
  return h ? INFO[kind].columns.find((c) => norm(c.title) === h || c.also?.includes(h)) : undefined;
};

/** Thử theo thứ tự này: loại có cột đặc trưng hơn đứng trước. */
const DETECT: CsvKind[] = ["stock", "fabrics", "colors", "suppliers", "customers"];
/** Cột chỉ loại đó có, để hai loại cùng có cột "Tên…" không nhận nhầm nhau. */
const MARK: Record<CsvKind, string[]> = {
  stock: ["so ky"],
  fabrics: ["ten vai"],
  colors: ["ten mau"],
  suppliers: ["ten nha cung cap", "nha cung cap", "ncc", "ten ncc"],
  customers: ["ten khach hang", "ten khach", "khach hang", "khach"],
};

export type Sheet = {
  /** Tên tệp; với tệp Excel là "tên tệp › tên trang tính" */
  file: string;
  /** null khi không nhận ra loại dữ liệu */
  kind: CsvKind | null;
  /** Câu báo khi không đọc được tệp: còn tệp như vậy thì chưa nhập gì */
  problem: string;
  /** Lý do bảng này được bỏ qua mà không chặn các bảng khác (trang chỉ để xem, trang lạ trong tệp Excel) */
  note: string;
  /** Tiêu đề các cột của tệp mà loại này không dùng */
  ignored: string[];
  /** Các cột có trong tệp */
  has: string[];
  rows: { line: number; cells: Record<string, string> }[];
};

const blankSheet = (file: string): Sheet => ({ file, kind: null, problem: "", note: "", ignored: [], has: [], rows: [] });

/** Bảng có cột "Số đơn" là bảng đơn đặt hàng do ứng dụng xuất ra: chỉ để xem. */
const isOrderTable = (head: CsvRow) => head.cells.some((t) => norm(t) === "so don");

/** Đọc một bảng (một tệp CSV hoặc một trang tính): nhận ra loại dữ liệu theo dòng tiêu đề, rồi xếp từng ô vào đúng cột. */
function readRows(file: string, rows: CsvRow[]): Sheet {
  const sheet = blankSheet(file);
  const [head, ...body] = rows;
  if (!head) return { ...sheet, problem: "Tệp trống." };
  if (isOrderTable(head)) return { ...sheet, note: "Bảng đơn đặt hàng chỉ để xem, không nhập lại nên được bỏ qua." };
  const titles = head.cells.map(norm);
  const marked = (k: CsvKind) => MARK[k].some((m) => titles.includes(m));
  const fits = (k: CsvKind) =>
    INFO[k].needs.every((key) => head.cells.some((t) => columnOf(k, t)?.key === key));
  const kind = DETECT.find((k) => marked(k) && fits(k)) ?? DETECT.find(fits);
  if (!kind)
    return {
      ...sheet,
      problem:
        "Không nhận ra loại dữ liệu của tệp này. Hãy dùng tệp mẫu và giữ nguyên dòng tiêu đề ở dòng đầu.",
    };
  const keys = head.cells.map((t) => columnOf(kind, t)?.key ?? null);
  sheet.kind = kind;
  sheet.has = keys.filter((k): k is string => !!k);
  sheet.ignored = head.cells.filter((t, i) => t && !keys[i]);
  for (const { line, cells } of body) {
    if (cells.some((c) => fold(c).startsWith(fold(EXAMPLE)))) continue;
    const row: Record<string, string> = {};
    // Hai cột cùng tiêu đề thì lấy cột đứng trước.
    keys.forEach((key, i) => {
      if (key && row[key] === undefined) row[key] = unguard(cells[i] ?? "");
    });
    if (Object.values(row).some(Boolean)) sheet.rows.push({ line, cells: row });
  }
  return sheet;
}

/** Đọc một tệp CSV. */
export const readSheet = (file: string, text: string): Sheet => readRows(file, parseCsv(text));

/**
 * Đọc các trang tính của một tệp Excel (đã mở bằng `readXlsx`): mỗi trang là một bảng. Trang trống và trang
 * hướng dẫn của tệp mẫu thì bỏ hẳn; trang không nhận ra loại dữ liệu thì bỏ qua kèm lời báo, không chặn các
 * trang khác. Không trang nào nhập được thì cả tệp là một lỗi.
 */
export function readBook(file: string, sheets: { name: string; rows: CsvRow[] }[]): Sheet[] {
  const out: Sheet[] = [];
  for (const s of sheets) {
    const first = s.rows[0];
    if (!first || norm(first.cells.find(Boolean) ?? "").startsWith("huong dan")) continue;
    const sheet = readRows(`${file} › ${s.name}`, s.rows);
    out.push(
      sheet.problem
        ? {
            ...sheet,
            problem: "",
            note: "Không nhận ra loại dữ liệu nên trang tính này được bỏ qua. Trang cần nhập phải giữ nguyên dòng tiêu đề của tệp mẫu.",
          }
        : sheet,
    );
  }
  if (out.some((s) => s.kind)) return out;
  return [
    {
      ...blankSheet(file),
      problem: out.length
        ? "Không trang tính nào trong tệp này nhập được. Hãy dùng tệp Excel mẫu và giữ nguyên dòng tiêu đề ở dòng đầu mỗi trang."
        : "Tệp Excel này không có dữ liệu.",
    },
  ];
}

// ---------------------------------------------------------------------------
// Đọc từng ô
// ---------------------------------------------------------------------------

/**
 * Số gõ theo kiểu Việt hay kiểu Mỹ: "1.250.000", "1,250,000", "20,5", "20.5". Với tiền (`money`), một dấu
 * đứng trước đúng ba chữ số là dấu ngăn hàng nghìn ("92.000" là 92000); với số lẻ thì đó là dấu thập phân.
 * Trả về null nếu ô trống, NaN nếu không đọc được.
 */
export function readNumber(raw: string, money: boolean): number | null {
  const s = raw
    .replace(/[\s\u00a0]/g, "")
    .replace(/(đ|₫|vnđ|vnd|kg|¥|tệ)$/i, "");
  if (!s) return null;
  if (!/^-?\d[\d.,]*$/.test(s)) return NaN;
  const marks: string[] = s.match(/[.,]/g) ?? [];
  const mark = marks[0];
  if (!mark) return Number(s);
  if (new Set(marks).size === 2) {
    // Có cả hai dấu: dấu đứng sau cùng là dấu thập phân.
    const decimal = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
    return Number(s.split(decimal === "." ? "," : ".").join("").replace(decimal, "."));
  }
  const parts = s.split(mark);
  const thousands = parts[0].replace("-", "").length <= 3 && parts.slice(1).every((p) => p.length === 3);
  if (marks.length > 1) return thousands ? Number(parts.join("")) : NaN;
  return money && thousands ? Number(parts.join("")) : Number(parts.join("."));
}

const pad = (n: number) => String(n).padStart(2, "0");
const validDate = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2000 && y < 2100;
};

/**
 * Ngày trong tệp: "25/12/2026", "25-12-2026", "2026-12-25", hoặc số ngày của Excel. `monthFirst`: tệp ghi
 * tháng trước ngày (Excel bản tiếng Anh). Trả về "YYYY-MM-DD", hoặc null nếu không đọc được.
 */
export function readDate(raw: string, monthFirst = false): string | null {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (iso) return validDate(+iso[1], +iso[2], +iso[3]) ? `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}` : null;
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (dmy) {
    const y = dmy[3].length === 2 ? 2000 + +dmy[3] : +dmy[3];
    let [d, m] = monthFirst ? [+dmy[2], +dmy[1]] : [+dmy[1], +dmy[2]];
    // Tháng lớn hơn 12 thì chắc chắn hai số đang bị đổi chỗ.
    if (m > 12 && d <= 12) [d, m] = [m, d];
    return validDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }
  // Ô ngày của Excel là một con số: số ngày tính từ 30/12/1899, phần lẻ là giờ.
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const t = new Date(Date.UTC(1899, 11, 30 + Math.floor(+s)));
    const [y, m, d] = [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
    return validDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }
  return null;
}

/** Cả cột ngày ghi tháng trước ngày khi có ô mà số thứ hai lớn hơn 12 và không ô nào có số đầu lớn hơn 12. */
function monthFirstIn(values: string[]) {
  let first = false;
  let second = false;
  for (const v of values) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(v.trim());
    if (!m) continue;
    if (+m[1] > 12) first = true;
    if (+m[2] > 12) second = true;
  }
  return second && !first;
}

/** Excel bỏ số 0 đứng đầu của số điện thoại; trả lại nó cho số 9 đến 10 chữ số. */
const readPhone = (raw: string) => (/^[1-9]\d{8,9}$/.test(raw) ? `0${raw}` : raw);

// ---------------------------------------------------------------------------
// Nhập
// ---------------------------------------------------------------------------

export type SheetResult = {
  file: string;
  kind: CsvKind;
  /** Số dòng thêm mới, cập nhật, và giữ nguyên vì không có gì khác */
  added: number;
  updated: number;
  same: number;
  /** Việc làm thêm ngoài các dòng của tệp: thêm màu mới, thêm nhà cung cấp mới… */
  extras: string[];
  /** Dòng chưa hợp lệ; còn dòng nào ở đây thì nơi gọi không được ghi kết quả vào sổ */
  issues: { line: number; message: string }[];
};

class RowError extends Error {}
function fail(message: string): never {
  throw new RowError(message);
}

const names = (list: string[], max = 6) =>
  list.length > max ? `${list.slice(0, max).join(", ")} và ${list.length - max} tên khác` : list.join(", ");

/** Các màu chưa có trong danh sách màu thì thêm vào (màu hiển thị xám); trả về tên những màu vừa thêm. */
function ensureColors(d: Data, list: string[]) {
  const added: string[] = [];
  for (const raw of list) {
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name || findColor(d, name)) continue;
    added.push(saveColor(d, null, { name, hex: GRAY }).name);
  }
  return added;
}

type Ctx = { d: Data; sheet: Sheet; out: SheetResult; author: string };
type RowOf = Sheet["rows"][number];

/** Giá trị của một cột: `undefined` khi tệp không có cột đó (giữ nguyên thứ đang có). */
const cellOf = (sheet: Sheet, row: RowOf, key: string) =>
  sheet.has.includes(key) ? (row.cells[key] ?? "") : undefined;

function amount(raw: string | undefined, money: boolean, what: string): number | undefined {
  if (raw === undefined) return undefined;
  const n = readNumber(raw, money);
  if (n === null) return 0;
  if (!Number.isFinite(n) || n < 0) fail(`${what} "${raw}" không phải là số hợp lệ.`);
  return n;
}

/** Đếm một dòng là thêm, sửa hay giữ nguyên theo bản ghi trước và sau khi lưu. */
function tally(out: SheetResult, before: unknown, after: unknown) {
  if (before === undefined) out.added++;
  else if (JSON.stringify(before) === JSON.stringify(after)) out.same++;
  else out.updated++;
}

/** Cột Loại của trang Nhà cung cấp: để trống là nhà cung cấp vải. */
function readKind(raw: string | undefined): PartyKind {
  const text = fold((raw ?? "").trim());
  if (!text) return "fabric";
  if (/van chuyen|ship|^vc$/.test(text)) return "shipping";
  if (/vai|cung cap|^ncc$|fabric/.test(text)) return "fabric";
  return fail(`Cột Loại ghi "${raw}", chỉ nhận "vải" hoặc "vận chuyển".`);
}

function importParties({ d, sheet, out }: Ctx, row: RowOf, seen: Map<string, number>) {
  const supplier = sheet.kind === "suppliers";
  const name = (row.cells.name ?? "").trim();
  if (!name) fail(supplier ? "Thiếu tên nhà cung cấp." : "Thiếu tên khách hàng.");
  // Nhà cung cấp vải và đơn vị vận chuyển là hai danh sách tên riêng.
  const kind = supplier ? readKind(cellOf(sheet, row, "kind")) : "fabric";
  const key = `${kind}|${fold(name)}`;
  const twice = seen.get(key);
  if (twice) fail(`Trùng tên với dòng ${twice} của tệp.`);
  seen.set(key, row.line);
  const phone = cellOf(sheet, row, "phone");
  const note = cellOf(sheet, row, "note");
  if (supplier) {
    const old = d.suppliers.find((s) => s.kind === kind && fold(s.name) === fold(name));
    const before = old && structuredClone(old);
    const next = {
      name,
      phone: phone === undefined ? (old?.phone ?? "") : readPhone(phone),
      note: note ?? old?.note ?? "",
      kind,
    };
    tally(out, before, saveSupplier(d, old?.id ?? null, next));
    return;
  }
  const old = d.customers.find((c) => fold(c.name) === fold(name));
  const before = old && structuredClone(old);
  const address = cellOf(sheet, row, "address");
  const opening = amount(cellOf(sheet, row, "opening"), true, "Nợ đầu kỳ");
  const next = {
    name,
    phone: phone === undefined ? (old?.phone ?? "") : readPhone(phone),
    address: address ?? old?.address ?? "",
    note: note ?? old?.note ?? "",
    opening: opening ?? old?.opening ?? 0,
  };
  tally(out, before, saveCustomer(d, old?.id ?? null, next));
}

function importColor({ d, sheet, out }: Ctx, row: RowOf) {
  const name = (row.cells.name ?? "").trim();
  if (!name) fail("Thiếu tên màu.");
  const old = findColor(d, name);
  const before = old && structuredClone(old);
  const rawCode = (cellOf(sheet, row, "code") ?? "").replace(/^#/, "");
  const code = rawCode ? Number(rawCode) : undefined;
  if (code !== undefined && !(Number.isInteger(code) && code > 0))
    fail(`Mã màu "${rawCode}" phải là số nguyên dương.`);
  const hex = cellOf(sheet, row, "hex") || old?.hex || GRAY;
  tally(out, before, saveColor(d, old?.id ?? null, { name, hex, code: code ?? old?.code }));
}

function importFabric({ d, sheet, out, author }: Ctx, row: RowOf, extra: Extra) {
  const code = (row.cells.code ?? "").trim().toUpperCase();
  if (!code) fail("Thiếu mã vải.");
  const old = d.products.find((p) => fold(p.code) === fold(code));
  const base = old ? fabricInput(old) : blankFabric();
  const text = (key: "fabric" | "width" | "composition" | "weight" | "note") =>
    (cellOf(sheet, row, key) ?? base[key]).trim();

  const rawPer = cellOf(sheet, row, "per");
  let per = base.per;
  if (rawPer) {
    const p = fold(rawPer).replace(/[^a-z]/g, "");
    if (p === "kg" || p === "ky" || p === "dkg") per = "kg";
    else if (p === "m" || p === "met" || p === "dm") per = "m";
    else fail(`Cột Tính theo ghi "${rawPer}", chỉ nhận kg hoặc m.`);
  }

  let supplierId = base.supplierId;
  const rawSupplier = cellOf(sheet, row, "supplier");
  if (rawSupplier !== undefined) {
    const name = rawSupplier.trim();
    if (!name) supplierId = null;
    else {
      let found = d.suppliers.find((s) => s.kind === "fabric" && fold(s.name) === fold(name));
      if (!found) {
        found = saveSupplier(d, null, { name, phone: "", note: "" });
        extra.suppliers.push(found.name);
      }
      supplierId = found.id;
    }
  }

  // Màu trong tệp được thêm vào bảng màu của vải; màu đang có thì ở lại.
  const listed = (cellOf(sheet, row, "colors") ?? "").split(/[;|\n,]+/).map((c) => c.trim()).filter(Boolean);
  extra.colors.push(...ensureColors(d, listed));
  const colors = [...base.colors];
  for (const c of listed) {
    const name = findColor(d, c)!.name;
    if (!colors.some((x) => fold(x.name) === fold(name))) colors.push({ name, code: "" });
  }

  const next = {
    code,
    fabric: text("fabric"),
    width: text("width"),
    composition: text("composition"),
    weight: text("weight"),
    price: amount(cellOf(sheet, row, "price"), true, "Giá bán") ?? base.price,
    per,
    costCny: amount(cellOf(sheet, row, "costCny"), false, "Giá nhập") ?? base.costCny,
    supplierId,
    note: text("note"),
    colors,
  };
  // Không có gì khác thì bỏ qua, để mã vải cũ còn thiếu tên (nhập kho trước, bổ sung sau) không chặn cả tệp.
  if (old && JSON.stringify(next) === JSON.stringify(base)) return void out.same++;
  saveFabric(d, old?.id ?? null, next, author);
  if (old) out.updated++;
  else out.added++;
}

type Extra = { colors: string[]; suppliers: string[]; products: string[] };

/** Tồn kho: kiểm từng dòng, rồi gom theo mã vải và ngày thành từng lần nhập kho. */
function importStock({ d, sheet, out }: Ctx, extra: Extra) {
  type Roll = {
    code: string;
    color: string;
    kg: number;
    lot: string;
    date: string;
    cost: number;
    /** Kho ghi trong tệp; null = để trống, vào kho mặc định */
    warehouseId: number | null;
  };
  const monthFirst = monthFirstIn(sheet.rows.map((r) => r.cells.date ?? ""));
  const rolls: Roll[] = [];
  for (const row of sheet.rows) {
    try {
      const code = (row.cells.code ?? "").trim().toUpperCase();
      if (!code) fail("Thiếu mã vải.");
      const color = (row.cells.color ?? "").trim();
      if (!color) fail("Thiếu tên màu.");
      const kg = readNumber(row.cells.kg ?? "", false);
      if (kg === null) fail("Thiếu số ký.");
      if (!Number.isFinite(kg) || kg <= 0 || kg > 200)
        fail(`Số ký "${row.cells.kg}" chưa hợp lệ: mỗi cây từ trên 0 đến 200 kg.`);
      const rawDate = (row.cells.date ?? "").trim();
      const date = rawDate ? readDate(rawDate, monthFirst) : today();
      if (!date) fail(`Ngày nhập "${rawDate}" chưa đọc được. Hãy ghi kiểu 25/12/2026.`);
      const rawWarehouse = (row.cells.warehouse ?? "").trim();
      const warehouse = d.warehouses.find((w) => fold(w.name) === fold(rawWarehouse));
      if (rawWarehouse && !warehouse)
        fail(
          `Kho "${rawWarehouse}" chưa có trong danh sách. Hãy thêm kho ở Cài đặt, mục Kho và chi nhánh, hoặc sửa tên kho trong tệp.`,
        );
      rolls.push({
        code,
        color,
        kg: Math.round(kg * 100) / 100,
        lot: (row.cells.lot ?? "").trim(),
        date,
        cost: amount(row.cells.cost ?? "", true, "Giá nhập") ?? 0,
        warehouseId: warehouse?.id ?? null,
      });
    } catch (e) {
      if (!(e instanceof RowError)) throw e;
      out.issues.push({ line: row.line, message: e.message });
    }
  }
  if (out.issues.length) return;

  extra.colors.push(...ensureColors(d, rolls.map((r) => r.color)));
  const groups = new Map<string, Roll[]>();
  for (const r of rolls) {
    const key = `${fold(r.code)}|${r.date}|${r.warehouseId ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const list of groups.values()) {
    const { code, date, warehouseId } = list[0];
    const product = d.products.find((p) => fold(p.code) === fold(code));
    if (!product) extra.products.push(code);
    const lines = new Map<string, { color: string; hex: string; lot: string; cost: number; kgs: number[] }>();
    for (const r of list) {
      const color = findColor(d, r.color)!;
      const key = `${fold(color.name)}|${r.lot}|${r.cost}`;
      const line = lines.get(key) ?? { color: color.name, hex: color.hex, lot: r.lot, cost: r.cost, kgs: [] };
      line.kgs.push(r.kg);
      lines.set(key, line);
    }
    importRolls(d, {
      product: product ? { id: product.id } : { code },
      date,
      note: "Nhập từ tệp Excel hoặc CSV",
      warehouseId,
      lines: [...lines.values()],
    });
  }
  out.added = rolls.length;
  out.extras.push(`Tạo ${groups.size} phiếu nhập kho, mỗi mã vải mỗi ngày ở mỗi kho một phiếu.`);
}

/**
 * Nhập các tệp đã đọc vào bản nháp `d`. Dòng nào không hợp lệ thì ghi vào `issues` của tệp đó; nơi gọi chạy
 * thử trên một bản sao trước để xem kết quả, và chỉ ghi vào sổ thật khi không còn dòng lỗi nào.
 */
export function importSheets(d: Data, sheets: Sheet[], author = ""): SheetResult[] {
  const results: SheetResult[] = [];
  const ready = sheets.filter((s) => s.kind && !s.problem);
  for (const sheet of [...ready].sort((a, b) => ORDER.indexOf(a.kind!) - ORDER.indexOf(b.kind!))) {
    const kind = sheet.kind!;
    const out: SheetResult = { file: sheet.file, kind, added: 0, updated: 0, same: 0, extras: [], issues: [] };
    const ctx: Ctx = { d, sheet, out, author };
    const extra: Extra = { colors: [], suppliers: [], products: [] };
    if (kind === "stock") importStock(ctx, extra);
    else {
      const seen = new Map<string, number>();
      for (const row of sheet.rows) {
        try {
          if (kind === "colors") importColor(ctx, row);
          else if (kind === "fabrics") importFabric(ctx, row, extra);
          else importParties(ctx, row, seen);
        } catch (e) {
          // Lỗi của nghiệp vụ (trùng mã, thiếu tên…) là lỗi của dòng đó; lỗi khác là lỗi của chương trình.
          if (!(e instanceof Error) || e instanceof TypeError || e instanceof RangeError) throw e;
          out.issues.push({ line: row.line, message: e.message });
        }
      }
    }
    if (extra.suppliers.length)
      out.extras.push(`Thêm ${extra.suppliers.length} nhà cung cấp mới: ${names(extra.suppliers)}.`);
    if (extra.colors.length)
      out.extras.push(
        `Thêm ${extra.colors.length} màu mới vào Bảng màu (đang để màu xám, sửa sau ở Bảng màu): ${names(extra.colors)}.`,
      );
    if (extra.products.length)
      out.extras.push(
        `Thêm ${extra.products.length} mã vải mới chỉ có mã: ${names(extra.products)}. Bổ sung tên vải ở Bảng thông tin vải.`,
      );
    results.push(out);
  }
  return results;
}
