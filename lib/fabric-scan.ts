import { colorGap, findColor, GRAY } from "./colors";
import {
  cleanColorCode,
  colorCodeKey,
  tidyColorName,
  twinName,
  type FabricColor,
  type FabricInput,
} from "./fabrics";
import { fold, num } from "./format";
import type { Data } from "./types";

/**
 * AI đọc ảnh thẻ màu của nhà cung cấp (mục Tài liệu → Bảng thông tin vải): kiểu dữ liệu của kết quả đọc và việc
 * gộp kết quả vào form đang nhập. Tệp này không dùng API của trình duyệt hay máy chủ nên chạy được ở cả hai phía;
 * việc gọi AI nằm ở lib/server/fabric-scan.ts.
 */

/** Số ảnh tối đa gửi cho AI trong một lần đọc. */
export const MAX_SCAN_IMAGES = 4;
/** Dung lượng tối đa của một ảnh gửi đi (ảnh đã được trình duyệt thu nhỏ trước). */
export const MAX_SCAN_IMAGE_BYTES = 1024 * 1024;
const MAX_SCAN_COLORS = 150;
/**
 * Màu trên ảnh lệch quá mức này (`colorGap`) so với màu cùng tên đang có thì coi là hai màu khác nhau. Để rộng tay vì
 * ảnh chụp dưới đèn hay sai màu đôi chút: thà dùng chung hai màu gần giống còn hơn đẻ thêm màu sau mỗi lần chụp.
 */
const SAME_COLOR_GAP = 18;

export type ScanColor = {
  /** Mã màu in trên thẻ, đã bỏ dấu #, vd. "05"; rỗng nếu thẻ không ghi mã */
  code: string;
  /** Tên màu bằng tiếng Việt */
  name: string;
  /** Tên màu đúng như in trên thẻ, vd. "豆绿" */
  original: string;
  /** Màu hiển thị ước lượng từ ô vải, dạng #rrggbb */
  hex: string;
};

export type FabricScan = {
  code: string;
  /** Tên vải bằng tiếng Việt */
  fabric: string;
  /** Mã và tên vải đúng như in trên ảnh, để người nhập đối chiếu */
  original: string;
  width: string;
  weight: string;
  composition: string;
  /** Giá bán bằng đồng; 0 = ảnh không ghi */
  price: number;
  per: "kg" | "m" | null;
  /** Giá nhập bằng tệ; 0 = ảnh không ghi */
  costCny: number;
  note: string;
  colors: ScanColor[];
};

const text = (v: unknown, max: number) =>
  (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const amount = (v: unknown, max: number) => {
  const n =
    typeof v === "number" ? v : typeof v === "string" ? Number(v.trim().replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0 && n <= max ? n : 0;
};

/** Giá bán bằng đồng. AI có khi chép "148k" thành 148: không có vải nào dưới 1.000 đ nên hiểu là nghìn đồng. */
const priceOf = (v: unknown) => {
  const n = Math.round(amount(v, 1e9));
  return n > 0 && n < 1000 ? n * 1000 : n;
};

/**
 * Định lượng viết theo cách xưởng đang dùng ("180 gsm"): thẻ của nhà cung cấp hay ghi "180g" hoặc "180g/m²".
 * Cách ghi khác (ví dụ "180-200g") thì giữ nguyên.
 */
const weightOf = (v: unknown) => {
  const t = text(v, 60);
  const m = /^(\d+(?:[.,]\d+)?)\s*(?:g|gr|gsm|g\/m2|g\/m²|g\/㎡|克)$/i.exec(t);
  return m ? `${m[1].replace(",", ".")} gsm` : t;
};

/** So hai giá trị của một ô mà không kể chữ hoa, dấu và khoảng trắng: "170cm" và "170 cm" là một. */
const sameText = (a: string, b: string) => fold(a).replace(/\s+/g, "") === fold(b).replace(/\s+/g, "");

const hexOf = (v: unknown) => {
  const h = text(v, 9).toLowerCase();
  return /^#[0-9a-f]{6}$/.test(h) ? h : GRAY;
};

/**
 * Đưa thứ AI trả về về đúng kiểu `FabricScan`: trường thiếu hay sai kiểu thành rỗng, chữ dài thì cắt, màu
 * hiển thị sai thành xám. Không tin bất cứ thứ gì trong câu trả lời đúng định dạng.
 */
export function cleanScan(raw: unknown): FabricScan {
  const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const colors: ScanColor[] = [];
  for (const item of Array.isArray(x.colors) ? x.colors.slice(0, MAX_SCAN_COLORS) : []) {
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const code = cleanColorCode(text(c.code, 20));
    const original = text(c.original, 60);
    // Ô màu không đọc được tên thì gọi tạm theo mã, người nhập sửa lại sau.
    const name = tidyColorName(text(c.name, 60)) || original || (code ? `Màu ${code}` : "");
    if (!name) continue;
    colors.push({ code, name, original, hex: hexOf(c.hex) });
  }
  const per = text(x.per, 4).toLowerCase();
  return {
    code: text(x.code, 40).replace(/#+$/, "").toUpperCase(),
    fabric: text(x.fabric, 120),
    original: text(x.original, 160),
    width: text(x.width, 60),
    weight: weightOf(x.weight),
    composition: text(x.composition, 160),
    price: priceOf(x.price),
    per: per === "kg" || per === "m" ? per : null,
    costCny: amount(x.costCny, 1e6),
    note: text(x.note, 400),
    colors,
  };
}

/** Kết quả đọc không có gì dùng được (ảnh không phải thẻ vải, hoặc AI không đọc ra chữ nào). */
export const scanIsEmpty = (s: FabricScan) =>
  !s.code &&
  !s.fabric &&
  !s.width &&
  !s.weight &&
  !s.composition &&
  !s.price &&
  !s.costCny &&
  !s.note &&
  !s.colors.length;

export type ScanField =
  | "code"
  | "fabric"
  | "width"
  | "weight"
  | "composition"
  | "price"
  | "costCny"
  | "note";

const LABELS: Record<ScanField, string> = {
  code: "Mã vải",
  fabric: "Tên vải",
  width: "Khổ vải",
  weight: "Định lượng",
  composition: "Thành phần",
  price: "Giá bán",
  costCny: "Giá nhập",
  note: "Ghi chú",
};

/** Một ô đang có giá trị khác với thứ AI đọc được: giữ nguyên, để người nhập tự chọn có thay hay không. */
export type ScanConflict = {
  field: ScanField;
  label: string;
  current: string;
  found: string;
  /** Phần của form cần đổi nếu người nhập chọn dùng giá trị AI đọc được */
  patch: Partial<FabricInput>;
};

export type ScanReport = {
  /** Tên các ô vừa được điền */
  filled: string[];
  conflicts: ScanConflict[];
  /** Số dòng màu vừa thêm vào bảng màu của vải */
  added: number;
  /** Trong đó, số màu chưa có trong danh sách màu dùng chung (sẽ được thêm khi lưu vải) */
  fresh: number;
  /** Trong đó, số màu trùng tên với một màu khác nên được đặt tên riêng kèm mã ("Xanh ngọc W102-05") */
  split: number;
  /** Số màu đã có trong bảng màu của vải vừa được ghi thêm mã */
  coded: number;
  /** Màu trên ảnh đã có sẵn trong bảng màu của vải (trùng mã hoặc trùng màu) nên không thêm lần nữa */
  skipped: { code: string; name: string }[];
  /** Mã và tên vải đúng như in trên ảnh */
  original: string;
};

/**
 * Gộp hai kết quả đọc của cùng một mã vải (ảnh đọc ở hai lượt): ô nào lượt trước đã đọc được thì giữ, màu của
 * lượt sau nối thêm vào. Dùng để mang toàn bộ những gì AI đã đọc sang một mã vải khác.
 */
export function joinScans(a: FabricScan, b: FabricScan): FabricScan {
  const key = (c: ScanColor) => `${colorCodeKey(c.code)}|${fold(c.name)}`;
  const seen = new Set(a.colors.map(key));
  return {
    code: a.code || b.code,
    fabric: a.fabric || b.fabric,
    original: a.original || b.original,
    width: a.width || b.width,
    weight: a.weight || b.weight,
    composition: a.composition || b.composition,
    price: a.price || b.price,
    per: a.price ? a.per : b.per,
    costCny: a.costCny || b.costCny,
    note: a.note || b.note,
    colors: [...a.colors, ...b.colors.filter((c) => !seen.has(key(c)))],
  };
}

/** Cộng dồn báo cáo của các lượt điền trong cùng một lần đọc (nhiều ảnh được chia thành nhiều lượt gửi). */
export function joinReports(a: ScanReport, b: ScanReport): ScanReport {
  const again = new Set(b.conflicts.map((c) => c.field));
  const key = (s: { code: string; name: string }) => `${s.code}|${fold(s.name)}`;
  const had = new Set(a.skipped.map(key));
  const original =
    !b.original || a.original.includes(b.original)
      ? a.original
      : a.original
        ? `${a.original} · ${b.original}`
        : b.original;
  return {
    filled: [...new Set([...a.filled, ...b.filled])],
    conflicts: [...a.conflicts.filter((c) => !again.has(c.field)), ...b.conflicts],
    added: a.added + b.added,
    fresh: a.fresh + b.fresh,
    split: a.split + b.split,
    coded: a.coded + b.coded,
    skipped: [...a.skipped, ...b.skipped.filter((s) => !had.has(key(s)))],
    original,
  };
}

const TEXT_FIELDS = ["fabric", "width", "weight", "composition"] as const;

/**
 * Gộp kết quả AI đọc vào form đang nhập mà không ghi đè thứ người dùng đã có:
 * - Ô đang trống thì điền. Ô đang có giá trị khác thì giữ nguyên và ghi vào `conflicts`.
 * - Màu trùng mã với một màu đã có trong bảng màu của vải thì bỏ qua (đọc lại cùng một thẻ không thêm trùng).
 * - Màu cùng tên với màu đã có của vải này: màu cũ chưa có mã thì ghi thêm mã, còn lại bỏ qua.
 * - Mã màu mới là thứ phân biệt màu, tên chỉ để gợi nhớ. Nên hai mã khác nhau của vải mà AI đặt cùng tên, hoặc tên
 *   đã là của một màu trông khác hẳn trong danh sách màu dùng chung (của vải khác), thì thành màu riêng có tên kèm
 *   mã: "Xanh ngọc W102-05". `twin` giữ tên gốc để người nhập đổi về màu có sẵn nếu thật ra là một.
 * - Màu còn lại thêm thành dòng sửa được tên; tên chưa có trong danh sách màu dùng chung là màu mới.
 */
export function mergeScan(
  d: Data,
  form: FabricInput,
  scan: FabricScan,
  opts: { cost: boolean },
): { form: FabricInput; report: ScanReport } {
  const next: FabricInput = { ...form, colors: form.colors.map((c) => ({ ...c })) };
  const report: ScanReport = {
    filled: [],
    conflicts: [],
    added: 0,
    fresh: 0,
    split: 0,
    coded: 0,
    skipped: [],
    original: scan.original,
  };
  const conflict = (
    field: ScanField,
    current: string,
    found: string,
    patch: Partial<FabricInput>,
  ) => report.conflicts.push({ field, label: LABELS[field], current, found, patch });

  if (scan.code) {
    if (!form.code.trim()) {
      next.code = scan.code;
      report.filled.push(LABELS.code);
    } else if (!sameText(form.code, scan.code))
      conflict("code", form.code.trim(), scan.code, { code: scan.code });
  }
  for (const field of TEXT_FIELDS) {
    const found = scan[field];
    if (!found) continue;
    const current = form[field].trim();
    if (!current) {
      next[field] = found;
      report.filled.push(LABELS[field]);
    } else if (!sameText(current, found)) conflict(field, current, found, { [field]: found });
  }
  if (scan.note && !form.note.trim()) {
    next.note = scan.note;
    report.filled.push(LABELS.note);
  }
  if (scan.price > 0) {
    const per = scan.per ?? form.per;
    if (!form.price) {
      next.price = scan.price;
      next.per = per;
      report.filled.push(LABELS.price);
    } else if (form.price !== scan.price || form.per !== per)
      conflict("price", `${num(form.price)} đ/${form.per}`, `${num(scan.price)} đ/${per}`, {
        price: scan.price,
        per,
      });
  }
  if (opts.cost && scan.costCny > 0) {
    if (!form.costCny) {
      next.costCny = scan.costCny;
      report.filled.push(LABELS.costCny);
    } else if (form.costCny !== scan.costCny)
      conflict("costCny", `¥${form.costCny}`, `¥${scan.costCny}`, { costCny: scan.costCny });
  }

  const nameOf = (c: FabricColor) => findColor(d, c.name)?.name ?? tidyColorName(c.name);
  for (const s of scan.colors) {
    const code = cleanColorCode(s.code);
    const key = colorCodeKey(code);
    let listed = findColor(d, s.name);
    let name = listed?.name ?? tidyColorName(s.name);
    if (key && next.colors.some((c) => colorCodeKey(c.code) === key)) {
      report.skipped.push({ code, name });
      continue;
    }
    const same = next.colors.find((c) => fold(nameOf(c)) === fold(name));
    if (same && !(code && cleanColorCode(same.code))) {
      if (code) {
        same.code = code;
        report.coded++;
      } else report.skipped.push({ code, name });
      continue;
    }
    const known = (hex: string) => hex !== GRAY;
    const differs =
      !!listed && known(listed.hex) && known(s.hex) && colorGap(listed.hex, s.hex) > SAME_COLOR_GAP;
    let twin: string | undefined;
    if (same || differs) {
      const own = twinName(name, next.code, code);
      if (own !== name) {
        twin = name;
        name = own;
        listed = findColor(d, own);
        report.split++;
      }
    }
    next.colors.push({ name, code, hex: s.hex, original: s.original, twin });
    report.added++;
    if (!listed) report.fresh++;
  }
  return { form: next, report };
}
