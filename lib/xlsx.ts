import type { CsvRow } from "./csv";

/**
 * Đọc và ghi tệp Excel (.xlsx) nhiều trang tính, vừa đủ cho việc nhập xuất sổ ở Cài đặt → Dữ liệu. Tệp .xlsx
 * là một gói zip chứa các tệp XML; ở đây tự đóng, tự mở gói đó bằng CompressionStream của trình duyệt nên
 * không cần thêm thư viện. Chạy được cả ở trình duyệt lẫn Node.
 *
 * Ghi: mỗi trang một bảng, dòng đầu là tiêu đề in đậm và được ghim lại; cột chữ mang định dạng Text để Excel
 * không tự đổi "0903…" thành số hay "1-2" thành ngày.
 * Đọc: lấy giá trị của từng ô thành chữ (số, ngày dạng số, chữ dùng chung, chữ ghi thẳng trong ô), theo đúng
 * số dòng mà Excel hiện. Không đọc định dạng, công thức chỉ lấy kết quả đã tính sẵn.
 */

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Kiểu của một cột: quyết định định dạng ô và bề rộng mặc định. */
export type ColumnKind = "text" | "money" | "number";

export type BookSheet = {
  /** Tên trang tính, tối đa 31 ký tự, không chứa : \ / ? * [ ] */
  name: string;
  columns: { title: string; kind?: ColumnKind; width?: number }[];
  rows: (string | number)[][];
  /** Trang chỉ có chữ để đọc (hướng dẫn): không in đậm, không ghim dòng đầu */
  plain?: boolean;
};

export class XlsxError extends Error {}

// ---------------------------------------------------------------------------
// Gói zip
// ---------------------------------------------------------------------------

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function pipe(bytes: Uint8Array, through: "compress" | "decompress") {
  const stream =
    through === "compress" ? new CompressionStream("deflate-raw") : new DecompressionStream("deflate-raw");
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Đóng các tệp thành một gói zip. Trình duyệt không nén được thì để nguyên, gói vẫn hợp lệ. */
export async function zip(files: { name: string; data: Uint8Array }[]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  // Giờ cố định 01/01/2020 00:00: nội dung gói không phụ thuộc lúc tạo.
  const time = 0;
  const date = ((2020 - 1980) << 9) | (1 << 5) | 1;
  for (const f of files) {
    const name = enc.encode(f.name);
    let body = f.data;
    let method = 0;
    try {
      const packed = await pipe(f.data, "compress");
      if (packed.length < f.data.length) {
        body = packed;
        method = 8;
      }
    } catch {
      // Không có CompressionStream: ghi không nén.
    }
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, f.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, body);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, method, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, date, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, body.length, true);
    entry.setUint32(24, f.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Một tệp bung ra không được lớn hơn ngần này: tệp nhập sổ không bao giờ tới mức đó. */
const MAX_ENTRY = 200 * 1024 * 1024;

/** Mở gói zip: trả về hàm đọc từng tệp theo tên (null nếu không có). */
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new XlsxError("Tệp không phải là tệp Excel (.xlsx) hợp lệ.");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const entries = new Map<string, { method: number; packed: number; size: number; offset: number }>();
  for (let i = 0; i < count && at + 46 <= bytes.length; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    entries.set(name, {
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return async (name: string): Promise<string | null> => {
    const e = entries.get(name);
    if (!e) return null;
    if (e.size > MAX_ENTRY || e.offset + 30 > bytes.length) throw new XlsxError("Tệp Excel quá lớn để đọc.");
    const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true);
    const body = bytes.subarray(start, start + e.packed);
    if (e.method === 0) return dec.decode(body);
    if (e.method !== 8) throw new XlsxError("Tệp Excel này nén theo kiểu chưa đọc được.");
    try {
      return dec.decode(await pipe(body, "decompress"));
    } catch {
      throw new XlsxError("Không mở được tệp Excel này. Hãy lưu lại thành .xlsx hoặc CSV rồi chọn lại.");
    }
  };
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

const escape = (s: string) =>
  s
    // Ký tự điều khiển không được phép có trong XML.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    // "_x000A_" là cách Excel ghi ký tự đặc biệt; chữ thật có dạng đó thì phải thêm lớp bọc.
    .replace(/_x([0-9A-Fa-f]{4})_/g, "_x005F_x$1_")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.includes("&")
    ? s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (all, code: string) =>
        code[0] === "#"
          ? String.fromCodePoint(code[1] === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
          : (ENTITY[code] ?? all),
      )
    : s;

type Token =
  | { kind: "open"; name: string; attrs: Record<string, string>; empty: boolean }
  | { kind: "close"; name: string }
  | { kind: "text"; text: string };

/** Tên thẻ không kèm tiền tố không gian tên: "x:row" → "row". */
const local = (name: string) => name.slice(name.indexOf(":") + 1);

/** Đi qua một tệp XML theo từng thẻ mở, thẻ đóng và đoạn chữ. Đủ cho các tệp của Excel, không kiểm lỗi cú pháp. */
function* scan(xml: string): Generator<Token> {
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i) yield { kind: "text", text: decode(xml.slice(i, lt)) };
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt);
      if (end < 0) break;
      yield { kind: "text", text: xml.slice(lt + 9, end) };
      i = end + 3;
      continue;
    }
    // Tìm dấu đóng thẻ, bỏ qua dấu > nằm trong giá trị thuộc tính.
    let j = lt + 1;
    let quote = "";
    for (; j < xml.length; j++) {
      const ch = xml[j];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") break;
    }
    const body = xml.slice(lt + 1, j);
    i = j + 1;
    if (body[0] === "?" || body[0] === "!") continue;
    if (body[0] === "/") {
      yield { kind: "close", name: local(body.slice(1).trim()) };
      continue;
    }
    const name = /^[^\s/]+/.exec(body)?.[0] ?? "";
    const attrs: Record<string, string> = {};
    for (const m of body.slice(name.length).matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
      attrs[m[1]] = decode(m[2] ?? m[3] ?? "");
    yield { kind: "open", name: local(name), attrs, empty: body.endsWith("/") };
  }
}

/** Thuộc tính theo tên không kèm tiền tố: `r:id` hay `rel:id` đều là "id". */
const attr = (attrs: Record<string, string>, name: string) => {
  for (const key in attrs) if (local(key) === name && key !== name) return attrs[key];
  return attrs[name];
};

// ---------------------------------------------------------------------------
// Ghi
// ---------------------------------------------------------------------------

/** "A", "B", … "Z", "AA", … */
function columnName(index: number) {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";

/** Kiểu ô trong styles.xml: 0 thường, 1 tiêu đề, 2 chữ (Text), 3 tiền (#,##0), 4 chữ tự xuống dòng. */
const STYLE = { general: 0, header: 1, text: 2, money: 3, wrap: 4 };

const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8ECF5"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const WIDTH: Record<ColumnKind, number> = { text: 24, money: 16, number: 12 };

function sheetXml(sheet: BookSheet) {
  const styleOf = (kind: ColumnKind = "text") =>
    kind === "money" ? STYLE.money : kind === "number" ? STYLE.general : STYLE.text;
  const cell = (value: string | number, row: number, col: number, style: number) => {
    const ref = `${columnName(col)}${row}`;
    if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
    const text = String(value ?? "");
    if (!text) return "";
    // Chữ trong cột số (ô gõ sai, dòng ví dụ) vẫn ghi là chữ, dùng kiểu Text.
    const s = style === STYLE.header || style === STYLE.wrap ? style : STYLE.text;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
  };
  const cols = sheet.columns
    .map((c, i) => {
      const style = sheet.plain ? STYLE.wrap : styleOf(c.kind);
      return `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? WIDTH[c.kind ?? "text"]}" style="${style}" customWidth="1"/>`;
    })
    .join("");
  const lines: string[] = [];
  let row = 1;
  if (!sheet.plain) {
    lines.push(
      `<row r="1">${sheet.columns.map((c, i) => cell(c.title, 1, i, STYLE.header)).join("")}</row>`,
    );
    row = 2;
  }
  for (const values of sheet.rows) {
    const body = values
      .map((v, i) => cell(v, row, i, sheet.plain ? STYLE.wrap : styleOf(sheet.columns[i]?.kind)))
      .join("");
    lines.push(`<row r="${row}">${body}</row>`);
    row++;
  }
  const view = sheet.plain
    ? '<sheetView workbookViewId="0"/>'
    : '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>';
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews>${view}</sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ""}<sheetData>${lines.join("")}</sheetData></worksheet>`;
}

/** Tên trang tính hợp lệ với Excel: bỏ ký tự cấm, tối đa 31 ký tự. */
const sheetName = (name: string) => name.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || "Trang";

/** Tệp .xlsx gồm các trang tính đã cho, theo đúng thứ tự. */
export async function toXlsx(sheets: BookSheet[]): Promise<Blob> {
  const enc = new TextEncoder();
  const file = (name: string, text: string) => ({ name, data: enc.encode(text) });
  const ids = sheets.map((_, i) => i + 1);
  const files = [
    file(
      "[Content_Types].xml",
      `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ids
        .map(
          (n) =>
            `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join(
          "",
        )}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    file(
      "_rels/.rels",
      `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    file(
      "xl/workbook.xml",
      `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000"/></bookViews><sheets>${sheets
        .map((s, i) => `<sheet name="${escape(sheetName(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ),
    file(
      "xl/_rels/workbook.xml.rels",
      `${HEAD}<Relationships xmlns="${PKG}/relationships">${ids
        .map((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)
        .join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    file("xl/styles.xml", STYLES),
    ...sheets.map((s, i) => file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s))),
  ];
  return new Blob([(await zip(files)) as BlobPart], { type: XLSX_TYPE });
}

// ---------------------------------------------------------------------------
// Đọc
// ---------------------------------------------------------------------------

/** "_x000A_" trong chữ của Excel là ký tự mang mã đó. */
const unescapeText = (s: string) =>
  s.includes("_x") ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : s;

/** Số trong ô, viết lại gọn: 0.30000000000000004 → "0.3", 1.25E6 → "1250000". */
function numberText(raw: string) {
  const n = Number(raw);
  return raw.trim() && Number.isFinite(n) ? String(Number(n.toPrecision(15))) : raw.trim();
}

/** Vị trí cột (từ 0) của một ô theo địa chỉ "AB12". */
function columnIndex(ref: string) {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

/** Các đoạn chữ dùng chung của cả tệp (xl/sharedStrings.xml), theo thứ tự. */
function sharedStrings(xml: string) {
  const list: string[] = [];
  let text = "";
  let reading = false;
  // Phần phiên âm (rPh) đi kèm chữ Nhật, Trung không thuộc nội dung ô.
  let phonetic = 0;
  for (const t of scan(xml)) {
    if (t.kind === "open") {
      if (t.name === "si") text = "";
      else if (t.name === "rPh" && !t.empty) phonetic++;
      else if (t.name === "t" && !t.empty) reading = !phonetic;
      if (t.name === "si" && t.empty) list.push("");
    } else if (t.kind === "close") {
      if (t.name === "t") reading = false;
      else if (t.name === "rPh") phonetic--;
      else if (t.name === "si") list.push(text);
    } else if (reading) text += t.text;
  }
  return list;
}

/** Các dòng có nội dung của một trang tính; `line` là số dòng như Excel hiện. */
function sheetRows(xml: string, shared: string[]): CsvRow[] {
  const rows: CsvRow[] = [];
  let line = 0;
  let cells: string[] = [];
  let col = -1;
  let type = "n";
  let value = "";
  let inline = "";
  let inValue = false;
  let inText = false;
  let phonetic = 0;
  let inRow = false;
  const closeCell = () => {
    const text =
      type === "s"
        ? value.trim()
          ? (shared[Number(value)] ?? "")
          : ""
        : type === "inlineStr"
          ? inline
          : type === "b"
            ? value.trim() === "1"
              ? "TRUE"
              : "FALSE"
            : type === "e"
              ? ""
              : type === "str" || type === "d"
                ? value
                : numberText(value);
    if (col >= 0 && col < 1000) cells[col] = unescapeText(text).trim().normalize("NFC");
  };
  const closeRow = () => {
    inRow = false;
    const filled = Array.from(cells, (c) => c ?? "");
    if (filled.some(Boolean)) rows.push({ line, cells: filled });
  };
  for (const t of scan(xml)) {
    if (t.kind === "open") {
      if (t.name === "row") {
        line = Number(t.attrs.r) || line + 1;
        cells = [];
        col = -1;
        inRow = true;
        if (t.empty) closeRow();
      } else if (t.name === "c" && inRow) {
        col = t.attrs.r ? columnIndex(t.attrs.r) : col + 1;
        type = t.attrs.t ?? "n";
        value = "";
        inline = "";
        if (t.empty) closeCell();
      } else if (t.name === "v") inValue = !t.empty;
      else if (t.name === "rPh" && !t.empty) phonetic++;
      else if (t.name === "t" && !t.empty) inText = !phonetic;
    } else if (t.kind === "close") {
      if (t.name === "v") inValue = false;
      else if (t.name === "t") inText = false;
      else if (t.name === "rPh") phonetic--;
      else if (t.name === "c" && inRow) closeCell();
      else if (t.name === "row" && inRow) closeRow();
    } else if (inValue) value += t.text;
    else if (inText) inline += t.text;
  }
  return rows;
}

/** Đường dẫn của một phần trong gói, tính từ thư mục của phần đang nhắc tới nó. */
function resolve(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base ? base.split("/") : [];
  for (const p of target.split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return parts.join("/");
}

function relationships(xml: string | null) {
  const list: { id: string; type: string; target: string }[] = [];
  for (const t of scan(xml ?? ""))
    if (t.kind === "open" && t.name === "Relationship")
      list.push({ id: t.attrs.Id ?? "", type: t.attrs.Type ?? "", target: t.attrs.Target ?? "" });
  return list;
}

/** Tệp Excel kiểu cũ (.xls) hoặc tệp có đặt mật khẩu bắt đầu bằng mấy byte này. */
const isOldExcel = (b: Uint8Array) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

/** Tệp có phải gói zip (tức có thể là .xlsx) hay không. */
const looksLikeXlsx = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5);

/** Tệp người dùng chọn là tệp Excel (theo đuôi tên hoặc theo nội dung) chứ không phải CSV. */
export const isExcelFile = (name: string, bytes: Uint8Array) =>
  /\.(xlsx|xlsm|xls)$/i.test(name) || looksLikeXlsx(bytes) || isOldExcel(bytes);

/** Đọc mọi trang tính của một tệp .xlsx, theo thứ tự trong tệp. Ném `XlsxError` nếu không đọc được. */
export async function readXlsx(bytes: Uint8Array): Promise<{ name: string; rows: CsvRow[] }[]> {
  if (isOldExcel(bytes))
    throw new XlsxError(
      "Đây là tệp Excel kiểu cũ (.xls) hoặc tệp có đặt mật khẩu. Hãy mở bằng Excel, lưu lại thành Excel Workbook (.xlsx) không mật khẩu rồi chọn lại.",
    );
  if (!looksLikeXlsx(bytes)) throw new XlsxError("Tệp không phải là tệp Excel (.xlsx) hợp lệ.");
  const read = unzip(bytes);
  const root = relationships(await read("_rels/.rels")).find((r) => r.type.endsWith("/officeDocument"));
  const bookPath = root ? resolve("", root.target) : "xl/workbook.xml";
  const book = await read(bookPath);
  if (!book) throw new XlsxError("Tệp không phải là tệp Excel (.xlsx) hợp lệ.");
  const slash = bookPath.lastIndexOf("/");
  const dir = slash < 0 ? "" : bookPath.slice(0, slash);
  const rels = relationships(await read(resolve(dir, `_rels/${bookPath.slice(slash + 1)}.rels`)));
  const stringsRel = rels.find((r) => r.type.endsWith("/sharedStrings"));
  const stringsXml = await read(resolve(dir, stringsRel?.target ?? "sharedStrings.xml"));
  const shared = stringsXml ? sharedStrings(stringsXml) : [];

  const out: { name: string; rows: CsvRow[] }[] = [];
  let index = 0;
  for (const t of scan(book)) {
    if (t.kind !== "open" || t.name !== "sheet") continue;
    index++;
    const rel = rels.find((r) => r.id === attr(t.attrs, "id"));
    // Chỉ lấy trang tính thường; trang biểu đồ không có ô nào để đọc.
    if (rel && !rel.type.endsWith("/worksheet")) continue;
    const xml = await read(resolve(dir, rel?.target ?? `worksheets/sheet${index}.xml`));
    if (xml === null) continue;
    out.push({ name: unescapeText(t.attrs.name ?? `Trang ${index}`), rows: sheetRows(xml, shared) });
  }
  if (!out.length) throw new XlsxError("Tệp Excel này không có trang tính nào đọc được.");
  return out;
}
